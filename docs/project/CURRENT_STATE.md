# AI Study Buddy V2 当前状态

## 2026-12-19：StudyThread · 学脉首轮整改（独立候选分支）

- 远端开发基线：`codex/v2-stage9.2`，`e28f190a404c1176a1cea628ebf08c0831000170`；整改分支 `refactor/studythread-ts-foundation`，类型代码提交 `033aa294f04af7809c61272355ce30daabec0a4f`。
- 本轮执行在 GitHub 接口及按 blob SHA 校验的隔离文件快照中完成，因 Git 直连证书问题未使用本机 worktree；不代表 Windows 本机的未推送内容已同步。
- 修改：教学协议 JSDoc 严格检查、纯类型合同及正负类型/运行时测试；开发专用 TypeScript 5.9.3 锁文件；README、AGENTS、CLAUDE、CONTRIBUTING 与本状态记录。没有根 package.json 或新运行时依赖，没有构建产物。
- 不改变静态站入口、部署地址、PWA、存储键、schema 3 导出、恢复运行时和教材内容。没有访问真实学习数据；恢复测试使用合成数据和隔离浏览器。
- 新旧协议回归：原有四套核心脚本均退出 0；整改版同四套退出 0（协议 12 个测试项，新增 4 项）。严格 typecheck 退出 0，七组枚举双向类型一致性断言通过。
- 独立审查：1474 组新旧协议差分全部一致；无 P0/P1；补齐枚举漂移检测与 README 恢复说明。旧协议容许稀疏数组属于历史行为，暂未收紧。
- 测试环境：Node 24.24.0、npm 11.21.3、jsdom 26.1.0、fake-indexeddb 6.2.2。浏览器初次使用 Playwright 1.51.1 / Chromium 134，多个脚本遇到 CSP 禁止 eval（基线同样存在）；换用 Playwright 1.56.1 / Chromium 141.0.7390.37 后整改版 9/9 个脚本通过，未修改 CSP。完整恢复 7 场景通过；完整数据导出 9 场景通过。
- 全量 Node 测试（`node tests/run_all.js`）：基线及整改版均 68/69，退出码均 1，各耗时 342.7 秒；相同的唯一失败是 `test_local_course.js`，报 `[存储] 网课库 TypeError: Cannot read properties of undefined (reading 'forEach')`。两版单独复跑该脚本均退出 0。因存在非稳定测试，本轮不能声称全量一次性全绿；未发现新增失败。
- 未合并 main、未部署、未更改正式仓库名称。仍需确认本机未推送的教学开发版本、备份真实数据，以及继续个人真实教学验证。即使回归通过也不自动上线。

以下保留 2026-12-14 及更早历史记录，不代表本轮新执行的结果。

## 仓库状态

- **记录日期**：2026-12-14
- **当前分支**：`codex/v2-stage9.2`（从 `codex/v2-stage9-images` 的 `e24c12e` 拉出）
- **阶段 9.2 状态**：完整恢复 v1、用户上传图归档、9.2a 文档已实现（2026-12-14）；代码/测试提交 `41dcd9a`；`main` 未动。
- **工作区**：阶段 9.2 代码/测试已提交；文档已更新；`hackathon-delivery/` 仍未跟踪。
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
- 提交：`4b16e82`（代码/测试）、`699818f`（文档）。

## V2 阶段 6（2026-12-09 完成）

- 新增 `review-scheduler.js`：封装 vendored `ts-fsrs 5.4.2`（MIT），评级映射、FSRS 排期、卡片序列化、同节去重、到期列表。
- 新增 `review-model.js`：从 `gxv2.evidence` 实时计算 `KnowledgeState`（unseen / learning / practicing / mastered / decaying / qualitative）、最近证据、下一步建议、只读教材映射提示。
- 新增 `gxv2.review`：version 1，最多 200 条；每条绑定 `nodeId` / `courseId`，保存 FSRS card 与最近证据/会话。
- 闪卡页新增“知识点复习”区：合并 V1 错题/闪卡到期入口；显示到期知识点、最近证据、下一步建议；V1 `gx.cards` 与 Leitner 不变。
- 复习模式：跳过外部前置诊断，题库优先直接出检查题；无题库时模型只生成 `check` 题；证据 `source: "review"`，答完更新 FSRS。
- 概念节点只显示“待定性”，不自动判掌握。
- 数据安全：`gxv2.review` 进入导出白名单和备份校验；`dataSchemaVersion` 仍为 1，不新增 counts。
- 第三方：`vendor/ts-fsrs-5.4.2.umd.js` + LICENSE + `THIRD_PARTY_NOTICES.md`。

