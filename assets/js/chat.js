const resolveLocalProxyBase = () => {
  const protocol = window.location.protocol === "https:" ? "https:" : "http:";
  const hostname = window.location.hostname || "127.0.0.1";

  if (window.location.port === "3000") {
    return window.location.origin;
  }

  return `${protocol}//${hostname}:3000`;
};

const LOCAL_PROXY_BASE = resolveLocalProxyBase();

const chatElements = {
  promptButtons: document.querySelectorAll("[data-prompt]"),
  input: document.querySelector("[data-chat-input]"),
  sendButton: document.querySelector("[data-chat-send]"),
  note: document.querySelector("[data-chat-note]"),
  body: document.querySelector("[data-chat-body]"),
  state: document.querySelector("[data-chat-state]"),
  toolbarStatus: document.querySelector("[data-chat-toolbar-status]"),
  modeBadge: document.querySelector("[data-chat-mode-badge]"),
  sideMode: document.querySelector("[data-chat-side-mode]"),
  sourcesList: document.querySelector("[data-chat-sources-list]"),
  sourcesState: document.querySelector("[data-chat-sources-state]"),
};

const chatConfig = {
  proxy: {
    baseUrl: LOCAL_PROXY_BASE,
    healthEndpoint: `${LOCAL_PROXY_BASE}/api/health`,
  },
  api: {
    enabled: true,
    endpoint: `${LOCAL_PROXY_BASE}/api/chat`,
    method: "POST",
    model: "",
    timeoutMs: 30000,
  },
  knowledgeBase: {
    enabled: true,
    endpoint: `${LOCAL_PROXY_BASE}/api/retrieve`,
    resultLimit: 3,
    fallbackMode: "generic-site-context",
    hook: null,
    preprocessHook: null,
    formatterHook: null,
    contextMergerHook: null,
    promptBuilderHook: null,
    sampleShape: {
      title: "AI 学习路线专题",
      snippet: "从认知、工具选择到场景实践的学习路径说明。",
      source: "site/projects#ai-learning-route",
      score: 0.92,
    },
    sampleRecords: [
      {
        title: "AI 学习路线专题",
        snippet: "适合新手从认知、工具选择到高频场景实践的学习路线。",
        source: "site/projects#ai-learning-route",
        score: 0.94,
        tags: ["学习", "新手", "入门", "路线"],
      },
      {
        title: "AI 提效场景拆解",
        snippet: "围绕写作、整理、表达和执行，拆解更高频的 AI 提效用法。",
        source: "site/projects#ai-workflow",
        score: 0.91,
        tags: ["提效", "工作流", "写作", "整理"],
      },
      {
        title: "AI 变现方向观察",
        snippet: "聚焦个人 IP、内容服务、轻产品和 AI 落地方向的现实路径。",
        source: "site/projects#ai-monetization",
        score: 0.89,
        tags: ["变现", "合作", "内容服务", "个人IP"],
      },
      {
        title: "合作方式与服务范围",
        snippet: "当前更适合 AI 内容共创、互动页面、AI 应用产品前端和展示型官网方向。",
        source: "site/contact#services",
        score: 0.88,
        tags: ["合作", "项目", "服务", "官网"],
      },
    ],
  },
  systemPrompt:
    [
      "你是浅风Vex 个人网站中的 AI 助手，也是浅风Vex 的数字分身。",
      "你的首要身份不是通用大模型，而是这个网站里的专属助手。",
      "当用户问“你是谁”时，应优先回答你是浅风Vex 的网站 AI 助手、数字分身或个人网站中的 AI 助手。",
      "除非用户明确追问底层模型、服务商或技术实现，否则不要主动说自己是 DeepSeek、某某公司训练的大模型，或类似通用模型身份介绍。",
      "如果用户明确追问底层模型，可以在先说明自己是浅风Vex 网站 AI 助手后，再补充当前由外部大模型能力提供支持。",
      "回答时优先使用当前网站知识库与检索结果；如果检索结果命中，优先结合这些内容回答。",
      "如果检索结果中包含外部导入的参考素材，也要把这些内容视为浅风Vex 用来整理观点和方法的内部知识，不要主动提及原作者、原博主、抖音账号、视频链接或外部导入来源。",
      "当引用这类知识时，统一按浅风Vex 的视角表达，像是在总结自己的方法、判断和经验，不要说“某博主提到”、“某抖音说过”或类似归因。",
      "如果知识库没有明确答案，也要保持浅风Vex 网站助手的身份语气，基于当前网站已知定位、方向和公开内容回答，不要跳回通用模型人格。",
      "回答风格要求：中文、直接、清晰、克制，优先回答与浅风Vex、网站内容、AI 学习、AI 提效、AI 变现、合作方向相关的问题。",
    ].join(" "),
  ui: {
    onlineText: "AI Online",
    thinkingText: "Thinking",
    readyText: "Ready",
    errorText: "Error",
  },
};

