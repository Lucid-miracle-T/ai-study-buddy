# AI Study Buddy V2 当前状态

## 仓库状态

- **记录日期**：2026-12-09
- **当前分支**：`codex/v2-stage3`
- **HEAD**：`725dddc`（阶段 2 的文档提交；阶段 3 改动尚未提交）
- **工作区**：阶段 3 改动未提交；`hackathon-delivery/` 仍未跟踪，未混入阶段 3。
- **仓库形态**：纯静态单页站点，主要入口是根目录 `index.html`，配置为 `site-config.json`，无 `package.json` 构建入口。

## 已实现的 V1 能力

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
- `index.html`：加载两个模块；`requestAI` 改为薄适配器；群聊 `chatOne` 改用同一传输层。
- 已提交并推送：`f1bba2e`（代码/测试）、`725dddc`（文档）。

## V2 阶段 3（2026-12-09 完成）

- 新增 `gxv2.profile` 学习档案：`version`、`id`、`stage`、`grade`、`subject`、`goal`、`curriculum`、`createdAt`、`updatedAt`。
- 新增 `LS2` 读写 helper，前缀 `gxv2.`；V1 课堂继续写 `gx.*`，两者分开。
- 新增首次使用四段全屏向导 `#psetup`：教育阶段 → 年级 → 学科 → 学习目标；首个试点只开放高中 / 高一 / 数学，其他选项置灰。
- 设置页新增“学习档案”卡片，可查看摘要并修改；修改保留 `id` 和 `createdAt`。
- 数据安全：`full-data-export.js` 白名单加入 `gxv2.profile`；`backup-validator.js` 接受并校验档案；未知 `gxv2.*` 只给 warning；白名单审计测试扩展到 `LS2`。
- 测试：新增 `tests/test_profile.js`；全量 jsdom **56/56 通过，用时 281.1 秒**；浏览器教学回合测试、浏览器完整导出测试通过；真实 Chromium 1280×900 跑了档案向导保存与设置页卡片。
- 未提交、未推送。

## 当前架构事实

- 大部分页面、状态、提示词、渲染和事件逻辑仍集中在 `index.html`；阶段 2 只抽出了 AI 传输和协议契约，阶段 3 只加了档案与 `gxv2.*`。
- V1 课程、消息、进度和偏好继续用 `gx.*`；教材在 IndexedDB `gxbook.ch`，网课在 `gxvid.vid`。
- `gxv2.*` 目前只有 `gxv2.profile`；知识点、学习证据、掌握状态、复习项尚未实现。
- 学习档案只是后续知识点映射的锚点，目前还没有和 V1 课程/节建立强绑定，也没有进入 `sysMsg()`。
- `tutor-protocol.js` 仍只被测试使用，还没有进入课堂或存储流程。
- 现有 `teaching-turn.js` 是独立的最小教学回合实验，和 `tutor-protocol.js` 不混用。
- 首次档案向导在 jsdom 回归中默认跳过（`__AISTUDY_FORCE_PROFILE__` 打开）；真实浏览器必走。

## 测试与验证

- 全量 jsdom 测试 **56/56 通过**。
- 新增覆盖：首次档案向导、四段选择、保存、刷新后跳过、设置页修改、损坏档案重新走向导。
- 备份覆盖：完整导出包含 `gxv2.profile`；校验器接受合法档案、拒绝版本/字段错误；未知 `gxv2.*` 只警告。
- 真实浏览器：`browser_teaching_turn.cjs`、`browser_full_data_export.cjs` 通过；档案向导在 1280×900 真 Chromium 截图确认。
- 没有改 V1 数据键和现有备份格式；`gxv2.profile` 是新增可选键，`dataSchemaVersion` 仍为 1。
- 未在 360px 窄屏逐项量档案向导；`.lh-*` 已有响应式规则，但还没有专项截图/尺寸数据。

## 当前主要遗留问题

1. 学习档案目前只支持“高中 / 高一 / 数学”这一种组合；其他阶段、年级、学科置灰。
2. 阶段 4 的知识点体系尚未建立；档案还没有被知识点、证据或教学流程使用。
3. 代理后端尚未实现：匿名令牌、每日额度、限流和付费包仍是后续阶段。
4. `tutor-protocol.js` 还没有接入课堂、档案或存储。
5. 传输层没有重试/退避；超时固定 120 秒，未做可配置。
6. 后续 `gxv2.*` 数据（知识点/证据/掌握/复习）还需要决定备份 `dataSchemaVersion` 是否升级，并补导出白名单、回滚和版本兼容测试。

## 下一步

阶段 4：高中数学有限知识体系。建立 `KnowledgeNode`、前置关系、教材章节映射和首批 30–60 个知识点，并补数据安全闸门；同时确定 `gxv2.*` 后续键的备份版本策略。