## V2 阶段 7（2026-12-09 完成）

- 上课页顶部新增 `#homebar` 紧凑状态条：上次课程/节、当前知识点/状态、复习到期、继续上课。
- 新增可展开 `#homepanel`：继续上次学习、当前知识点、复习安排、最近证据、历史学习记录（当前课程最近 5 节）。
- 首页只读 `gx.course` / `gx.sess.*` / `gx.cur.*` / `gx.msgs.*` / `gxv2.evidence` / `gxv2.review`，不新增持久化键。
- 当前知识点取最近一条非 `EXT:` 证据；没有证据时用复习到期/拓扑序第一个节点。
- 动作：继续上课（未开课打开原向导）、继续知识点（知识点面板）、去复习（闪卡页复习中心）、开新的一节（原 `newSess`）、历史切节（`switchSess`）。
- 移动端保持原 4 个底部 tab；首页在“上课”tab 内。360px 状态条浏览器测试无横向溢出。
- 附带修正：档案向导旧选项按钮在 `PROFILE_DRAFT` 清空后仍可点击导致空引用；已加 guard，暴力点击测试通过。

## V2 阶段 8（2026-12-09 完成）

- 备份 `dataSchemaVersion` 升为 2，`formatVersion` 仍为 2；校验器接受 1 和 2，3+ 拒绝。版本 1 旧备份继续可读、可校验。
- 版本 2 `counts` 新增 `profile` / `learningEvidence` / `reviewItems`；完整导出预览显示 V2 数量。
- 失败关闭：`gxv2.evidence` >500、`gxv2.review` >200 或形状不符时按 damaged 处理，coverage 变 partial，不宣称完整。
- 导出页明确“完整恢复运行时尚未实现”；`DATA_SAFETY.md` 记录恢复/origin 迁移边界。
- 跨标签页：浏览器测试写入 `gxv2.review` 后 revision 变化、预览过期、不生成下载。
- 部署：新增 `browser_deploy_v2.cjs`，在 `/sub/` 下验证 content/vendor/review 资源和首页/复习中心。
- 文档：`docs/architecture/DATA_SAFETY.md`、D-018。

## 阶段 8 后问题修复（2026-12-12，已提交 `bca596d`）

- 抽象概念配图（D-019，后由 D-020 收敛）：`md()` 支持 ` ```svg ` 围栏；前端用 DOMPurify 3.1.6 的 svg profile 清洗（禁止 `script` / `foreignObject` / `style` / `a` / `image` / `use` 与 `href` / `xlink:href`；超过 256KB 或清洗后不是 `<svg>` 时降级为原始代码块），渲染为 `.svgfig` 容器。D-020 起提示词默认不画图；只有学习者明确要求时允许极简结构示意（框、箭头、坐标轴、区间标记），函数曲线和精确几何一律不画；所有 AI 图在聊天输出强制显示图注，教材正文 SVG 不加。教材图库排入阶段 9，第一优先 Markdown 图片引用。
- 断网恢复：BYOK 与代理统一保留失败时已发出的提问（废止 BYOK 原先的 `MS.pop()`）；错误气泡保留已流出的部分回答，并给出「重试这条」。重试复用原上下文、不重复插入用户消息；`online` 事件只提示并点亮重试按钮，不自动重发，避免重复扣额度。
- 手机偏好：修复 `#mfPre` 只调用 `openPref()` 不 toggle 的根因；面板新增 ✕、点面板外部关闭、Esc、保存/清空后自动关闭。手机端面板 `max-height: calc(100dvh - 220px)` 内部滚动；对话正文 14px（设置里的 `fs2` / `fs3` 仍可放大）；`#homebar` 压成单行横向滚动。
- 数据边界：不新增持久化键、不改 V1 `gx.*` 数据、不升级备份 schema。

## 阶段 9.1 教材图库 v1（9.1a 底座 + 9.1b AI 引用，2026-12-12）

