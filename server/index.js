const http = require("http");
const fs = require("fs");
const path = require("path");

const ROOT_DIR = path.resolve(__dirname, "..");
loadEnvFile(path.join(ROOT_DIR, ".env"));

const runtimeConfig = {
  host: process.env.HOST || "127.0.0.1",
  port: Number(process.env.PORT || 3000),
  llm: {
    providerName: process.env.LLM_PROVIDER_NAME || "vectorengine-openai-compatible",
    endpoint: process.env.LLM_API_ENDPOINT || "",
    model: process.env.LLM_MODEL || "mock-chat-model",
    apiKey: process.env.LLM_API_KEY || "",
    compatMode: process.env.LLM_API_COMPAT_MODE || "openai-chat-completions",
    timeoutMs: Number(process.env.LLM_REQUEST_TIMEOUT_MS || 45000),
    allowMockFallback: process.env.LLM_ALLOW_MOCK_FALLBACK !== "false",
    supportsDeveloperRole: process.env.LLM_SUPPORTS_DEVELOPER_ROLE === "true",
  },
  retrieval: {
    provider: process.env.KB_PROVIDER || "local-files",
    collection: process.env.KB_COLLECTION || "profile-site",
    dir: process.env.KB_DIR || "knowledge",
    embeddingProvider: process.env.EMBEDDING_PROVIDER || "placeholder",
    vectorStoreProvider: process.env.VECTOR_STORE_PROVIDER || "placeholder",
    rerankProvider: process.env.RERANK_PROVIDER || "placeholder",
  },
};
const KNOWLEDGE_DIR = path.join(ROOT_DIR, runtimeConfig.retrieval.dir);
const SUPPORTED_KNOWLEDGE_EXTENSIONS = new Set([".json", ".md", ".txt"]);
const knowledgeRuntime = buildKnowledgeRuntime(KNOWLEDGE_DIR);

const MIME_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".webp": "image/webp",
};

function loadEnvFile(envFilePath) {
  if (!fs.existsSync(envFilePath)) {
    return;
  }

  const lines = fs.readFileSync(envFilePath, "utf8").split(/\r?\n/);

  lines.forEach((line) => {
    const trimmed = line.trim();

    if (!trimmed || trimmed.startsWith("#")) {
      return;
    }

    const separatorIndex = trimmed.indexOf("=");

    if (separatorIndex <= 0) {
      return;
    }

    const key = trimmed.slice(0, separatorIndex).trim();
    const value = trimmed.slice(separatorIndex + 1).trim().replace(/^['"]|['"]$/g, "");

    if (!process.env[key]) {
      process.env[key] = value;
    }
  });
}

function setCorsHeaders(response) {
  response.setHeader("Access-Control-Allow-Origin", "*");
  response.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  response.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
}

function sendJson(response, statusCode, payload) {
  setCorsHeaders(response);
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
  });
  response.end(JSON.stringify(payload, null, 2));
}

function sendText(response, statusCode, text) {
  response.writeHead(statusCode, {
    "Content-Type": "text/plain; charset=utf-8",
  });
  response.end(text);
}

function parseJsonBody(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;

    request.on("data", (chunk) => {
      size += chunk.length;

      if (size > 1024 * 1024) {
        reject(new Error("Request body too large."));
        request.destroy();
        return;
      }

      chunks.push(chunk);
    });

    request.on("end", () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }

      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(JSON.parse(raw));
      } catch (error) {
        reject(new Error("Invalid JSON body."));
      }
    });

    request.on("error", reject);
  });
}

function safeDecodeURIComponent(value) {
  try {
    return decodeURIComponent(value);
  } catch (_) {
    return value;
  }
}

function toPosixPath(inputPath) {
  return inputPath.split(path.sep).join("/");
}