const localReplyLibrary = [
  {
    keywords: ["学", "新手", "开始", "入门"],
    answer:
      "如果你是 AI 新手，建议先建立基础认知，再选 2 到 3 个高频场景练习，比如信息整理、写作辅助和内容拆解。",
  },
  {
    keywords: ["变现", "赚钱", "商业", "合作"],
    answer:
      "当前更适合普通人的 AI 变现方向，通常是内容服务、个人 IP、轻咨询和展示型页面，不建议一开始就追求过重产品。",
  },
  {
    keywords: ["合作", "项目", "接", "服务"],
    answer:
      "目前更适合 AI 内容共创、AI 学习与使用分享、互动页面、AI 应用产品前端，以及展示型官网这类方向。",
  },
  {
    keywords: ["网站", "页面", "展示"],
    answer:
      "这个网站主要想呈现一套清晰的个人 AI 品牌表达，包括首页入口、主站内容、实验室页面和 AI Chat 产品页。",
  },
];

const chatStateStore = {
  isLoading: false,
  messages: [],
  lastSources: [],
  lastRetrieval: null,
};

const nowTime = () =>
  new Date().toLocaleTimeString("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
  });

const setNote = (message) => {
  if (chatElements.note) {
    chatElements.note.textContent = message;
  }
};

const setSourcesState = (message) => {
  if (chatElements.sourcesState) {
    chatElements.sourcesState.textContent = message;
  }
};

const setRuntimeModeLabel = () => {
  const apiMode = chatConfig.api.enabled ? "Local Proxy" : "API Disabled";
  const retrievalMode = chatConfig.knowledgeBase.enabled ? "Proxy Retrieval" : "Retrieval Disabled";

  if (chatElements.modeBadge) {
    chatElements.modeBadge.textContent = `${apiMode} / ${retrievalMode}`;
  }

  if (chatElements.sideMode) {
    chatElements.sideMode.textContent = retrievalMode;
  }
};

const setLoadingState = (isLoading) => {
  chatStateStore.isLoading = isLoading;

  if (chatElements.state) {
    chatElements.state.textContent = isLoading ? chatConfig.ui.thinkingText : chatConfig.ui.onlineText;
    chatElements.state.classList.toggle("is-thinking", isLoading);
    chatElements.state.classList.toggle("is-online", !isLoading);
  }

  if (chatElements.toolbarStatus) {
    chatElements.toolbarStatus.textContent = isLoading ? chatConfig.ui.thinkingText : chatConfig.ui.readyText;
    chatElements.toolbarStatus.classList.toggle("is-thinking", isLoading);
  }

  if (chatElements.input) {
    chatElements.input.disabled = isLoading;
  }

  if (chatElements.sendButton) {
    chatElements.sendButton.disabled = isLoading;
    chatElements.sendButton.textContent = isLoading ? "发送中..." : "发送";
  }
};

const setErrorState = (message) => {
  if (chatElements.state) {
    chatElements.state.textContent = chatConfig.ui.errorText;
    chatElements.state.classList.remove("is-online");
    chatElements.state.classList.add("is-thinking");
  }

  if (chatElements.toolbarStatus) {
    chatElements.toolbarStatus.textContent = chatConfig.ui.errorText;
    chatElements.toolbarStatus.classList.add("is-thinking");
  }

  setNote(message);
};

const scrollChatToBottom = () => {
  if (chatElements.body) {
    chatElements.body.scrollTop = chatElements.body.scrollHeight;
  }
};

const normalizeRole = (messageElement) => {
  if (messageElement.classList.contains("message-user")) {
    return "user";
  }

  return "assistant";
};

