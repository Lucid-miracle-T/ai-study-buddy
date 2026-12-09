# AI Study Buddy V2 当前状态

## 仓库状态

- **记录日期**：2026-12-09
- **当前分支**：`codex/v2-stage5`
- **阶段 5 提交**：`4b16e82`（代码/测试）；文档提交见 `git log`
- **工作区**：`hackathon-delivery/` 仍未跟踪，未混入阶段 5。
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
- 阶段 4 修订（2026-12-09）：档案增加 `course` 字段，开放大学 / 大一 / 数学，课程选“高等数学·定积分”或“线性代数·线性方程组”，向导增加“先学哪门”一段。
- 阶段 3 当时未提交；后来在 `codex/v2-stage3` 以 `b0ceea8`、`4c2b79e` 提交并推送。

## V2 阶段 4（2026-12-09 完成）

- 内容：`content/大学数学/`，2 个 Course、22 个 KnowledgeNode（定积分 12 + 线性方程组 10）、10 道自编样例题（5 + 5）。
- 结构：`Subject → Course → KnowledgeNode`；节点有稳定 ID、类型、可验证学习目标、内部前置 `prerequisite_ids`、外部前置 `external_prerequisites`、教材映射、来源、难度和标签。
- `knowledge-model.js`：纯 UMD 模型，校验 Subject/Course/Node/Item，检查 ID 唯一、前置存在、无自环/无环、题目引用和课程匹配，生成每门课的拓扑序。
- `scripts/verify-content.mjs`：检查 2 门课、22 个节点、10 道题；每门课 10–12 个节点；字段、拓扑序、题目覆盖和未支持主题。
- 档案：`gxv2.profile` 增加 `course`；`backup-validator.js` 要求该字段；设置页与向导显示课程。
- 测试：新增 `tests/test_knowledge_model.js`、`tests/test_content_verify.js`；全量 jsdom **58/58 通过，用时 285.8 秒**；浏览器教学回合、完整导出通过；真实 Chromium 1280×900 的档案向导与设置页卡片通过。
- 内容版权：节点结构/自编例题 MIT；教材正文不入库；gaoshuV3/LibreMath 的正式导入仍待抽样审计。
- 已在 `codex/v2-stage4` 以 `340dcd5`（代码/测试）、`c13915d`（文档）提交并推送。

## V2 阶段 5（2026-12-09 完成）

- 新增 `teaching-engine.js`：`teaching-engine-v1` 纯 UMD 引擎，包含回合状态机、苏格拉底动作选择、程序判分、证据记录、掌握计算和协议解析。
- 新增 11 道外部前置诊断题 `content/大学数学/diagnostics.json`（极限/函数/导数/原函数/换元/分部/定积分/微元法；矩阵/行列式/矩阵的秩），全部确定性判分。
- 课堂新增“知识点教学”面板：按 `gxv2.profile.course` 载入 2 门课 / 22 个节点；外部前置诊断 → 模型诊断 → 一步讲解 → 冻结 QuestionSpec → 程序判分 → repair（≤1）/ clarify（≤1）→ completed / stopped；scaffold ≤3。
- 证据：`gxv2.evidence`，version 1，最多 500 条；每条保存冻结题目、学生原话和 EvidenceDraft；完整导出白名单、备份校验器和白名单审计已同步。
- 判分：题库优先；无题库时模型出题并标注 `model-generated`，程序校验/冻结；mcq / numeric / symbolic（nerdamer 2.1.0 懒加载 CDN + SRI）；判不了 `ungraded`，不计掌握。
- 掌握：按证据实时计算，不单独持久化；procedure 最近 6 条可计分证据均分 ≥0.6；concept 阶段 5 只显示“待定性评定”。
- 旧“教学实验”`teaching-turn.js` 与 V1 `ask()` 未改。
- 提交：`4b16e82`（代码/测试）；阶段 5 文档随后提交。

## 当前架构事实

