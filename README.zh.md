---
description: "面向 DeepSeek OCR API 的模型工具：逐页识别 PDF、Word、PowerPoint 与图片中的文字，并沿用内置 web 工具的上限、凭据选择与错误分类。"
kind: "package-reference"
---

# dsh-tool-ocr

[English](README.md) | 中文

## 概述

`dsh-tool-ocr` 给模型一个工具 `ocr`，用 [DeepSeek OCR API](https://api-docs.deepseek.com/zh-cn/guides/ocr/)
识别本地文档或图片中的文字，并按页返回。当智能体需要读一份扫描版 PDF、一份幻灯片、或一张拍摄的
页面照片，而不是它本来就能直接读取文本的文件时，选择它。每次调用发送一个 `multipart/form-data`
请求，文件不存入 Files API，也不交给对话模型。

本插件是 Host-only bundle：一个 Cordis 行、无构建步骤、无安装脚本、自身无依赖。源码是普通
ECMAScript 模块，打包形态对齐 `@deepseek-ai/dsh-tool-web` 与 `@deepseek-ai/dsh-web-deepseek-api`：
模型可见的工具模块、传输模块、就绪门控模块、本地化显示元数据，以及一个详情文档。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [模型体验](#model-experience)
- [已知限制](#known-limitations)

-----

<a id="use-this-package"></a>
## 使用本包

### 何时选择

当智能体必须从它自己无法解码的文件里读出文字时选择本插件：扫描版 PDF、拍摄的页面、排版有意义的
DOCX 或 PPTX、以及图片。它不是文件系统工具的替代品：纯文本文件直接读取更便宜。

`purpose` 的两个取值与 API 一致：

- `text_recognition`（默认）对不含图片的 Word、PowerPoint 直接提取文字，其它文件逐页识别。
- `rich_layout_recognition` 对所有文件都逐页识别，并保留排版标记与坐标。

### 最小配置

bundle 自己插入该行，不需要其它配置：

```yaml
- insert:
    - id: tool-ocr
      name: dsh-tool-ocr
```

`ocr` 需要 `tools`、`fs`、`deepseekAuth`、`systemPrompt`、`agents` 五个服务，`dsh-base` 组合都会挂载。
`deepseekAuth` 提供凭据；`fs` 让沙箱策略决定模型给出的路径能否被读取。

### 配置

| 字段 | 默认值 | 含义 |
|---|---|---|
| `maxPages` | `100` | 一次 `ocr` 调用返回的页数上限 |
| `maxOutputChars` | `200000` | 一次 `ocr` 调用返回的页文本字符上限 |
| `timeoutMs` | `200000` | 协作式工具调用预算；服务从上传开始算 180 秒后终止任务 |
| `billing` | `auto` | 发送的凭据：`auto`、`account` 或 `api-key` |
| `baseURL` | 未设置 | 自有的 OCR 端点基址；会追加 `/v1/tools/ocr` |
| `apiKeyEnv` | 未设置 | 自有的 OCR 凭据引用；只设置 `baseURL` 时用 `DEEPSEEK_API_KEY` |

`billing: auto` 跟随会话：最近一次模型请求走已挂载的 `deepseek-account` 路由时优先用账号凭据，
其它路由先试 DeepSeek API key、再试已登录账号。一旦设置 `baseURL` 或 `apiKeyEnv`，该能力只使用
这个端点与密钥，`billing` 不再生效。

### 失败与恢复

| 错误码 | 含义 | 恢复方式 |
|---|---|---|
| `INVALID_ARGS` | `file` 为空、`purpose` 不支持、或 `pages` 格式错误 | 修正参数；文件未被读取 |
| `OCR_FILE_UNREADABLE` | 路径未解析到可读的普通文件 | 检查路径，或管辖它的沙箱策略 |
| `OCR_FILE_TOO_LARGE` | 文件超过 100 MiB 限制 | 换更小的文件或拆分 |
| `OCR_PROVIDER_CREDENTIAL_MISSING` | 没有可发送的凭据 | 登录 DeepSeek、添加 API key，或改 `billing` |
| `OCR_PROVIDER_MISCONFIGURED` | 某路由或 `DEEPSEEK_BASE_URL` 设置无法解析 | 修正该提供方的设置或启动环境 |
| `OCR_PROVIDER_ERROR` | 服务失败，或拒绝了上传/识别任务 | 读消息：密码、格式、页数、大小类失败无法重试，其余是暂时性的 |
| `OCR_ABORTED` | 调用方取消了本次调用 | 无需处理；请求已停止 |

## 理解实现

### 设计取舍

插件保留内置 web 工具的切分：模型可见的 schema、上限与文本，与端点、凭据、报文格式分开。
`src/format.js` 完全不依赖框架，因此它的上限与格式化可以用 `node --test` 在无 Cordis 上下文时验证。
传输层通过 `ctx.deepseekAuth` 解析凭据而不是自己去读密钥，所以 API key、已登录账号、以及未来的
凭据类型都不需要改这里。

### 源文件地图

| 文件 | 职责 |
|---|---|
| `src/index.js` | 插件名、注入的服务、`Config` schema 与 `apply` |
| `src/ocr.js` | `ocr` 工具定义、面向框架的参数校验、注册与提示词指引 |
| `src/format.js` | 纯函数：上限、页选择、模型可见文本、呈现数据 |
| `src/client.js` | 端点与凭据解析、multipart 上传、状态码分类、响应解码 |
| `src/readiness.js` | 端点能为该会话路由鉴权时，逐 Agent 控制可见性 |
| `src/trust.js` | 让识别文本保持在智能体指令之外的模型可见标注 |
| `cordis.patch.yml` | 本 bundle 插入的那一行 |
| `locale/*.json` | 各语言的插件管理器标题、描述与详情文档 |

### 调用流程

1. 模型带路径、可选 `purpose` 与可选 `pages` 调用 `ocr`。
2. `parseOcrArgs` 校验文件、purpose 与页选择的上限，并转成 `ToolArgsError`。
3. `ctx.fs.resolve` 与 `ctx.fs.readBytes` 在文件系统接缝内读取文件，沙箱策略决定能否读取；
   读取前先与 100 MiB 限制比对大小。
4. `resolveOcrTarget` 向 `ctx.deepseekAuth` 询问调用方 Agent 模型路由对应的凭据候选，
   `recognize` 发送第一个解析成功的凭据。
5. 响应页按 `maxPages` 与 `maxOutputChars` 收敛，被截断时写入 `truncated`，让模型知道要再要一段页码。

## 模型体验

模型看到一个工具 `ocr`、三个参数，以及系统提示词中的一小节指引。该指引只在工具对当前视图作用域
注册时出现，其 `retirement` 行在工具消失时一并撤下。

结果以无损 JSON 携带规整后的页数据，另附一段渲染文本：信任提示、每页一个 `--- Page N ---` 段落
（不完整的页会被标出）、被上限截断时的省略说明、以及服务报告的 Token 用量。呈现元数据携带文件名、
文档页数与已展示页数，重放调用时无需再读一次文件即可画出同样的卡片。

## 已知限制

- 一次调用识别一个文件。一批文件就是一批请求，也意味着各自占用账号 15 个并发识别名额中的一个。
- 文本按服务产出的样子返回：不清洗、不重排、不合并断词。
- 文档会被上传到凭据所属的 DeepSeek 端点，并按每 1,000 页计费；客户端断开不会取消已经开始识别。
- `pages` 在识别完成后才起作用；整个文件总会被识别并计费。
- 插件是 Host-only：不注册 Client 扩展，聊天里显示通用的读取卡片，而不是渲染出来的页面查看器。
- 上限是部署设置而非模型参数。需要超过 `maxPages` 或 `maxOutputChars` 的模型必须再要一段页码，
  只有部署方能提高天花板。