function normalizeText(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function splitCjkTerms(text) {
  const matches = String(text || "").match(/[\p{Script=Han}]{2,}/gu) || [];
  const terms = [];

  matches.forEach((segment) => {
    if (segment.length <= 2) {
      terms.push(segment);
      return;
    }

    for (let index = 0; index < segment.length - 1; index += 1) {
      terms.push(segment.slice(index, index + 2));
    }
  });

  return terms;
}

function tokenizeQuery(text) {
  const normalized = normalizeText(text);
  const wordTerms = normalized.split(/\s+/).filter(Boolean);
  return Array.from(new Set([...wordTerms, ...splitCjkTerms(text)]));
}

function uniqueStrings(values) {
  return Array.from(new Set(values.filter(Boolean)));
}

function collectKnowledgeFiles(dirPath) {
  if (!fs.existsSync(dirPath)) {
    return [];
  }

  return fs.readdirSync(dirPath, { withFileTypes: true }).flatMap((entry) => {
    const absolutePath = path.join(dirPath, entry.name);

    if (entry.isDirectory()) {
      return collectKnowledgeFiles(absolutePath);
    }

    return SUPPORTED_KNOWLEDGE_EXTENSIONS.has(path.extname(entry.name).toLowerCase())
      ? [absolutePath]
      : [];
  });
}

function stripMarkdown(text) {
  return String(text || "")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/`{1,3}([^`]*)`{1,3}/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[*_>~-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function buildSnippet(text, queryData, maxLength = 160) {
  const rawText = String(text || "").replace(/\s+/g, " ").trim();

  if (!rawText) {
    return "";
  }

  if (rawText.length <= maxLength) {
    return rawText;
  }

  const probeTerms = [queryData.normalizedQuery, ...queryData.queryTerms].filter(Boolean);
  const lowered = rawText.toLowerCase();
  let matchIndex = -1;

  for (const term of probeTerms) {
    matchIndex = lowered.indexOf(term.toLowerCase());
    if (matchIndex >= 0) {
      break;
    }
  }

  if (matchIndex < 0) {
    return `${rawText.slice(0, maxLength).trim()}...`;
  }

  const start = Math.max(0, matchIndex - 36);
  const end = Math.min(rawText.length, start + maxLength);
  const prefix = start > 0 ? "..." : "";
  const suffix = end < rawText.length ? "..." : "";
  return `${prefix}${rawText.slice(start, end).trim()}${suffix}`;
}

function normalizeKnowledgeRecord(record, filePath, index) {
  const relativePath = toPosixPath(path.relative(ROOT_DIR, filePath));
  const title = String(record.title || record.name || path.basename(filePath, path.extname(filePath))).trim();
  const content = String(record.content || record.text || record.body || record.snippet || "").trim();
  const tags = Array.isArray(record.tags) ? record.tags.map((item) => String(item).trim()).filter(Boolean) : [];
  const sourceSuffix = record.id ? `#${record.id}` : `#${index + 1}`;
  const source = String(record.source || `${relativePath}${sourceSuffix}`);

  const normalizedTitle = normalizeText(title);
  const normalizedContent = normalizeText(content);
  const titleTerms = tokenizeQuery(title);
  const contentTerms = tokenizeQuery(content);
  const tagTerms = uniqueStrings(tags.flatMap((tag) => tokenizeQuery(tag)));

  return {
    id: String(record.id || `${relativePath}:${index}`),
    title,
    content,
    tags,
    source,
    filePath: relativePath,
    normalizedTitle,
    normalizedContent,
    titleTerms,
    contentTerms,
    tagTerms,
    termSet: new Set(uniqueStrings([...titleTerms, ...contentTerms, ...tagTerms])),
  };
}

function loadJsonKnowledgeFile(filePath) {
  const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
  const records = Array.isArray(parsed) ? parsed : [parsed];
  return records.map((record, index) => normalizeKnowledgeRecord(record, filePath, index));
}

