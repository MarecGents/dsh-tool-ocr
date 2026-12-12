---
description: "面向 DeepSeek 官方 OCR 接口的模型工具：逐页识别 PDF、Word、PowerPoint 文档与图片中的文字，并沿用内置 web 工具的上限、凭据选择与错误分类。"
kind: "package-reference"
---

# 文档文字识别

`@marecgents/dsh-tool-ocr` · DeepSeek Harness 插件

[English](README.md) | 中文

## 概述

`@marecgents/dsh-tool-ocr` 给模型一个工具 `ocr`，用 [DeepSeek 官方 OCR 接口](https://api-docs.deepseek.com/zh-cn/guides/ocr/)
（`POST https://api.deepseek.com/v1/tools/ocr`）识别本地文档或图片中的文字，并按页返回。当智能体需要读
一份扫描版 PDF、一份幻灯片、或一张拍摄的页面照片，而不是它本来就能直接读取文本的文件时，选择它。
每次调用发送一个 `multipart/form-data` 请求，文件不存入 Files API，也不交给对话模型。

本插件是纯 ECMAScript 模块写成的 Host-only bundle：一个 Cordis 行、无构建步骤、无安装脚本、自身无
依赖。它的打包形态与行为对齐内置的 `@deepseek-ai/dsh-tool-web` 与 `@deepseek-ai/dsh-web-deepseek-api`：
模型可见的工具模块、凭据与传输模块、可实时修改的设置、本地化显示元数据，
以及一个详情文档。

## 目录

- [安装](#install)
- [三种凭据方式](#credential-modes)
- [使用工具](#use-the-tool)
- [配置](#configuration)
- [失败与恢复](#failures-and-recovery)
- [理解实现](#understand-the-implementation)
- [模型体验](#model-experience)
- [开发](#development)
- [已知限制](#known-limitations)

-----

<a id="install"></a>
## 安装

### 从 npm 安装（推荐）

用插件管理器把 bundle 装入当前 profile：

```text
plugin_manager install_bundle  target: "@marecgents/dsh-tool-ocr@alpha"
```

或在 **插件 → 添加插件** 中使用同样的包名。

### 从本地 tarball 安装

```sh
npm pack --ignore-scripts
plugin_manager install_bundle  target: "<.tgz 的绝对路径>"
```

### 为什么不能用目录链接安装

目录安装会链接工作区，而不是复制。被链接的包位于 profile 之外，它的 `@deepseek-ai/*` 导入无法解析到
运行中的 DSH 安装，行会以 `ERR_MODULE_NOT_FOUND` 激活失败。请从注册表或 tarball 安装——两者都会把包
放进 profile 内。

该包从运行中的 DSH 安装解析它的邻居（`@deepseek-ai/dsh-tools`、`@deepseek-ai/dsh-llm`、
`@deepseek-ai/schemastery`），因此不声明运行时依赖。

### 最小配置

bundle 自己插入该行，不需要其它配置：

```yaml
- insert:
    - id: tool-ocr
      name: '@marecgents/dsh-tool-ocr'
```

`ocr` 需要 `tools`、`fs`、`systemPrompt` 三个服务，`dsh-base` 组合都会挂载。`fs` 让沙箱策略决定模型
给出的路径能否被读取。凭据服务（`credentials` 与 `deepseekAccount`）在调用发生时通过 `ctx.get` 读取，
因此某个凭据服务缺席时插件仍能启动，并在调用时如实报告缺凭据。

<a id="credential-modes"></a>
## 三种凭据方式

每次调用只发送一个凭据。`billing` 决定它，显式的端点设置则覆盖该选择。下面三种方式都能实时修改，
切换不需要重启。

| 方式 | 设置 | 请求实际携带 |
|---|---|---|
| 已登录的 DeepSeek 账号 | `billing: account` | 账号凭据，作为 `x-dsh-auth-token` 头，发往官方源 |
| 给定的 DeepSeek API key | `billing: api-key` | `Authorization: Bearer <key>`，发往官方源 |
| 自定义端点 + API key | `baseURL` 与 `apiKeyEnv` | `apiKeyEnv` 命名的密钥，发往 `baseURL` + `/v1/tools/ocr` |

`billing: auto`（默认）跟随会话：最近一次模型请求走已挂载的 `deepseek-account` 路由时优先用账号
凭据，其它路由先试 DeepSeek API key、再试已登录账号。

API key 不会被写进本插件的配置。它存放在 harness 的凭据库里，`apiKeyEnv` 只是插件读取的引用名：

- 官方端点用 `apiKeyEnv: DEEPSEEK_API_KEY`（或在 **模型** 页面给密钥起的那个引用名）。
- 自定义端点可以用任意引用名，例如 `apiKeyEnv: MY_OCR_KEY`，前提是该引用下已有密钥。

一旦设置 `baseURL` 或 `apiKeyEnv`，该能力只使用这个端点与密钥，`billing` 不再生效——与内置
DeepSeek Search / Fetch API 的规则一致。

<a id="use-the-tool"></a>
## 使用工具

| 参数 | 必填 | 含义 |
|---|---|---|
| `file` | 是 | 本地文件路径：PDF、DOC、DOCX、PPT、PPTX、PNG、JPEG、WebP、GIF、BMP 或 TIFF，最大 100 MiB。绝对路径，或相对工作区的路径。 |
| `purpose` | 否 | `text_recognition` 对不含图片的 Word、PowerPoint 直接提取文字、其它文件逐页识别；`rich_layout_recognition` 对所有文件逐页识别。默认取配置里的 `purpose`。 |
| `pages` | 否 | 要返回的 1 起页码，如 `1-5` 或 `1,3,7-9`。省略则返回 `maxPages` 以内的全部页。 |

结果携带页文本、每页的 `finishReason`、文档总页数，以及服务报告的 Token 用量。页文本就是服务产出的
样子：逐页识别保留 `<｜ref｜>标题</>[[52, 40, 948, 96]]` 这类排版标记，坐标按页面宽高归一化到 0–1000。

本会话已经识别过的文档会留在内存里。服务按每页计费，而 `pages` 选择是在拿到响应之后才做的——所以
第二次调用读取同一文档的其它页时不再上传、也不再计费。条目按文件内容区分，文件一旦改动会重新识别；
最多保留 4 份文档或 16 MiB 文本。

<a id="configuration"></a>
## 配置

除 `timeoutMs` 外每个字段都是实时的：插件卡片自己的页面会把值写入当前 profile，下一次 `ocr` 调用即读取新值。
该页用的是 DSH 原生机制——浏览器半以包名为 key 注册到 `plugins.bundle.config` 槽，因此这些控件渲染在插件
卡片上「介绍」与「包含的组件」之间，与 `dsh-context`、插件市场的做法一致。

| 字段 | 默认值 | 含义 |
|---|---|---|
| `purpose` | `text_recognition` | 调用未指定时的默认 `purpose` |
| `maxPages` | `100` | 一次调用返回的页数上限 |
| `maxOutputChars` | `200000` | 一次调用返回的页文本字符上限 |
| `billing` | `auto` | 发送的凭据：`auto`、`account` 或 `api-key` |
| `baseURL` | 未设置 | 自有的 OCR 端点基址；会追加 `/v1/tools/ocr` |
| `apiKeyEnv` | 未设置 | 自有的 OCR 凭据引用；只设置 `baseURL` 时用 `DEEPSEEK_API_KEY` |
| `timeoutMs` | `200000` | 协作式工具调用预算，插件启动时固定；服务从上传开始算 180 秒后终止任务 |

<a id="failures-and-recovery"></a>
## 失败与恢复

| 错误码 | 含义 | 恢复方式 |
|---|---|---|
| `INVALID_ARGS` | `file` 为空、`purpose` 不支持、或 `pages` 格式错误 | 修正参数；文件未被读取 |
| `OCR_FILE_UNREADABLE` | 路径未解析到可读的普通文件 | 检查路径，或管辖它的沙箱策略 |
| `OCR_FILE_TOO_LARGE` | 文件超过 100 MiB 限制 | 换更小的文件或拆分 |
| `OCR_PROVIDER_CREDENTIAL_MISSING` | 没有可发送的凭据 | 登录 DeepSeek、添加 API key，或改 `billing` |
| `OCR_PROVIDER_MISCONFIGURED` | 某路由或 `DEEPSEEK_BASE_URL` 设置无法解析 | 修正该提供方的设置或启动环境 |
| `OCR_PROVIDER_ERROR` | 服务失败，或拒绝了上传/识别任务 | 读消息：密码、格式、页数、大小类失败无法重试，其余是暂时性的 |
| `OCR_ABORTED` | 调用方取消了本次调用 | 无需处理；请求已停止 |

服务对每个账号最多同时进行 15 个识别作业，本工具不会超过它。客户端断开不会取消已经开始识别，
成功识别按每 1,000 页计费。

<a id="understand-the-implementation"></a>
## 理解实现

### 设计取舍

插件保留内置 web 工具的切分：模型可见的 schema、上限与文本，与端点、凭据、报文格式分开。
`src/format.js` 与 `src/target.js` 完全不依赖框架，因此上限、格式化、以及三种凭据方式都能用
`node --test` 在无 Cordis 上下文时覆盖。传输层通过 `ctx.get('credentials')` 与 `ctx.get('deepseekAccount')`
读取凭据，而不是自己打开凭据库，所以 API key、已登录账号、以及未来的凭据类型都不需要改这里。

### 源文件地图

| 文件 | 职责 |
|---|---|
| `src/index.js` | 插件名、注入的服务、`Config` schema 与 `apply` |
| `src/ocr.js` | `ocr` 工具定义、面向框架的参数校验、注册与提示词指引 |
| `src/format.js` | 纯函数：上限、页选择、模型可见文本、呈现数据 |
| `src/target.js` | 纯函数：三种凭据方式的端点与凭据解析 |
| `src/client.js` | multipart 上传、状态码分类、响应解码 |
| `src/trust.js` | 让识别文本保持在智能体指令之外的模型可见标注 |
| `cordis.patch.yml` | 本 bundle 插入的那一行 |
| `locale/*.json` | 各语言的插件管理器标题、描述与详情文档 |

### 调用流程

1. 模型带路径、可选 `purpose` 与可选 `pages` 调用 `ocr`。
2. `parseOcrArgs` 校验文件、purpose 与页选择的上限，并转成 `ToolArgsError`。
3. `ctx.fs.resolve` 与 `ctx.fs.readBytes` 在文件系统接缝内读取文件，沙箱策略决定能否读取；
   读取前先与 100 MiB 限制比对大小。
4. `resolveOcrTarget` 按调用方 Agent 的模型路由排出账号与 API key 两类来源，
   `recognize` 发送第一个成功释放凭据的来源。
5. 响应页按 `maxPages` 与 `maxOutputChars` 收敛，被截断时写入 `truncated`，让模型知道要再要一段页码。

<a id="model-experience"></a>
## 模型体验

模型看到一个工具 `ocr`、三个参数，以及系统提示词中的一小节指引。工具通过 `ctx.tools.register`
注册——这是每个 DSH 版本都暴露的注册入口，因此无论凭据状态如何，模型步都会声明它；当该注册对当前
视图作用域可解析时，指引随之出现。找不到凭据的调用会返回点名了该改哪个设置的结构化错误，而不是把
工具藏起来。

结果以无损 JSON 携带规整后的页数据，另附一段渲染文本：信任提示、每页一个 `--- Page N ---` 段落
（不完整的页会被标出）、被上限截断时的省略说明、以及服务报告的 Token 用量。呈现元数据携带文件名、
文档页数与已展示页数，重放调用时无需再读一次文件即可画出同样的卡片。

<a id="development"></a>
## 开发

不需要构建步骤，也没有依赖；Node 22 或更新即可。

```sh
node --test tests/*.spec.js          # 离线单测（上限、格式化、三种凭据方式）
node scripts/check-package.mjs       # 清单、locale、图标与详情文档校验
node scripts/make-fixture.mjs        # 重新生成两页 PDF fixture
node scripts/account-smoke.mjs       # 预演：只打印端点、字段与凭据是否存在
node scripts/account-smoke.mjs --send  # 真实发送一次；从不打印令牌
```

`scripts/account-smoke.mjs` 从 `$DSH_HOME/.credentials.yaml`（默认 `~/.dsh`）读取已登录账号令牌，
复现插件实际发送的 multipart 请求，并打印结果 id、页数与每页的简短预览。不带 `--send` 时什么也不发。

<a id="known-limitations"></a>
## 已知限制

- 一次调用识别一个文件。一批文件就是一批请求，也意味着各自占用账号 15 个并发识别名额中的一个。
- 文件在上传前会被整体缓冲，因此一次调用会把这些字节放在内存里；100 MiB 是服务的上限，不是本插件的
  内存保证。
- 文本按服务产出的样子返回：不清洗、不重排、不合并断词。
- 文档会被上传到凭据所属的 DeepSeek 端点，并按每 1,000 页计费；断开连接不会取消已经开始识别。
- `pages` 在识别完成后才起作用；整个文件总会被识别并计费。
- 插件是 Host-only：不注册 Client 扩展，聊天里显示通用的读取卡片，而不是渲染出来的页面查看器。
- `timeoutMs` 在插件启动时读取，修改后需下次加载 profile 生效；其它字段在下一次调用即生效。
