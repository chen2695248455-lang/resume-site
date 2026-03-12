# Resume Site Local Proxy

这个项目现在包含：

- 静态多页面前端
- 本地 Node 代理服务
- 本地文件知识库
- `/api/chat`
- `/api/retrieve`
- `/api/health`

## 启动方式

在项目目录运行：

```bash
cd /home/chen2/code/code/resume-site
npm start
```

服务启动后，访问：

```text
http://127.0.0.1:3000/index.html
http://127.0.0.1:3000/chat.html
```

## 健康检查

浏览器或命令行访问：

```text
http://127.0.0.1:3000/api/health
```

## 环境变量

复制示例文件后再按需修改：

```bash
cp .env.example .env
```

真实大模型接入相关变量：

- `LLM_PROVIDER_NAME`
- `LLM_API_ENDPOINT`
- `LLM_MODEL`
- `LLM_API_KEY`
- `LLM_API_COMPAT_MODE`
- `LLM_REQUEST_TIMEOUT_MS`
- `LLM_ALLOW_MOCK_FALLBACK`
- `LLM_SUPPORTS_DEVELOPER_ROLE`
- `KB_PROVIDER`
- `KB_COLLECTION`
- `KB_DIR`
- `EMBEDDING_PROVIDER`
- `VECTOR_STORE_PROVIDER`
- `RERANK_PROVIDER`

当前项目已按 VectorEngine 文档收敛到 OpenAI 兼容接入方式。

推荐配置示例：

```env
LLM_PROVIDER_NAME=vectorengine-openai-compatible
LLM_API_ENDPOINT=https://api.vectorengine.ai/v1/chat/completions
LLM_MODEL=YOUR_VECTORENGINE_MODEL_ID
LLM_API_KEY=YOUR_REAL_API_TOKEN
LLM_API_COMPAT_MODE=openai-chat-completions
LLM_REQUEST_TIMEOUT_MS=45000
LLM_ALLOW_MOCK_FALLBACK=true
LLM_SUPPORTS_DEVELOPER_ROLE=false
KB_PROVIDER=local-files
KB_COLLECTION=profile-site
KB_DIR=knowledge
EMBEDDING_PROVIDER=placeholder
VECTOR_STORE_PROVIDER=placeholder
RERANK_PROVIDER=placeholder
```

关于 `LLM_API_ENDPOINT`：

- 当前推荐直接填完整地址：
  - `https://api.vectorengine.ai/v1/chat/completions`
- 后端也兼容你填：
  - `https://api.vectorengine.ai`
  - `https://api.vectorengine.ai/v1`
- 服务启动后会自动归一化成真正的 `chat/completions` 地址

关于 `LLM_MODEL`：

- 文档里没有固定写死你实际要用的模型 ID
- 需要你从服务商控制台或模型列表接口确认后再填写
- 当前仓库不会猜模型名

关于 `LLM_SUPPORTS_DEVELOPER_ROLE`：

- 当前文档不能可靠确认是否支持 developer role
- 现阶段建议保持 `false`
- 如果你后续确认目标模型支持，再改成 `true`

## 当前联调方式

- 前端 `chat.js` 会优先请求本地：
  - `POST /api/retrieve`
  - `POST /api/chat`
- 如果本地代理不可用，前端仍会回退到本地占位逻辑

## 本地知识库目录

当前知识库目录是：

```text
/home/chen2/code/code/resume-site/knowledge
```

当前已提供示例文件：

- `knowledge/profile.json`
- `knowledge/site-overview.md`
- `knowledge/contact.txt`

后端启动时会把这些文件加载到内存中，并提供给 `/api/retrieve` 做本地检索。

## 如何新增知识条目

你可以直接往 `knowledge/` 目录新增文件，支持：

- `.json`
- `.md`
- `.txt`

推荐方式：

1. 新增 `.json` 文件
2. 用数组放多个条目
3. 每条尽量包含：
   - `title`
   - `content`
   - `source`
   - `tags`

示例：

```json
[
  {
    "id": "resume-summary",
    "title": "个人简介",
    "content": "这里写你的知识内容",
    "source": "knowledge/example.json#resume-summary",
    "tags": ["简介", "个人介绍"]
  }
]
```

新增知识文件后，重启本地服务即可重新加载。

## /api/retrieve 当前行为

- 已从硬编码 mock 升级为本地文件知识库检索
- 当前使用最小可运行的本地检索方式：
  - query 预处理
  - 文本归一化
  - 关键词 / 简单分词匹配
  - 打分
  - 排序
  - snippet 截断
- 返回结构保持为：
  - `title`
  - `snippet`
  - `source`
  - `score`

未来升级位已经预留：