- 新增 `book-images.js`：Markdown 图片引用解析（跳过代码围栏/转义/远程/data）、`file + source` 确定性 ID、记录校验、2MB/10MB/20MB 大小限制、图索引行格式。
- `index.html`：`gxbook` 升到 version 2，新增 `img` 仓库与 `byFile` 索引；`addBook` 在一个事务里写章节和图片；导入 `#file` 同时接受图片；`md(src,{imgFile})` 输出 `.bookimg` 占位，`hydrateBookImages()` 异步补图；MutationObserver 覆盖聊天、群聊、教学日志、教材阅读区。
- 教材正文保持原始 `![alt](path)`，图片作为旁路数据关联；缺图显示「图片未导入」，远程图片不自动抓取。
- `ctxText()` 为当前勾选章节追加 `【教材图索引】`（最多 20 条）；系统提示词要求模型只能按 `〔图:<ID>〕` 引用；`md()` 把已知 ID 渲染成教材图卡片，未知 ID 显示「图未找到」；D-020 默认不画图规则不变。
- 备份：`dataSchemaVersion` 升为 3，`counts` 增加 `bookImages`；`full-data-export.js` 读取 `gxbook.img`，`backup-validator.js` 接受 1/2/3、拒绝 4+，校验 data URL、MIME、章节引用和大小。
- 数据边界：不新增 `localStorage` 键，不改 V1 `gx.*`；图片只在 `gxbook.img`。
- 测试：全量 jsdom **66/66 通过（306.8 秒）**；浏览器 8 套通过：`browser_home`、`browser_deploy_v2`、`browser_review_center`、`browser_teaching_engine`、`browser_teaching_turn`、`browser_full_data_export`、`browser_manual_import`、`browser_book_images`。`browser_manual_import` 的既有 volatile `gx.sync.rev` 快照问题已修。

## 阶段 9.2 完整恢复 v1 与用户上传图归档（2026-12-14）

- 新增 `restore-runtime.js`：UMD 纯逻辑（浏览器 `RestoreRuntime` / Node require），包含 `summarize()`、`buildPlan()`、`exportedKeys()`、租约 `readLease/writeLease/clearLease/leaseActive`、`applyLocalStorage()`（按备份顺序写入、失败回滚）、`normalizeData()`、`verifyRestored()`（counts + 规范化哈希）。
- `index.html`：
  - 加载 `backup-validator.js`、`restore-runtime.js`；导出页新增「恢复完整备份」入口与面板（校验摘要、写前备份下载、确认勾选、恢复按钮）。
  - 恢复流程：选文件 → `validateBackup()` → BroadcastChannel 探测其他标签页 → 强制下载当前数据备份（当前无数据时跳过）→ 写 `gx.sync.restore` 租约和 `gxrestore.log` → 写新/删旧 → `GXFullExport.collect()` 重收集 → `RestoreRuntime.verifyRestored()` → 清租约/日志并重载。
  - 启动闸门：`siteReady` 顶部检测租约并渲染恢复闸门；`openLaunch` / `ask` / `goView` 复查；`LS.s` / `LS2.s` 在阻断状态静默返回 0；`GX_SYNC` 在写路径检查租约并阻断其他标签页写入（恢复自身用 rawSet/rawRemove 和 `writeAsync(work, true)` 绕过）。
  - IndexedDB：新增 `IDB.imgPut()`、`IDB.replaceAll({chapters,images})`、`VDB.replaceAll(rows)`（单事务 put 全部 → 删多余，失败自动回滚）；新增恢复日志库 `gxrestore`（store `log`）。
  - 图库上传：待发送缩略图工具条与已发送消息 `.qimg` 增加「存入图库」；图注必填（默认文件名，≤200 字）；`source:'upload:<hash>'`；同一教材按 `imageId(file,source)` 去重；上限 2MB/10MB/20MB；写入后刷新 `BOOK_IMG_CACHE`。
  - 恢复只接受 `formatVersion:2` + `dataSchemaVersion` 1/2/3 且 `recoveryScope:'all'` 的备份；整包替换、不合并；保留 `gx.key`/`gx.proxy`/`gx.sync.*`/未知键；schema 1/2 备份未包含的 `bookImages` 保持现状。