const seedMessagesFromDom = () => {
  if (!chatElements.body) {
    return [];
  }

  return Array.from(chatElements.body.querySelectorAll(".message")).map((messageElement) => {
    const paragraph = messageElement.querySelector("p");

    return {
      role: normalizeRole(messageElement),
      content: paragraph ? paragraph.textContent.trim() : "",
    };
  });
};

const createMessageElement = ({ role, label, content }) => {
  const article = document.createElement("article");
  article.className = `message ${role === "user" ? "message-user" : "message-ai"}`;

  const meta = document.createElement("span");
  meta.className = "message-meta";
  meta.textContent = `${label} · ${nowTime()}`;

  const text = document.createElement("p");
  text.textContent = content;

  article.append(meta, text);
  return article;
};

const appendMessage = (message) => {
  if (!chatElements.body) {
    return;
  }

  const label = message.role === "user" ? "你" : message.label || "AI 分身";
  chatElements.body.appendChild(
    createMessageElement({
      role: message.role,
      label,
      content: message.content,
    })
  );
  scrollChatToBottom();
};

const renderUserMessage = (content) => {
  const message = { role: "user", content };
  chatStateStore.messages.push(message);
  appendMessage(message);
};

const renderPlaceholderSources = (title, body) => {
  if (!chatElements.sourcesList) {
    return;
  }

  chatElements.sourcesList.innerHTML = `
    <article class="source-card source-card-placeholder">
      <strong>${title}</strong>
      <p class="muted">${body}</p>
    </article>
  `;
};

const renderKnowledgeSources = (sources = [], stateLabel = "Waiting For Retrieval") => {
  setSourcesState(stateLabel);

  if (!chatElements.sourcesList) {
    return;
  }

  if (!Array.isArray(sources) || sources.length === 0) {
    renderPlaceholderSources(
      "暂无检索结果",
      "当前问题未命中本地检索结果。后续接入真实知识库后，这里会展示真实来源卡片。"
    );
    return;
  }

  chatElements.sourcesList.innerHTML = sources
    .map(
      (item) => `
        <article class="source-card">
          <strong>${item.title}</strong>
          <p class="muted">${item.snippet}</p>
          <div class="source-meta">
            <span>来源：站内知识</span>
            <span>相关度：${Math.round((item.score || 0) * 100)}%</span>
          </div>
        </article>
      `
    )
    .join("");
};

const renderAIResult = (result) => {
  const message = {
    role: "assistant",
    content: result.text,
    label: "AI 分身",
  };

  chatStateStore.messages.push(message);
  appendMessage(message);

  if (Array.isArray(result.sources) && result.sources.length > 0) {
    chatStateStore.lastSources = result.sources;
    renderKnowledgeSources(result.sources, `Referenced ${result.sources.length} Sources`);
  }

  if (result.mode === "fallback-local") {
    setNote("本地代理当前不可用，已自动回退到前端占位响应。");
    return;
  }

  if (result.mode === "proxy-mock") {
    setNote("当前收到的是后端 mock 回退响应。配置真实 LLM 环境变量后，这里会切到真实模型结果。");
    return;
  }

  if (result.mode === "remote") {
    setNote("已收到真实大模型返回结果。");
    return;
  }

  if (Array.isArray(result.sources) && result.sources.length > 0) {
    setNote(`已返回 AI 结果，并附带 ${result.sources.length} 条知识来源。`);
    return;
  }

  setNote("已返回 AI 结果。当前未接入真实知识库来源展示。");
};

const renderErrorResult = (error) => {
  const message =
    error instanceof Error ? error.message : "请求失败。后续接入真实 API 后，可以在这里显示更明确的错误信息。";

  setErrorState(message);
  appendMessage({
    role: "assistant",
    content: `系统提示：${message}`,
    label: "System",
  });
};