- `EMBEDDING_PROVIDER`
- `VECTOR_STORE_PROVIDER`
- `RERANK_PROVIDER`

## /api/chat 当前行为

- 已支持读取后端环境变量中的真实大模型配置
- 当前按 VectorEngine 的 OpenAI 兼容 `chat/completions` 请求体发送
- API key 只在后端读取，不会暴露到前端
- 如果未配置 `LLM_API_ENDPOINT` / `LLM_API_KEY`
  - 且 `LLM_ALLOW_MOCK_FALLBACK=true`
  - 后端会继续返回 mock 响应，方便本地联调
- 如果已经配置真实上游，但上游返回错误
  - 后端会返回结构化错误
  - 前端会显示错误态，不会卡死

## 如何验证 /api/chat 已经不是 mock

1. 正确填写 `.env`
2. 启动本地服务：

```bash
npm start
```

3. 打开：

```text
http://127.0.0.1:3000/chat.html
```

4. 发送问题后观察：
- 如果是 mock 回退，聊天页提示会说明是本地占位响应
- 如果是真实上游返回，聊天页会显示真实回答
- 如果你访问 `/api/health`，还能看到：
  - `llmProvider`
  - `resolvedChatEndpoint`

也可以直接看接口返回：

```bash
curl -X POST http://127.0.0.1:3000/api/chat \
  -H 'Content-Type: application/json' \
  -d '{"query":"请介绍一下你自己","messages":[{"role":"user","content":"请介绍一下你自己"}]}'
```

返回 JSON 里的 `meta.mode`：
- `mock-chat-fallback`：仍在走 mock
- `upstream-openai-compatible`：已走真实上游
- `upstream-chat-error`：已请求真实上游，但返回错误

## 导入抖音博主知识库

当前项目已经补了一条独立的导入脚本，用于把抖音博主或视频内容转成当前网站可检索的本地知识文件。

方案说明：

- 当前按方案 B 落地
- 内容来源走 TikHub API 路线
- 文本转写走 `faster-whisper`
- 输出目录写入 `knowledge/creators/`
- 现有 `/api/retrieve` 会递归加载这个目录，不需要改前端

### 导入脚本位置

```text
scripts/import_douyin_creator_knowledge.py
```

### 依赖安装

优先建议在项目目录创建独立虚拟环境：

```bash
cd /home/chen2/code/code/resume-site
python3 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
python -m pip install -r requirements-douyin-import.txt
```

如果你的系统没有 `python3-venv` 或 `ensurepip`，可以退回到用户空间安装：

```bash
cd /home/chen2/code/code/resume-site
curl -fsSL https://bootstrap.pypa.io/get-pip.py -o get-pip.py
python3 get-pip.py --user --break-system-packages
python3 -m pip install --user --break-system-packages -r requirements-douyin-import.txt
```

这条路径不会修改前端代码，也不会影响当前 Node 服务，只会把 Python 依赖装到当前用户目录下。

### 需要填写的环境变量

把这些值补到 `.env`：

```env
TIKHUB_API_KEY=YOUR_TIKHUB_API_TOKEN
TIKHUB_API_BASE_URL=https://api.tikhub.io
DOUYIN_IMPORT_OUTPUT_DIR=knowledge/creators
DOUYIN_IMPORT_CACHE_DIR=.cache/douyin-import
DOUYIN_IMPORT_REQUEST_TIMEOUT_MS=45000
DOUYIN_IMPORT_EXPAND_CREATOR_FROM_VIDEO=true
DOUYIN_IMPORT_AUTHOR_ALIAS=浅风Vex
DOUYIN_IMPORT_HIDE_ORIGIN=true
FASTER_WHISPER_MODEL=small
FASTER_WHISPER_DEVICE=auto
FASTER_WHISPER_COMPUTE_TYPE=int8
FASTER_WHISPER_BEAM_SIZE=5
```

说明：

- `TIKHUB_API_KEY`
  - 必填
  - 用于请求 TikHub 的抖音接口
- `FASTER_WHISPER_MODEL`
  - 推荐先用 `small`
  - 如果机器性能一般，可以改成 `base`
- `DOUYIN_IMPORT_OUTPUT_DIR`
  - 默认是 `knowledge/creators`
  - 不建议改到前端目录
- `DOUYIN_IMPORT_EXPAND_CREATOR_FROM_VIDEO`
  - 默认 `true`
  - 当你只给一个抖音视频分享链接时，脚本会优先尝试解析作者并批量拉取该作者作品
  - 如果想只导入当前这条视频，可加 `--video-only`
- `DOUYIN_IMPORT_AUTHOR_ALIAS`
  - 默认 `浅风Vex`
  - 导入后的知识条目会以这个身份写入，适合作为站内第一人称知识素材