- 大部分页面、状态、提示词、渲染和事件逻辑仍集中在 `index.html`；阶段 2 抽出了 AI 传输和协议契约，阶段 3 加了档案与 `gxv2.*`，阶段 5 加了 `teaching-engine.js` 与知识点教学面板。
- V1 课程、消息、进度和偏好继续用 `gx.*`；教材在 IndexedDB `gxbook.ch`，网课在 `gxvid.vid`。
- `gxv2.*` 目前有 `gxv2.profile` 和 `gxv2.evidence`；掌握按证据实时计算，复习项尚未实现。
- 知识体系是静态文件 `content/大学数学/` + `knowledge-model.js`，由 `index.html` 在 HTTP 下按需加载；普通课堂仍用 V1 教材/节。
- 学习档案已有 `course`，但没有课程切换 UI；知识点教学面板读取档案课程，普通课堂仍不使用知识模型。
- `tutor-protocol.js` 已进入 `teaching-engine.js` 和知识点教学面板，也仍被旧教学实验的测试覆盖。
- `teaching-turn.js` 仍是独立的最小教学回合实验，和新的 `teaching-engine.js` 不混用。
- 首次档案向导在 jsdom 回归中默认跳过（`__AISTUDY_FORCE_PROFILE__` 打开）；真实浏览器必走。

## 测试与验证

- 全量 jsdom 测试 **60/60 通过，用时 289.3 秒**。
- 新增覆盖：学习档案五段向导、课程选择、保存、刷新后跳过、设置页修改、损坏档案重新走向导。
- 知识模型：22 个节点、2 门课、10 道题、11 道诊断题；ID 唯一、前置存在、无环、拓扑序、外部前置、题目引用、诊断覆盖和课程匹配。
- 教学引擎：数值/分数判分、符号判分注入、协议解析、动作选择、状态机、修复/澄清/脚手架上限、证据规范化和掌握阈值。
- 知识点教学 UI：内容加载、前置诊断、证据落库、停止后释放回合。
- 内容校验：`node scripts/verify-content.mjs` 退出码 0；`tests/test_content_verify.js` 守输出。
- 备份覆盖：完整导出包含 `gxv2.profile` 和 `gxv2.evidence`；校验器接受合法证据、拒绝版本/字段/节点不一致/超 500 条；未知 `gxv2.*` 只警告。
- 真实浏览器：`browser_teaching_engine.cjs` 在 1280×900 通过；旧 `browser_teaching_turn.cjs`、`browser_full_data_export.cjs` 通过。
- 没有改 V1 数据键和现有备份格式；`gxv2.profile`、`gxv2.evidence` 都是新增可选键，`dataSchemaVersion` 仍为 1。
- 未在 360px 窄屏逐项量档案向导和新知识点教学面板；`.lh-*` 已有响应式规则，但还没有专项截图/尺寸数据。

## 当前主要遗留问题

1. 模型为无题库节点生成的答案键可能出错；已标注 `model-generated` 并优先题库，但仍需阶段 6 用更多题库和抽检降低风险。
2. 内容只有 22 个节点、10 道样例题、11 道诊断题；题库导入（gaoshuV3/LibreMath）还没做。
3. 代理后端尚未实现：匿名令牌、每日额度、限流和付费包仍是后续阶段。
4. 传输层没有重试/退避；超时固定 120 秒，未做可配置。
5. 回合进行中刷新会丢失当前回合；已落库证据不丢，完整历史/恢复留给阶段 7。
6. `concept` 节点的定性评定与复习中心尚未实现（阶段 6）；旧“教学实验”入口仍与新面板并存。
7. 后续 `gxv2.*` 数据（掌握/复习）还需要决定备份 `dataSchemaVersion` 是否升级，并补导出白名单、回滚和版本兼容测试。
8. 新知识点教学面板和 360px 窄屏尚未逐项量；`.lh-*` 已有响应式规则，但没有专项截图/尺寸数据。
9. 难度目前只进入模型提示词和题目选择；程序判分与掌握阈值固定（D-010 的 6 次 / 0.6），不按难度分叉。
10. nerdamer 懒加载路径尚未在真实浏览器中用符号题触发（当前 10 道题库没有符号题）；加载或化简失败会安全降级为 `ungraded`。

## 下一步

阶段 6：掌握状态与复习中心。把 `gxv2.evidence` 连接到章节进度、错题、闪卡和复习计划；实现 `KnowledgeState` / `ReviewItem` 的渐进式映射，先合并错题和闪卡入口，不改变旧数据含义。