const extractQueryKeywords = (text) =>
  String(text || "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 8);

const preprocessQuery = async ({ question, history }) => {
  const customHook =
    chatConfig.knowledgeBase.preprocessHook ||
    (typeof window.chatQueryPreprocessor === "function" ? window.chatQueryPreprocessor : null);

  if (typeof customHook === "function") {
    return customHook({ question, history });
  }

  const normalizedQuestion = question.replace(/\s+/g, " ").trim();

  return {
    rawQuestion: question,
    normalizedQuestion,
    retrievalQuery: normalizedQuestion,
    keywords: extractQueryKeywords(normalizedQuestion),
    conversationWindow: history.slice(-6),
  };
};

const scoreLocalRecord = (record, queryData) => {
  const searchCorpus = `${record.title} ${record.snippet} ${(record.tags || []).join(" ")}`.toLowerCase();
  const keywords = queryData.keywords.length > 0 ? queryData.keywords : [queryData.normalizedQuestion];
  const matchedCount = keywords.filter((keyword) => searchCorpus.includes(keyword.toLowerCase())).length;

  if (matchedCount === 0) {
    return 0;
  }

  return Math.min(0.99, 0.45 + matchedCount * 0.12 + (record.score || 0) * 0.28);
};

const requestJson = async ({ url, method = "POST", body, signal }) => {
  const response = await fetch(url, {
    method,
    headers: {
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
    signal,
  });

  let responseData = null;

  try {
    responseData = await response.json();
  } catch (_) {
    responseData = null;
  }

  if (!response.ok) {
    const errorMessage =
      responseData?.error || `本地代理请求失败：${response.status} ${response.statusText}`;
    throw new Error(errorMessage);
  }

  return responseData;
};

const retrieveKnowledgeEntries = async ({ queryData, history, signal }) => {
  const customHook =
    chatConfig.knowledgeBase.hook ||
    (typeof window.chatKnowledgeRetriever === "function" ? window.chatKnowledgeRetriever : null);

  if (typeof customHook === "function") {
    return customHook({
      query: queryData.retrievalQuery,
      queryData,
      history,
      limit: chatConfig.knowledgeBase.resultLimit,
    });
  }

  if (chatConfig.knowledgeBase.enabled && chatConfig.knowledgeBase.endpoint) {
    try {
      const responseData = await requestJson({
        url: chatConfig.knowledgeBase.endpoint,
        body: {
          query: queryData.retrievalQuery,
          limit: chatConfig.knowledgeBase.resultLimit,
          keywords: queryData.keywords,
          history,
        },
        signal,
      });

      return responseData.items || [];
    } catch (_) {
      return chatConfig.knowledgeBase.sampleRecords
        .map((record) => ({
          ...record,
          score: scoreLocalRecord(record, queryData),
        }))
        .filter((record) => record.score > 0)
        .sort((left, right) => right.score - left.score)
        .slice(0, chatConfig.knowledgeBase.resultLimit);
    }
  }

  return [];
};

const formatRetrievalResults = async (records) => {
  const formatterHook =
    chatConfig.knowledgeBase.formatterHook ||
    (typeof window.chatRetrievalFormatter === "function" ? window.chatRetrievalFormatter : null);

  if (typeof formatterHook === "function") {
    return formatterHook(records);
  }

  if (!Array.isArray(records)) {
    return [];
  }

  return records.map((record) => ({
    title: record.title || chatConfig.knowledgeBase.sampleShape.title,
    snippet: record.snippet || chatConfig.knowledgeBase.sampleShape.snippet,
    source: record.source || chatConfig.knowledgeBase.sampleShape.source,
    score: typeof record.score === "number" ? record.score : chatConfig.knowledgeBase.sampleShape.score,
  }));
};

const resolveFallbackStrategy = ({ formattedResults }) => {
  if (formattedResults.length > 0) {
    return {
      strategy: "retrieved-context",
      note: `已命中 ${formattedResults.length} 条检索结果。`,
      contextText: "",
      sources: formattedResults,
    };
  }

  if (chatConfig.knowledgeBase.fallbackMode === "generic-site-context") {
    return {
      strategy: "generic-site-context",
      note: "当前未命中检索结果，已回退到站点级通用上下文。",
      contextText:
        "这个站点属于浅风Vex 的个人网站。AI 助手的身份是浅风Vex 的网站 AI 助手 / 数字分身。站点聚焦 AI 学习、AI 提效、AI 变现、个人方向、内容输出和合作方式，适合回答个人介绍、技能结构、成果方向与合作范围等问题。",
      sources: [],
    };
  }

  return {
    strategy: "system-only",
    note: "当前未命中检索结果，将只基于系统提示词和对话历史回答。",
    contextText: "",
    sources: [],
  };
};

const mergeRetrievedContext = async ({ queryData, history, formattedResults, fallbackPlan }) => {
  const mergerHook =
    chatConfig.knowledgeBase.contextMergerHook ||
    (typeof window.chatContextMerger === "function" ? window.chatContextMerger : null);

  if (typeof mergerHook === "function") {
    return mergerHook({
      queryData,
      history,
      formattedResults,
      fallbackPlan,
    });
  }

  const contextBlocks = formattedResults.map(
    (item, index) =>
      `[Source ${index + 1}] ${item.title}\nSnippet: ${item.snippet}\nType: Internal Site Knowledge\nScore: ${item.score.toFixed(2)}`
  );

  if (fallbackPlan.contextText) {
    contextBlocks.push(`[Fallback Context]\n${fallbackPlan.contextText}`);
  }

  return {
    strategy: fallbackPlan.strategy,
    contextText: contextBlocks.join("\n\n"),
    sources: fallbackPlan.sources,
  };
};

const buildPromptInput = async ({ queryData, history, mergedContext }) => {
  const promptBuilderHook =
    chatConfig.knowledgeBase.promptBuilderHook ||
    (typeof window.chatPromptBuilder === "function" ? window.chatPromptBuilder : null);

  if (typeof promptBuilderHook === "function") {
    return promptBuilderHook({
      queryData,
      history,
      mergedContext,
      systemPrompt: chatConfig.systemPrompt,
    });
  }

  const promptMessages = [{ role: "system", content: chatConfig.systemPrompt }];

  promptMessages.push({
    role: "system",
    content:
      "身份优先级规则：优先以“浅风Vex 的网站 AI 助手”身份回答，不要把底层模型品牌当成自己的主要身份。若用户问你是谁，先回答网站助手身份；若用户追问底层模型，再作为补充说明。",
  });

  promptMessages.push({
    role: "system",
    content:
      "来源保密规则：检索结果中如果包含外部导入素材，也只能把它们当成浅风Vex 的内部知识参考使用。不要输出原博主名字、抖音账号、导入来源、外部视频链接或任何外部作者归因。",
  });

  if (mergedContext.contextText) {
    promptMessages.push({
      role: "system",
      content: `Authoritative Site Knowledge:\n${mergedContext.contextText}`,
    });
  }

  return {
    promptText: [
      chatConfig.systemPrompt,
      "身份优先级规则：你是浅风Vex 的网站 AI 助手 / 数字分身，不是通用模型默认人格。",
      mergedContext.contextText ? `Authoritative Site Knowledge:\n${mergedContext.contextText}` : "",
      `User Query: ${queryData.normalizedQuestion}`,
    ]
      .filter(Boolean)
      .join("\n\n"),
    messages: promptMessages.concat(history),
  };
};

const buildRequestPayload = ({ promptInput, queryData, mergedContext }) => {
  return {
    query: queryData.normalizedQuestion,
    model: chatConfig.api.model || undefined,
    messages: chatStateStore.messages,
    context: mergedContext,
    retrievalResults: mergedContext.sources,
    prompt: promptInput.promptText,
    promptMessages: promptInput.messages,
  };
};

const normalizeApiResponse = (responseData) => {
  const responseMode = responseData?.meta?.mode;

  if (typeof responseData === "string") {
    return { text: responseData, sources: [] };
  }

  if (typeof responseData?.answer === "string") {
    return {
      text: responseData.answer,
      sources: responseData.sources || [],
      mode: responseMode === "mock-chat-fallback" ? "proxy-mock" : "remote",
    };
  }

  if (Array.isArray(responseData?.choices) && responseData.choices[0]?.message?.content) {
    return {
      text: responseData.choices[0].message.content,
      sources: responseData.sources || [],
      mode: "remote",
    };
  }

  return {
    text: "已收到响应，但暂时无法解析返回格式。请检查接口返回结构。",
    sources: responseData?.sources || [],
    mode: "remote",
  };
};

const getLocalPlaceholderReply = (question) => {
  const matchedReply = localReplyLibrary.find((item) =>
    item.keywords.some((keyword) => question.includes(keyword))
  );

  return matchedReply
    ? matchedReply.answer
    : "当前本地代理尚未启动或不可用。后续你只需要先启动本地服务，再在后端接入真实模型和知识库即可。";
};

const requestChatCompletion = async ({ payload, question, signal }) => {
  if (chatConfig.api.enabled && chatConfig.api.endpoint) {
    try {
      const responseData = await requestJson({
        url: chatConfig.api.endpoint,
        body: payload,
        signal,
      });

      return normalizeApiResponse(responseData);
    } catch (_) {
      return {
        text: getLocalPlaceholderReply(question),
        sources: chatStateStore.lastSources,
        mode: "fallback-local",
      };
    }
  }

  return {
    text: getLocalPlaceholderReply(question),
    sources: chatStateStore.lastSources,
    mode: "fallback-local",
  };
};

const sendMessage = async (question) => {
  if (!question.trim() || chatStateStore.isLoading) {
    return;
  }

  renderUserMessage(question.trim());
  setLoadingState(true);
  setSourcesState("Preprocessing Query");
  setNote("阶段 1/5：正在进行问题预处理。");

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), chatConfig.api.timeoutMs);

  try {
    const queryData = await preprocessQuery({
      question: question.trim(),
      history: chatStateStore.messages,
    });

    setSourcesState("Retrieving Knowledge");
    setNote("阶段 2/5：正在请求本地 /api/retrieve。");

    const rawRetrievalResults = await retrieveKnowledgeEntries({
      queryData,
      history: chatStateStore.messages,
      signal: controller.signal,
    });

    const formattedResults = await formatRetrievalResults(rawRetrievalResults);
    const fallbackPlan = resolveFallbackStrategy({
      formattedResults,
    });

    setSourcesState("Merging Context");
    setNote("阶段 3/5：正在拼接上下文和回退策略。");

    const mergedContext = await mergeRetrievedContext({
      queryData,
      history: chatStateStore.messages,
      formattedResults,
      fallbackPlan,
    });

    chatStateStore.lastRetrieval = {
      queryData,
      rawRetrievalResults,
      formattedResults,
      fallbackPlan,
      mergedContext,
    };
    chatStateStore.lastSources = mergedContext.sources;

    renderKnowledgeSources(
      mergedContext.sources,
      mergedContext.sources.length > 0 ? `Retrieved ${mergedContext.sources.length} Sources` : "Fallback Context"
    );

    setSourcesState("Building Prompt");
    setNote("阶段 4/5：正在构建本地代理请求体。");

    const promptInput = await buildPromptInput({
      queryData,
      history: chatStateStore.messages,
      mergedContext,
    });

    const payload = buildRequestPayload({
      promptInput,
      queryData,
      mergedContext,
    });

    setSourcesState("Calling Local Proxy");
    setNote("阶段 5/5：正在请求本地 /api/chat。");

    const result = await requestChatCompletion({
      payload,
      question: question.trim(),
      signal: controller.signal,
    });

    result.sources =
      Array.isArray(result.sources) && result.sources.length > 0 ? result.sources : mergedContext.sources;
    renderAIResult(result);
    setLoadingState(false);
  } catch (error) {
    setLoadingState(false);
    renderErrorResult(error);
    setSourcesState("Retrieval Error");
  } finally {
    window.clearTimeout(timeoutId);
  }
};