- `full-data-export.js`：暴露 `window.GXFullExport = {collect, prepareFile, canonicalJson, sha256Canonical, countData, storageKeyAllowed, exactKeys, prefixes}`；导出内容与 `dataSchemaVersion` 3 不变。
- `book-images.js`：新增 `UPLOAD_PREFIX`、`uploadSource()`、`isUploadSource()`、`uploadHash()`（SHA-256，回退 FNV-1a 16 位）、`makeUploadRecord()`、`uploadLimitError()`；记录字段不变，不升 schema。
- 文档：`docs/project/DECISIONS.md`（D-022、D-023）、`docs/architecture/DATA_SAFETY.md`、`docs/project/ROADMAP.md`、新增 `docs/project/PILOT_LOG.md`、`docs/project/TEXTBOOK_IMPORT.md`。
- 测试：
  - 新增 `tests/test_restore_runtime.js`（13 项）、`tests/test_book_image_upload.js`（15 项）、`tests/test_upload_archive.js`（16 项 jsdom 集成）、`tests/browser_restore.cjs`（7 个 Chromium 场景：完整往返、拒绝坏备份、跨标签页阻断、中断闸门与恢复模式、空库跳过写前备份、写前备份后数据变化需重新下载、备份无 gx.cfg 时保留本机配置）。
  - `tests/test_backup_whitelist_audit.js` 更新：`gxrestore.log` 纳入 IndexedDB 清单并断言不进导出。
  - 全量 jsdom **69/69 通过（327.7 秒）**；浏览器 9 套通过（原 8 套 + `browser_restore`）；`scripts/verify-content.mjs`、`git diff --check` 通过。
  - 修复的集成 bug：空库时 `GXFullExport.collect()` 仍返回空数组字段，`Object.keys(snapshot.data).length` 判断失效；`downloadPreRestoreBackup()` 改为检查四个数据数组是否全为空。
  - 只读审查后修复：① 恢复保留本机 `gx.cfg` 的 `key`/`base` 等未导出字段（导出只含 prov/model），合并回新配置；② 上传图限额改用 `IDB.imgTotalBytes()` 统计全库总量，跨教材 20MB 上限生效；③ 校验器与导出器重收集规则对齐：V2 `gx.cfg` 只允许字符串 `prov`/`model`，章节 `id`/`file` 和网课 `id` 不能为空；④ 恢复闸门确认前也探测其他标签页；⑤ 写前备份下载后记录数据哈希，确认恢复前复算，数据变化则要求重新下载写前备份。

## 当前架构事实

- 大部分页面、状态、提示词、渲染和事件逻辑仍集中在 `index.html`；阶段 2 抽出了 AI 传输和协议契约，阶段 3 加了档案与 `gxv2.*`，阶段 5 加了 `teaching-engine.js` 与知识点教学面板。
- V1 课程、消息、进度和偏好继续用 `gx.*`；教材在 IndexedDB `gxbook.ch`，教材图片与用户上传图在 `gxbook.img`，网课在 `gxvid.vid`；恢复日志在 `gxrestore.log`（不进备份），恢复租约是 `gx.sync.restore`（属 `gx.sync.*`，不进备份）。
- `gxv2.*` 目前有 `gxv2.profile`、`gxv2.evidence`、`gxv2.review`；掌握按证据实时计算，复习项用 `ts-fsrs 5.4.2` 排期。
- 知识体系是静态文件 `content/大学数学/` + `knowledge-model.js`，由 `index.html` 在 HTTP 下按需加载；普通课堂仍用 V1 教材/节。
- 学习档案已有 `course`，但没有课程切换 UI；知识点教学面板和复习中心读取档案课程，普通课堂仍不使用知识模型。
- `tutor-protocol.js` 已进入 `teaching-engine.js` 和知识点教学面板，也仍被旧教学实验的测试覆盖。
- `review-scheduler.js`、`review-model.js` 与 vendored `ts-fsrs` 已进入闪卡页“知识点复习”区；V1 闪卡/错题仍走 `gx.cards` + Leitner。
- 学习首页在 `v-lesson` 顶部：`#homebar` 状态条 + `#homepanel` 可展开面板；不新增视图/导航，不新增持久化键。
- 备份格式：`formatVersion` 2、`dataSchemaVersion` 3；版本 3 counts 含学习档案/学习证据/复习项/教材图片；校验器兼容版本 1/2/3，拒绝 4+。完整恢复 v1 只接受 `formatVersion:2`、schema 1/2/3 且 `recoveryScope:'all'` 的备份，整包替换、不合并。
- `book-images.js` 负责教材图片的纯逻辑（含上传图 `upload:<hash>` helper）；渲染和 IndexedDB 仍在 `index.html`，教材正文不写自定义 token。
- `restore-runtime.js` 负责恢复计划、租约、localStorage 应用/回滚、规范化哈希与 counts 校验；IndexedDB 整包替换（`IDB.replaceAll` / `VDB.replaceAll`）、恢复闸门与 UI 仍在 `index.html`。
- `full-data-export.js` 通过 `window.GXFullExport` 暴露 `collect`/`prepareFile`/`sha256Canonical`/`storageKeyAllowed` 等；导出内容与格式不变。
- `teaching-turn.js` 仍是独立的最小教学回合实验，和新的 `teaching-engine.js` 不混用。
- 首次档案向导在 jsdom 回归中默认跳过（`__AISTUDY_FORCE_PROFILE__` 打开）；真实浏览器必走。