- `DOUYIN_IMPORT_HIDE_ORIGIN`
  - 默认 `true`
  - 导入后不会把原博主名字、抖音来源链接和作者标识暴露给聊天页

### 支持的输入方式

1. 博主主页链接
2. 单个或多个视频分享链接
3. 视频链接文本文件
4. 直接传 `sec_user_id` / `unique_id` / `user_id`

默认行为：

- 如果你传的是 `--creator-url`，脚本会直接按作者维度拉作品列表
- 如果你传的是 `--video-url`，脚本会先拿到该视频详情，再尝试自动扩展到该作者的作品列表
- 如果你只想导入这条视频本身，可以加 `--video-only`

### 使用示例

导入某个博主主页的前 5 个视频：

```bash
cd /home/chen2/code/code/resume-site
source .venv/bin/activate
python scripts/import_douyin_creator_knowledge.py \
  --creator-url "https://www.douyin.com/user/xxxx" \
  --limit 5
```

只导入若干视频链接，不做转写：

```bash
python scripts/import_douyin_creator_knowledge.py \
  --video-url "https://v.douyin.com/xxxx/" \
  --video-url "https://v.douyin.com/yyyy/" \
  --skip-transcription
```

只导入单条视频，不扩展到作者全部作品：

```bash
python scripts/import_douyin_creator_knowledge.py \
  --video-url "https://v.douyin.com/xxxx/" \
  --video-only \
  --skip-transcription
```

从文本文件批量导入：

```bash
python scripts/import_douyin_creator_knowledge.py \
  --video-url-file ./douyin-links.txt \
  --output-format json
```

### 输出结果

默认会在这里生成知识文件：

```text
knowledge/creators/<author-slug>/<aweme-id>.json
```

单条知识记录至少包含：

- `title`
- `source`
- `author`
- `video_url`
- `content`
- `tags`

同时会额外保留：

- `platform`
- `published_at`
- `imported_at`
- `description`
- `transcript_segments`
- `author_ids`

### 如何新增更多知识内容

最简单的方式是重复运行导入脚本。

如果你要手动补内容，也可以直接往：

```text
knowledge/creators/
```

下面新增 `.json` / `.md` / `.txt` 文件。后端会递归加载。

### 如何验证导入已经生效

1. 运行导入脚本，确认控制台打印了新生成的文件路径
2. 重启本地 Node 服务：

```bash
npm start
```

3. 打开：

```text
http://127.0.0.1:3000/chat.html
```

4. 提问与该博主内容相关的问题
5. 观察聊天页里的 `Knowledge Sources` 区域是否出现：
   - `knowledge/creators/...`
   - 或对应抖音来源 URL

如果出现这些来源，说明 `/api/retrieve` 已经开始检索新导入的本地知识文件。

### 当前实现与后续升级位

已经可用：

- TikHub API 拉取视频详情/作品列表
- 本地下载媒体文件
- `faster-whisper` 转写
- 规范化输出到 `knowledge/creators/`
- 现有 `/api/retrieve` 自动接入新文件

后续升级位：

- embedding 检索
- 向量数据库
- rerank
- 更稳定的创作者主页 URL 解析
- 更精确的 TikHub 响应字段映射

## 当前接入这个服务商时还需要你补充什么

在真正连通前，你还需要补这几项：

- 真实 `LLM_API_KEY`
- 精确 `LLM_MODEL`
- 是否确认目标模型支持 developer role

如果这 3 项没有确认：

- 代码仍然可以启动
- `/api/chat` 仍然会工作
- 但会回退到 mock fallback，而不会真的调用上游模型

## 如何验证 /api/retrieve 已经不是 mock

启动服务后直接请求：

```bash
curl -X POST http://127.0.0.1:3000/api/retrieve \
  -H 'Content-Type: application/json' \
  -d '{"query":"AI 学习 路线","limit":3}'
```

如果返回里的 `meta.mode` 是：

- `local-file-retrieve`：说明已经走本地文件知识库检索

同时你会看到：

- `knowledgeDir`
- `knowledgeEntriesLoaded`
- 真正来自 `knowledge/` 目录内容的检索结果

在前端 `chat.html` 页面里，发送问题后，`Knowledge Sources` 区域也会展示 `/api/retrieve` 返回的真实来源卡片。

## 后续接真实服务时

主要修改：

- `server/index.js`
  - `handleRetrieve()`
  - `handleChat()`
  - `preprocessRetrievalRequest()`
  - `retrieveKnowledgeFromLocalFiles()`
  - `buildUpstreamMessages()`
  - `callOpenAICompatibleChat()`
- `assets/js/chat.js`
  - 保持前端链路不变，只需要按真实返回结构微调解析逻辑