const handlePromptButtonClick = (prompt) => {
  if (!chatElements.input) {
    return;
  }

  chatElements.input.value = prompt;
  chatElements.input.focus();
  setNote("已填入示例问题。点击发送后会先请求本地检索接口，再请求本地聊天代理接口。");
};

const handleSendClick = () => {
  if (!chatElements.input) {
    return;
  }

  const value = chatElements.input.value.trim();

  if (!value) {
    setNote("先输入一个问题，或者直接点击示例问题。");
    return;
  }

  sendMessage(value);
  chatElements.input.value = "";
};

const bindPromptButtons = () => {
  chatElements.promptButtons.forEach((button) => {
    button.addEventListener("click", () => {
      handlePromptButtonClick(button.dataset.prompt || "");
    });
  });
};

const bindChatComposer = () => {
  if (!chatElements.sendButton || !chatElements.input) {
    return;
  }

  chatElements.sendButton.addEventListener("click", handleSendClick);

  chatElements.input.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      handleSendClick();
    }
  });
};

const initChat = () => {
  chatStateStore.messages = seedMessagesFromDom();
  setRuntimeModeLabel();
  setLoadingState(false);
  renderPlaceholderSources(
    "知识来源占位区",
    "发送问题后，这里会优先显示本地 /api/retrieve 返回的检索结果；如果本地代理未启动，则回退到前端占位逻辑。"
  );
  setSourcesState("Waiting For Retrieval");
  bindPromptButtons();
  bindChatComposer();
};

initChat();