## 测试与验证

- 全量 jsdom 测试 **69/69 通过，用时 327.7 秒**（2026-12-14，阶段 9.2 后最终运行）。
- 本轮新增覆盖：偏好卡片保存后自动收起、✕ / 点外部 / Esc 关闭、手机 `#mfPre` toggle；断网失败后提问保留、错误气泡「重试这条」、重试只发一次且不重复插入用户消息；SVG 提示词与 DOMPurify 清洗配置的源码断言；D-020 后新增「默认不画图 / 禁止函数曲线」源码断言，以及 `md(...,{figNote:true})` 才带 AI 图注、用户消息和教材渲染不带的边界断言。`test_syminsert` 的源码定位改为匹配 `function md(src`，兼容新签名。
- SVG 清洗实测（DOMPurify 3.1.6 + jsdom）：`svg/defs/marker/rect/text/line` 保留，`script/foreignObject/image/a/style/href/xlink:href` 被移除。
- 本轮浏览器冒烟：桌面 1280×900 偏好三种关闭方式与 `.svgfig` 管线通过；手机 360×800 正文 14px、`#homebar` 单行（≤48px）、偏好面板限高（316px）、`#mfPre` 二次点击关闭、页面无横向溢出；D-020 图注边界通过（AI 消息带 `svgnote`，用户消息与教材渲染不带），六套浏览器回归全部通过。
- 新增覆盖：学习档案五段向导、课程选择、保存、刷新后跳过、设置页修改、损坏档案重新走向导。
- 知识模型：22 个节点、2 门课、10 道题、11 道诊断题；ID 唯一、前置存在、无环、拓扑序、外部前置、题目引用、诊断覆盖和课程匹配。
- 教学引擎：数值/分数判分、符号判分注入、协议解析、动作选择、状态机、修复/澄清/脚手架上限、证据规范化和掌握阈值。
- 知识点教学 UI：内容加载、前置诊断、证据落库、停止后释放回合。
- 复习调度：FSRS 评级映射、首次排期、同节去重、显式复习打破去重、日期序列化、到期列表、上限规范化。
- 复习状态：procedure 状态流转、decaying、concept 待定性、最近证据、下一步建议、只读教材映射。
- 复习 UI：闪卡页合并 V1 到期数、到期节点“去复习”、题库题直接出题、`source: "review"` 证据、FSRS 次数/到期更新。
- 学习首页：状态条、展开面板、当前知识点/状态、最近证据、历史切节、继续知识点、去复习、档案向导旧选项 guard。
- 内容校验：`node scripts/verify-content.mjs` 退出码 0；`tests/test_content_verify.js` 守输出。
- 备份版本：`test_backup_validator.js` 覆盖 version 1/2/3、V2/版本 3 counts、缺失/错误 counts、version 4 拒绝；version 1/2 旧备份仍合法。
- 备份覆盖：完整导出包含 `gxv2.profile`、`gxv2.evidence`、`gxv2.review`、`data.bookImages`，`dataSchemaVersion` 3，counts 含学习档案/学习证据/复习项/教材图片；超限/坏 V2 数据和坏图片记录按 damaged 处理；跨标签页写 V2 会让预览过期。
- 白名单审计：三个 V2 精确键在导出/校验器一致，无 `gxv2.*` 动态前缀；`gxbook.ch`、`gxbook.img`、`gxrestore.log`（断言不进导出/校验器）都被审计。
- 阶段 9.2：`test_restore_runtime.js` 覆盖 summarize/buildPlan/租约/applyLocalStorage 回滚/规范化哈希与 counts；`browser_restore.cjs` 在真实 Chromium 覆盖导出→恢复往返（含写前备份下载、旧键清理、凭证保留、日志清理）、坏备份拒绝、跨标签页阻断、中断闸门与恢复模式、空库跳过写前备份；`test_book_image_upload.js` 覆盖上传 hash/记录/去重/限额；`test_upload_archive.js` 在 jsdom 覆盖待发送/已发送图片入库、AI 图索引与引用渲染、去重、空图注和无当前教材拒绝。
- 教材图库：`test_book_images.js` 覆盖 Markdown 解析、稳定 ID、data URL 大小和记录校验；`test_book_image_import.js` 覆盖导入、IndexedDB、章节显示、AI 图索引、未知 ID、缺图和远程占位；`browser_book_images.cjs` 在真实 Chromium 验证同一流程与 360px 无溢出。
- 真实浏览器：`browser_home.cjs`、`browser_deploy_v2.cjs`、`browser_teaching_engine.cjs`、`browser_review_center.cjs` 在 1280×900 通过；`browser_teaching_turn.cjs`、`browser_full_data_export.cjs`、`browser_book_images.cjs`、`browser_manual_import.cjs`、`browser_restore.cjs` 通过（共 9 套）。
- `tests/browser_manual_import.cjs` 的既有失败已修：快照排除 `gx.sync.*` 的 volatile revision/pending，不再把同步标记纳入 deepEqual；导入逻辑未改。
- 首页状态条在 360×800 浏览器测试中无横向溢出；知识点教学面板、复习中心和档案向导仍未逐项量窄屏。
- 没有改 V1 数据键；`gxv2.profile`、`gxv2.evidence`、`gxv2.review` 仍是新增可选键；`dataSchemaVersion` 升为 3，校验器兼容 1/2，拒绝 4+；教材图片只进 `gxbook.img`。