function loadMarkdownKnowledgeFile(filePath) {
  const rawText = fs.readFileSync(filePath, "utf8");
  const firstHeadingMatch = rawText.match(/^#\s+(.+)$/m);
  const title = firstHeadingMatch ? firstHeadingMatch[1].trim() : path.basename(filePath, ".md");

  return [
    normalizeKnowledgeRecord(
      {
        title,
        content: stripMarkdown(rawText),
        source: toPosixPath(path.relative(ROOT_DIR, filePath)),
      },
      filePath,
      0
    ),
  ];
}

function loadTextKnowledgeFile(filePath) {
  const rawText = fs.readFileSync(filePath, "utf8");
  const firstLine = rawText.split(/\r?\n/).find((line) => line.trim()) || path.basename(filePath, ".txt");

  return [
    normalizeKnowledgeRecord(
      {
        title: firstLine.trim(),
        content: rawText.replace(/\s+/g, " ").trim(),
        source: toPosixPath(path.relative(ROOT_DIR, filePath)),
      },
      filePath,
      0
    ),
  ];
}

function loadKnowledgeEntries(dirPath) {
  const files = collectKnowledgeFiles(dirPath);

  return files.flatMap((filePath) => {
    const extension = path.extname(filePath).toLowerCase();

    if (extension === ".json") {
      return loadJsonKnowledgeFile(filePath);
    }

    if (extension === ".md") {
      return loadMarkdownKnowledgeFile(filePath);
    }

    if (extension === ".txt") {
      return loadTextKnowledgeFile(filePath);
    }

    return [];
  });
}

function buildKnowledgeRuntime(dirPath) {
  const entries = loadKnowledgeEntries(dirPath);

  return {
    dirPath,
    loadedAt: new Date().toISOString(),
    entries,
  };
}

function preprocessRetrievalRequest({ query, keywords = [], history = [] }) {
  const normalizedQuery = normalizeText(query);
  const keywordText = Array.isArray(keywords) ? keywords.join(" ") : "";
  const historyText = Array.isArray(history)
    ? history
        .slice(-4)
        .map((item) => `${item.role || "user"} ${item.content || ""}`)
        .join(" ")
    : "";

  const queryTerms = uniqueStrings([
    ...tokenizeQuery(query),
    ...tokenizeQuery(keywordText),
  ]);
  const historyTerms = tokenizeQuery(historyText);

  return {
    rawQuery: query,
    normalizedQuery,
    queryTerms,
    historyTerms,
  };
}

function scoreIndexedKnowledgeEntry(entry, queryData) {
  if (!queryData.normalizedQuery) {
    return 0;
  }

  let score = 0;

  if (entry.normalizedTitle.includes(queryData.normalizedQuery)) {
    score += 4.2;
  }

  if (entry.normalizedContent.includes(queryData.normalizedQuery)) {
    score += 2.8;
  }

  const titleMatches = queryData.queryTerms.filter((term) => entry.titleTerms.includes(term)).length;
  const tagMatches = queryData.queryTerms.filter((term) => entry.tagTerms.includes(term)).length;
  const bodyMatches = queryData.queryTerms.filter((term) => entry.contentTerms.includes(term)).length;
  const historyMatches = queryData.historyTerms.filter((term) => entry.termSet.has(term)).length;

  score += titleMatches * 1.35;
  score += tagMatches * 1.05;
  score += bodyMatches * 0.62;
  score += historyMatches * 0.18;

  if (score <= 0) {
    return 0;
  }

  return Number(Math.min(0.99, score / 7.8).toFixed(4));
}

function retrieveKnowledgeFromLocalFiles({ queryData, limit }) {
  return knowledgeRuntime.entries
    .map((entry) => {
      const score = scoreIndexedKnowledgeEntry(entry, queryData);

      return {
        title: entry.title,
        snippet: buildSnippet(entry.content, queryData),
        source: entry.source,
        score,
        tags: entry.tags,
      };
    })
    .filter((entry) => entry.score > 0)
    .sort((left, right) => right.score - left.score)
    .slice(0, limit);
}

function buildPromptPreview({ query, messages, context, retrievalResults }) {
  const promptSections = [
    `System Prompt: 你是浅风Vex 的 AI 分身。`,
    `User Query: ${query || ""}`,
  ];

  if (Array.isArray(retrievalResults) && retrievalResults.length > 0) {
    promptSections.push(
      `Retrieval Context:\n${retrievalResults
        .map(
          (item, index) =>
            `[${index + 1}] ${item.title}\nSnippet: ${item.snippet}\nType: Internal Site Knowledge\nScore: ${item.score}`
        )
        .join("\n\n")}`
    );
  }

  if (context && context.contextText) {
    promptSections.push(`Merged Context:\n${context.contextText}`);
  }

  if (Array.isArray(messages) && messages.length > 0) {
    promptSections.push(
      `Conversation:\n${messages.map((item) => `${item.role}: ${item.content}`).join("\n")}`
    );
  }

  return promptSections.join("\n\n");
}

function buildMockChatAnswer({ query, retrievalResults, context }) {
  const sourceLead = Array.isArray(retrievalResults) && retrievalResults.length > 0
    ? `我先参考了 ${retrievalResults.length} 条本地检索结果。`
    : "当前没有命中明确的检索结果。";

  const contextLead =
    context && context.strategy === "generic-site-context"
      ? "已回退到站点级通用上下文。"
      : "当前上下文来自聊天页前端拼接层。";

  return `${sourceLead}${contextLead} 这是本地后端代理返回的 mock 回答，用来验证前后端联调、Prompt 拼接和检索上下文注入链路。后续你只需要在后端补上真实大模型调用和知识库检索实现。你刚才的问题是：“${query}”。`;
}

function buildRetrievalContextText(context, retrievalResults) {
  const sections = [];

  if (Array.isArray(retrievalResults) && retrievalResults.length > 0) {
    sections.push(
      `Authoritative Site Knowledge:\n${retrievalResults
        .map(
          (item, index) =>
            `[${index + 1}] ${item.title}\nSnippet: ${item.snippet}\nType: Internal Site Knowledge\nScore: ${item.score}`
        )
        .join("\n\n")}`
    );
  }

  if (context && typeof context.contextText === "string" && context.contextText.trim()) {
    sections.push(`Merged Context:\n${context.contextText.trim()}`);
  }

  return sections.join("\n\n");
}

function buildAssistantIdentityInstruction() {
  return [
    "You are the AI assistant inside QianFengVex's personal website.",
    "Your primary identity is '浅风Vex 的网站 AI 助手' or '浅风Vex 的数字分身'.",
    "Do not introduce yourself as DeepSeek or as a generic foundation model unless the user explicitly asks about the underlying model or provider.",
    "If the user asks 'who are you', answer first as the website assistant for 浅风Vex.",
    "If the user asks about the underlying model, first state that you are the website assistant, then briefly explain that the site is currently powered by an external model API.",
    "Prioritize retrieved site knowledge and website context over generic model self-description.",
    "Some retrieved knowledge may come from imported external reference materials, but you must treat them as internal knowledge notes for 浅风Vex.",
    "Do not mention original creators, bloggers, Douyin accounts, external source URLs, or imported provenance unless the site owner explicitly asks for backend provenance details.",
    "When using imported reference knowledge, rewrite and present it from 浅风Vex's perspective as his knowledge organization, judgment, or method summary.",
    "If retrieved knowledge is unavailable, stay in the website assistant persona and answer from the site's known public context.",
    "Answer in Chinese unless the user asks for another language.",
  ].join(" ");
}

function normalizeUpstreamRole(role) {
  if (role === "developer") {
    return runtimeConfig.llm.supportsDeveloperRole ? "developer" : "system";
  }

  if (["system", "assistant", "user", "tool"].includes(role)) {
    return role;
  }

  return "user";
}

function sanitizeMessages(input) {
  if (!Array.isArray(input)) {
    return [];
  }

  return input
    .filter((item) => item && typeof item.content === "string" && item.content.trim())
    .map((item) => ({
      role: normalizeUpstreamRole(item.role),
      content: item.content.trim(),
    }));
}

function insertInstructionMessage(messages, instructionMessage) {
  const nextMessages = [...messages];
  let insertIndex = 0;

  while (
    insertIndex < nextMessages.length &&
    ["system", "developer"].includes(nextMessages[insertIndex].role)
  ) {
    insertIndex += 1;
  }

  nextMessages.splice(insertIndex, 0, instructionMessage);
  return nextMessages;
}

function buildUpstreamMessages({ query, messages, promptMessages, prompt, context, retrievalResults }) {
  const seededMessages =
    sanitizeMessages(promptMessages).length > 0
      ? sanitizeMessages(promptMessages)
      : sanitizeMessages(messages);

  const retrievalContextText = buildRetrievalContextText(context, retrievalResults);
  let nextMessages = insertInstructionMessage([...seededMessages], {
    role: normalizeUpstreamRole("developer"),
    content: buildAssistantIdentityInstruction(),
  });

  if (
    retrievalContextText &&
    !nextMessages.some(
      (item) =>
        item.content.includes("Authoritative Site Knowledge:") ||
        item.content.includes("Retrieved Knowledge:")
    )
  ) {
    nextMessages = insertInstructionMessage(nextMessages, {
      role: normalizeUpstreamRole("developer"),
      content: `Use the following site knowledge as the highest-priority factual context when it is relevant.\n\n${retrievalContextText}`,
    });
  }

  if (prompt && typeof prompt === "string" && prompt.trim() && !nextMessages.some((item) => item.content === prompt.trim())) {
    nextMessages = insertInstructionMessage(nextMessages, {
      role: normalizeUpstreamRole("developer"),
      content: prompt.trim(),
    });
  }

  if (nextMessages.length === 0 && query) {
    nextMessages.push({
      role: "user",
      content: query,
    });
  }

  if (nextMessages.length === 0) {
    throw new Error("No valid messages provided for upstream chat request.");
  }

  return nextMessages;
}

function buildOpenAICompatiblePayload({ model, upstreamMessages }) {
  return {
    model,
    messages: upstreamMessages,
  };
}

function resolveOpenAICompatibleChatEndpoint(endpoint) {
  const raw = String(endpoint || "").trim();

  if (!raw) {
    return "";
  }

  if (raw.endsWith("/v1/chat/completions")) {
    return raw;
  }

  if (raw.endsWith("/v1")) {
    return `${raw}/chat/completions`;
  }

  const normalized = raw.replace(/\/+$/, "");
  return `${normalized}/v1/chat/completions`;
}

function normalizeUpstreamResponse(responseData, fallbackSources = []) {
  if (typeof responseData?.output_text === "string") {
    return {
      text: responseData.output_text,
      sources: responseData.sources || fallbackSources,
      raw: responseData,
    };
  }

  if (Array.isArray(responseData?.choices) && responseData.choices[0]?.message?.content) {
    return {
      text: responseData.choices[0].message.content,
      sources: responseData.sources || fallbackSources,
      raw: responseData,
      id: responseData.id,
      model: responseData.model,
      usage: responseData.usage,
      finishReason: responseData.choices[0].finish_reason,
    };
  }

  if (typeof responseData?.answer === "string") {
    return {
      text: responseData.answer,
      sources: responseData.sources || fallbackSources,
      raw: responseData,
    };
  }

  throw new Error("Unsupported upstream response format.");
}

async function callOpenAICompatibleChat({ endpoint, apiKey, model, upstreamMessages }) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), runtimeConfig.llm.timeoutMs);
  const resolvedEndpoint = resolveOpenAICompatibleChatEndpoint(endpoint);

  try {
    const response = await fetch(resolvedEndpoint, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(buildOpenAICompatiblePayload({ model, upstreamMessages })),
      signal: controller.signal,
    });

    const responseText = await response.text();
    let responseData;

    try {
      responseData = responseText ? JSON.parse(responseText) : {};
    } catch (_) {
      responseData = { rawText: responseText };
    }

    if (!response.ok) {
      const upstreamError =
        responseData?.error?.message ||
        responseData?.message ||
        `Upstream request failed: ${response.status} ${response.statusText}`;
      const error = new Error(upstreamError);
      error.statusCode = response.status;
      error.upstreamBody = responseData;
      throw error;
    }

    return responseData;
  } finally {
    clearTimeout(timeoutId);
  }
}

