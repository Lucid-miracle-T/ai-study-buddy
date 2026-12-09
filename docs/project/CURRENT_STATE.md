# AI Study Buddy V2 当前状态

## 仓库状态

- **记录日期**：2026-12-09
- **当前分支**：`codex/v2-stage2`
- **HEAD**：`d41f31605c8408b5f9e479324fa1081cb75bd2d4`
- **工作区**：阶段 2 改动未提交；此前未提交的 `teaching-turn.js`、`hackathon-delivery/`、项目文档等仍保留，未回滚。
- **仓库形态**：纯静态单页站点，主要入口是根目录 `index.html`，配置为 `site-config.json`，无 `package.json` 构建入口。

## 已实现的 V1 能力

当前代码已经提供或部分提供以下能力：

- AI 课堂对话、流式响应、多个服务商和 BYOK/代理配置：`index.html` 中的 `PROV`、`sysMsg`、`ask`。
- 人格和五种教学模式：`PERSONA`、`MODE` 以及提示词组装逻辑。
- 教材导入、章节解析、书架和书城：`parseFile`、`addFile`、`finishBookImport`、`PACKS`。
- 学习节、课程上下文和章节级进度：`SESS`、`loadSess`、`saveSess`、`loadCourseData`、`saveCourseData`。
- 错题、闪卡、学习统计和网课续看位置：`addWrongs`、`addCards`、`grade`、`ST`、`VDB`/`VPOS`。
- 群聊、自定义导师、头像和课堂偏好。
- 完整本地数据导出与 V2 备份验证器：`full-data-export.js`、`backup-validator.js`。当前正式支持 V2 备份，V1 只识别并提示不支持恢复。
- PWA manifest 和移动端布局。服务 worker 离线能力当前不能仅凭代码目录确认。

## V2 阶段 2（2026-12-09 完成）

- `ai-transport.js`：BYOK/代理统一请求边界，SSE 分片解析、取消、超时（默认 120 秒）、HTTP 错误归一化、代理凭证排除。
- `tutor-protocol.js`：`tutor-protocol-v1` 纯数据契约，包含 `TeachingAction`、`TutorTurnRequest`、`TutorStreamEvent`、`QuestionSpec`、`EvidenceDraft` 及运行时校验；不落库、不接 UI。
- `index.html`：加载两个模块；`requestAI` 改为薄适配器；群聊 `chatOne` 改用同一传输层。UI、提示词、教学模式不变。
- 测试：`tests/test_ai_transport.js`、`tests/test_tutor_protocol.js`；`tests/site-html.js` 帮 jsdom 内联本地模块；`tests/test_proxy.js` 补了统一传输与源码约束检查。
- 全量测试：**55/55 通过，用时 278.6 秒**（jsdom；`NODE_PATH` 指向 `work/test-tools/node_modules`）。
- 未提交、未推送。

## 当前架构事实

- 大部分页面、状态、提示词、渲染和事件逻辑集中在 `index.html`，模块边界仍然较弱；阶段 2 只把 AI 传输和协议契约抽了出来。
- 课程、消息、进度和偏好仍使用 `gx.*` localStorage 键；教材存放在 IndexedDB `gxbook.ch`，网课存放在 `gxvid.vid`。
- `gxv2.*` 命名空间、学习档案、知识点、学习证据、掌握状态、复习项尚未实现。
- 现有学习状态以课程、章节进度、消息、错题、闪卡和统计为主，尚未形成统一的教育阶段—年级—学科—知识点—学习证据模型。
- 当前 AI 自适应仍主要来自静态系统提示词、用户选择的人格/模式/节奏和已选教材上下文；结构化掌握判断、错误诊断记忆和跨会话教学策略仍需建设。
- `tutor-protocol.js` 目前只被测试使用，还没有进入课堂或存储流程。
- 现有 `teaching-turn.js` 是独立的最小教学回合实验，和 `tutor-protocol.js` 不混用。

## 测试与验证

- 全量 jsdom 测试 55/55 通过。
- 新增测试覆盖：BYOK/代理请求形态、代理凭证排除、SSE 分片/CRLF、取消、超时、错误归一化、协议字段校验。
- 未运行浏览器端 `ai-transport.js` 实测；现有 `tests/browser_teaching_turn.cjs` 也未在本轮运行（需要 playwright-core）。
- 没有新增 localStorage 键，没有改备份格式，没有改 UI 行为。

## 当前主要遗留问题

1. 代理后端尚未实现：阶段 2 只定义了客户端契约；匿名令牌、每日额度、限流和付费包还是后续阶段。
2. `tutor-protocol.js` 还没有接入课堂、学习档案或存储；协议目前只是契约和测试。
3. 学习数据缺少统一的知识点、学习证据和掌握状态模型。
4. 传输层没有重试/退避；超时固定 120 秒，未做可配置。
5. 浏览器端对 `ai-transport.js` 的真机验证未做；jsdom 通过不等于真实浏览器通过。
6. 阶段 3–6 的新持久化数据还必须按 ROADMAP 的数据安全闸门补导出白名单、版本兼容和回滚测试。

## 下一步

阶段 3：学习档案与 V2 入口。需要新增 `LearnerProfile` 读写边界、首次使用四步向导、`gxv2.*` 命名空间和导出白名单；在正式交付前先补数据安全闸门。具体知识点清单、免费额度和未成年政策仍待确认。