## 当前主要遗留问题

1. 模型为无题库节点生成的答案键可能出错；已标注 `model-generated` 并优先题库，但仍需更多题库和抽检降低风险。
2. 内容只有 22 个节点、10 道样例题、11 道诊断题；题库导入（gaoshuV3/LibreMath）还没做。
3. 代理后端尚未实现：匿名令牌、每日额度、限流和付费包仍是后续阶段。
4. 传输层没有重试/退避；超时固定 120 秒，未做可配置。
5. 回合进行中刷新会丢失当前回合；首页只提供“继续上次学习”入口，完整回合历史/恢复仍未实现。
6. `concept` 节点的定性自动掌握仍未实现；本轮只显示“待定性”；旧“教学实验”入口仍与新面板并存。
7. 复习项上限 200，满时拒绝新写入；没有自动清理/归档策略。
8. 教材章节进度只做标题匹配提示，不是稳定的 ID 关联；需要人工确认时仍未提供映射 UI。
9. `ts-fsrs` 锁定 vendored 5.4.2；升级必须重跑 `tests/test_review_scheduler.js` 并保留 MIT 声明。
10. 难度目前只进入模型提示词和题目选择；程序判分与掌握阈值固定（D-010 的 6 次 / 0.6），不按难度分叉。
11. nerdamer 懒加载路径尚未在真实浏览器中用符号题触发（当前 10 道题库没有符号题）；加载或化简失败会安全降级为 `ungraded`。
12. 首页只汇总当前 V1 课程和当前 V2 课程；跨课程历史/跨课程复习尚未做；独立首页视图和移动导航改造也未做。
13. 知识点教学面板、复习中心和档案向导的 360px 布局仍未逐项量；首页状态条已通过 360×800 无横向溢出断言。
14. 完整恢复 v1 已实现（D-022）：只做整包替换、不合并；schema 1/2 备份不覆盖教材图片；写前备份需用户保存下载文件；中断后需在恢复闸门重选同一文件重试或导入写前备份回滚。
15. 部署子路径测试覆盖 V2 资源；真实静态托管/CDN 组合（缓存、MIME、压缩）尚未逐项验证。
16. `gxv2.*` 目前只允许三个精确键；后续新增 V2 键必须同时升级 `dataSchemaVersion`、白名单、校验器和失败关闭测试。
17. SVG 示意图是否稳定按提示输出尚未在真实模型接口验证；畸形/超限 SVG 会降级为代码块，不影响文字讲解。
18. `browser_manual_import.cjs` 的既有失败已在阶段 9.1 修复（快照排除 `gx.sync.*`）。
19. 用户上传图归档（D-023）需要当前打开教材；跨教材同图不去重；PDF/EPUB 抽图仍未做。

## 下一步

阶段 9.2 已完成（完整恢复 v1、用户上传图归档、9.2a 文档）。接下来按 `docs/project/PILOT_LOG.md` 真实试用 1–2 周，复盘完成率、复习效果、诊断质量和内容缺口；再规划 9.2d（concept 定性 rubric、扩章/题库）或开 PR 合并 `codex/v2-stage9.2`。