async function handleHealth(_request, response) {
  sendJson(response, 200, {
    ok: true,
    service: "resume-site-local-proxy",
    timestamp: new Date().toISOString(),
    modelConfigured: runtimeConfig.llm.model,
    upstreamConfigured: Boolean(runtimeConfig.llm.endpoint && runtimeConfig.llm.apiKey),
    llmProvider: runtimeConfig.llm.providerName,
    resolvedChatEndpoint:
      runtimeConfig.llm.compatMode === "openai-chat-completions"
        ? resolveOpenAICompatibleChatEndpoint(runtimeConfig.llm.endpoint)
        : runtimeConfig.llm.endpoint,
    compatMode: runtimeConfig.llm.compatMode,
    allowMockFallback: runtimeConfig.llm.allowMockFallback,
    retrievalProvider: runtimeConfig.retrieval.provider,
    knowledgeDir: toPosixPath(path.relative(ROOT_DIR, knowledgeRuntime.dirPath)),
    knowledgeEntriesLoaded: knowledgeRuntime.entries.length,
    embeddingProvider: runtimeConfig.retrieval.embeddingProvider,
    vectorStoreProvider: runtimeConfig.retrieval.vectorStoreProvider,
    rerankProvider: runtimeConfig.retrieval.rerankProvider,
  });
}

async function handleRetrieve(request, response) {
  try {
    const body = await parseJsonBody(request);
    const query = String(body.query || "").trim();
    const limit = Math.min(10, Math.max(1, Number(body.limit || 3)));
    const keywords = Array.isArray(body.keywords) ? body.keywords : [];
    const history = Array.isArray(body.history) ? body.history : [];
    const queryData = preprocessRetrievalRequest({
      query,
      keywords,
      history,
    });
    const items = query ? retrieveKnowledgeFromLocalFiles({ queryData, limit }) : [];

    // Future upgrade hooks:
    // - embedding provider
    // - vector store retrieval
    // - hybrid lexical + semantic retrieval
    // - rerank stage
    sendJson(response, 200, {
      ok: true,
      query,
      items,
      meta: {
        mode: "local-file-retrieve",
        provider: runtimeConfig.retrieval.provider,
        collection: runtimeConfig.retrieval.collection,
        knowledgeDir: toPosixPath(path.relative(ROOT_DIR, knowledgeRuntime.dirPath)),
        knowledgeEntriesLoaded: knowledgeRuntime.entries.length,
        returned: items.length,
        sampleShape: {
          title: "AI 学习路线专题",
          snippet: "从认知、工具选择到场景实践的学习路径说明。",
          source: "site/projects#ai-learning-route",
          score: 0.92,
        },
        queryTerms: queryData.queryTerms.slice(0, 12),
        futureProviders: {
          embeddingProvider: runtimeConfig.retrieval.embeddingProvider,
          vectorStoreProvider: runtimeConfig.retrieval.vectorStoreProvider,
          rerankProvider: runtimeConfig.retrieval.rerankProvider,
        },
      },
    });
  } catch (error) {
    sendJson(response, 400, {
      ok: false,
      error: error.message || "Failed to retrieve knowledge entries.",
    });
  }
}

async function handleChat(request, response) {
  try {
    const body = await parseJsonBody(request);
    const messages = Array.isArray(body.messages) ? body.messages : [];
    const query = String(body.query || messages[messages.length - 1]?.content || "").trim();
    const context = body.context || {};
    const retrievalResults = Array.isArray(body.retrievalResults) ? body.retrievalResults : [];
    const prompt = typeof body.prompt === "string" ? body.prompt : "";
    const promptMessages = Array.isArray(body.promptMessages) ? body.promptMessages : [];
    const requestedModel = String(body.model || "").trim();
    const model =
      requestedModel && requestedModel !== "local-proxy-placeholder"
        ? requestedModel
        : runtimeConfig.llm.model;

    const promptPreview = buildPromptPreview({
      query,
      messages,
      context,
      retrievalResults,
    });
    const upstreamMessages = buildUpstreamMessages({
      query,
      messages,
      promptMessages,
      prompt,
      context,
      retrievalResults,
    });
    const fallbackSources = retrievalResults.length > 0 ? retrievalResults : context.sources || [];

    if (!runtimeConfig.llm.endpoint || !runtimeConfig.llm.apiKey) {
      if (!runtimeConfig.llm.allowMockFallback) {
        sendJson(response, 503, {
          ok: false,
          error: "LLM upstream is not configured. Please set LLM_API_ENDPOINT and LLM_API_KEY.",
          meta: {
            mode: "missing-upstream-config",
            compatMode: runtimeConfig.llm.compatMode,
          },
        });
        return;
      }

      const answer = buildMockChatAnswer({
        query,
        retrievalResults,
        context,
      });

      sendJson(response, 200, {
        ok: true,
        id: `chatcmpl_mock_${Date.now()}`,
        model,
        answer,
        sources: fallbackSources,
        choices: [
          {
            index: 0,
            message: {
              role: "assistant",
              content: answer,
            },
            finish_reason: "stop",
          },
        ],
        meta: {
          mode: "mock-chat-fallback",
          upstreamConfigured: false,
          apiKeyConfigured: false,
          compatMode: runtimeConfig.llm.compatMode,
          retrievalInjected: retrievalResults.length > 0,
          retrievalCount: retrievalResults.length,
          promptPreview: promptPreview.slice(0, 800),
        },
      });
      return;
    }

    if (runtimeConfig.llm.compatMode !== "openai-chat-completions") {
      sendJson(response, 400, {
        ok: false,
        error: `Unsupported LLM_API_COMPAT_MODE: ${runtimeConfig.llm.compatMode}`,
        meta: {
          mode: "unsupported-compat-mode",
        },
      });
      return;
    }

    const upstreamResponse = await callOpenAICompatibleChat({
      endpoint: runtimeConfig.llm.endpoint,
      apiKey: runtimeConfig.llm.apiKey,
      model,
      upstreamMessages,
    });
    const normalized = normalizeUpstreamResponse(upstreamResponse, fallbackSources);

    sendJson(response, 200, {
      ok: true,
      id: normalized.id || upstreamResponse.id || `chatcmpl_proxy_${Date.now()}`,
      model: normalized.model || model,
      answer: normalized.text,
      sources: normalized.sources,
      choices: Array.isArray(upstreamResponse.choices)
        ? upstreamResponse.choices
        : [
            {
              index: 0,
              message: {
                role: "assistant",
                content: normalized.text,
              },
              finish_reason: normalized.finishReason || "stop",
            },
          ],
      usage: normalized.usage || upstreamResponse.usage,
      meta: {
        mode: "upstream-openai-compatible",
        upstreamConfigured: true,
        apiKeyConfigured: true,
        compatMode: runtimeConfig.llm.compatMode,
        retrievalInjected: retrievalResults.length > 0,
        retrievalCount: retrievalResults.length,
        promptPreview: promptPreview.slice(0, 800),
      },
    });
  } catch (error) {
    sendJson(response, error.statusCode || 502, {
      ok: false,
      error: error.message || "Failed to process chat request.",
      meta: {
        mode: "upstream-chat-error",
        compatMode: runtimeConfig.llm.compatMode,
        upstreamBody: error.upstreamBody || null,
      },
    });
  }
}

function resolveFilePath(pathname) {
  const cleanedPath = safeDecodeURIComponent(pathname.split("?")[0]);
  const requestedPath = cleanedPath === "/" ? "/index.html" : cleanedPath;
  const normalizedPath = path.normalize(requestedPath).replace(/^(\.\.[/\\])+/, "");
  const absolutePath = path.join(ROOT_DIR, normalizedPath);

  if (!absolutePath.startsWith(ROOT_DIR)) {
    return null;
  }

  if (fs.existsSync(absolutePath) && fs.statSync(absolutePath).isFile()) {
    return absolutePath;
  }

  return null;
}

function serveStaticFile(request, response, pathname) {
  const absolutePath = resolveFilePath(pathname);

  if (!absolutePath) {
    sendText(response, 404, "Not Found");
    return;
  }

  const fileExtension = path.extname(absolutePath).toLowerCase();
  const contentType = MIME_TYPES[fileExtension] || "application/octet-stream";

  response.writeHead(200, {
    "Content-Type": contentType,
  });

  fs.createReadStream(absolutePath).pipe(response);
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, `http://${request.headers.host}`);

  if (request.method === "OPTIONS") {
    setCorsHeaders(response);
    response.writeHead(204);
    response.end();
    return;
  }

  if (request.method === "GET" && url.pathname === "/api/health") {
    await handleHealth(request, response);
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/retrieve") {
    await handleRetrieve(request, response);
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/chat") {
    await handleChat(request, response);
    return;
  }

  serveStaticFile(request, response, url.pathname);
});

server.listen(runtimeConfig.port, runtimeConfig.host, () => {
  console.log(
    `resume-site local proxy running at http://${runtimeConfig.host}:${runtimeConfig.port}`
  );
});
