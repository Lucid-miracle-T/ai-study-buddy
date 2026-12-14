# V2 数据安全、备份与部署边界（阶段 8 / 阶段 9.2）

记录 V2 持久化数据、备份格式版本、失败关闭、跨标签页检测、部署边界和完整恢复 v1。
阶段 8 只把导出、校验和预览做扎实；完整恢复运行时由阶段 9.2b（D-022）实现。

## V2 数据清单

| 键 | 版本 | 内容 | 上限 | 导出/校验 |
|---|---|---|---|---|
| `gxv2.profile` | 1 | 学习档案：`id`、`stage`、`grade`、`subject`、`course`、`goal`、`curriculum`、时间戳 | 1 条 | 精确键；字段必填校验 |
| `gxv2.evidence` | 1 | `{items:[{courseId,nodeId,answer,question,evidence}]}`；冻结题目 + 学生原话 + EvidenceDraft | 500 条 | 精确键；逐条校验 |
| `gxv2.review` | 1 | `{items:[{nodeId,courseId,card,lastEvidenceId,lastSessionId,lastRatedAt,createdAt,updatedAt}]}`；FSRS card | 200 条 | 精确键；逐条校验 |
| IndexedDB `gxbook.img` | 1 | `{id,file,source,chapterId,caption,mime,width,height,data,createdAt}`；教材 Markdown 图片，或 `source:'upload:<hash>'` 的用户上传图 | 单图 2MB、单册 10MB、总量 20MB | 读取 `img` 仓库；逐条校验 data URL、MIME、章节引用和大小 |
| IndexedDB `gxrestore.log` | 1 | 恢复阶段日志：`phase`、`backupId`、`dataHash`、时间戳、失败原因 | 1 条（`id:'current'`） | **不进入导出/备份**；恢复成功后删除 |
| `gx.sync.restore` | 1 | 恢复租约：`backupId`、`dataHash`、`phase`、`startedAt`、`updatedAt` | 1 条 | 属 `gx.sync.*`，**不进入导出/备份**；恢复成功后清除 |

- 三个 `gxv2.*` 键都在 `full-data-export.js` 的 `exactKeys` 和 `backup-validator.js` 的 `EXACT_KEYS` 中。
- `gxbook.img` 与 `gxbook.ch` 一样从 IndexedDB 读取，导出为 `data.bookImages`；`img` 仓库不新增 `localStorage` 键。
- 目前 `gxv2.*` 只允许精确键，不允许动态前缀；白名单审计测试会检查两边键集合一致。
- V1 `gx.*` 的键和含义不变；V2 数据不迁移、不覆盖旧 `gx.*`。

## 备份版本

- `formatVersion`：2（格式结构）。
- `dataSchemaVersion`：**3**（当前导出）。
  - `counts` 新增：`profile`（0/1）、`learningEvidence`（条数）、`reviewItems`（条数）；版本 3 再增加 `bookImages`（条数）。
  - 校验器接受 `1`、`2`、`3`；`4+` 拒绝（`unsupportedDataSchemaVersion`）。
  - 版本 1/2 的旧备份继续可读、可校验；版本 2 即使带 `gxv2.*`，仍按版本 2 counts 校验，不要求 `bookImages`。
  - 版本 2/3 缺 V2 counts 字段 → `invalidCounts`；版本 3 缺 `bookImages` → `invalidCounts`；数量不符 → `countsMismatch`。
  - 版本 3 的 `coverage.bookImages` 必须存在且状态有效；`complete` 必须带 `data.bookImages`，缺失/不可读不能同时提供数据。
- `formatVersion`/`dataSchemaVersion` 任何变化都必须更新验证器和测试，不静默接受。

## 导出预览与失败关闭

- 预览显示 V1 + V2 数量：教材/章节/学习节/消息/错题/闪卡/群聊/网课/附件/教材图片 + 学习档案/学习证据/复习项。
- 超过上限或形状不符的 V2 键、`gxbook.img` 记录按 damaged 处理，coverage 变 `partial`，界面显示“部分数据未能读取”，不宣称完整。
- 教材图片单图超过 2MB、单册超过 10MB 或总量超过 20MB 时：导入阶段拒绝该图并提示；导出阶段总量超限把 `coverage.bookImages` 标为 `partial`（`sizeLimit`），不静默截断。
- 导出仍排除 API Key、邀请码、代理和连接凭证；只保留服务商与模型偏好。
- 原始 PDF/EPUB 不持久化，视频源文件不导出；这些限制继续在预览中说明。
- **完整恢复 v1 已实现（D-022）**：入口为「恢复完整备份」，见下节；旧「从备份恢复」入口仍只处理旧格式，不接收 V2 完整导出文件。

## 完整恢复 v1（阶段 9.2b / D-022）

- **接受范围**：只接受 `formatVersion:2`、`dataSchemaVersion` 1/2/3 且校验器判定可整包恢复（`recoveryScope:'all'`）的备份；V1、partial、损坏或 4+ 拒绝，原数据不变。
- **流程**：选文件 → `validateBackup()` 预检 → 摘要/警告 → BroadcastChannel 探测其他标签页 → 强制下载当前数据备份（当前无数据时跳过）→ 写 `gx.sync.restore` 租约与 `gxrestore.log` → 写新记录并清理旧记录 → `GXFullExport.collect()` 重收集 → `RestoreRuntime.verifyRestored()` 复算 counts 与规范化哈希 → 清租约/日志并重载。
- **替换边界**：清空导出白名单覆盖的命名空间后按备份行顺序写入；保留 `gx.key`、`gx.proxy`、`gx.sync.*` 和未知键；清理 `gx.sync.pending.*`。备份未包含的来源（如 schema 1/2 没有 `bookImages`）保持现状并提示。`gx.cfg` 只从备份恢复 `prov`/`model`，本机 `key`/`base` 等未导出字段合并保留。
- **写前备份新鲜度**：下载写前备份时记录数据哈希；确认恢复前重新 `collect()` 复算，若期间本地数据变化则要求重新下载写前备份。
- **校验规则对齐**：校验器对 V2 只接受 `gx.cfg` 的字符串 `prov`/`model`、非空章节 `id`/`file` 和非空网课 `id`，与导出器重收集规则一致，避免写入后才在写后复算失败。
- **IndexedDB**：`gxbook` 的 `ch`/`img` 与 `gxvid` 的 `vid` 使用单事务 `replaceAll`（put 全部 → 删除备份里没有的旧记录；事务失败自动回滚）。
- **闸门**：租约或损坏租约存在时，`siteReady` 顶部显示恢复闸门，阻断课堂入口与正常写入；`openLaunch` / `ask` / `goView` 复查。恢复失败保留租约与 `failed` 日志，下次启动可重选同一文件重试，或选择写前备份回滚。
- **跨标签页**：恢复前探测并要求关闭其他标签页；恢复期间 `GX_SYNC` 在写路径检查租约，阻断其他标签页的 localStorage 与 IDB 写入。
- **不进入备份**：`gxrestore.log`、`gx.sync.restore`；`dataSchemaVersion` 仍为 3。

## 跨标签页检测

- `GX_SYNC` 包住所有 `localStorage.setItem`；`LS2.s` 写 `gxv2.*` 也会产生 revision 和 pending marker。
- 导出预览开始后，另一个标签页写 `gxv2.evidence`/`gxv2.review`（或 V1 键/IndexedDB）会让预览过期，下载按钮不生成文件。
- 测试覆盖：`browser_full_data_export.cjs` 的 consistency 用例写入 V2 review 并断言 revision 变化、预览过期。

## 部署边界

- 站点是纯静态页面，资源全部按相对路径解析；根路径和子路径（如 `/ai-study-buddy/`）都应工作。
- 阶段 7 新增的 V2 资源：
  - `content/大学数学/*.json`；
  - `vendor/ts-fsrs-5.4.2.umd.js`；
  - `review-scheduler.js`、`review-model.js`、`knowledge-model.js`、`teaching-engine.js`。
- `browser_deploy_v2.cjs` 在 `/sub/` 下加载首页/复习中心，确认这些资源没有请求根路径。
- 配置缺失/无效时继续回退 lite，不开放未发布资源；现有 `test_site_config_regressions` / `browser_full_data_export` 覆盖。

## origin 迁移边界

- `localStorage` 和 IndexedDB 按 origin（协议 + 域名 + 端口）隔离；换域名、端口或协议不会自动迁移。
- 当前可用的跨设备边界是 **V2 完整导出 + 校验 + 完整恢复 v1（D-022）**；恢复是整包替换，不合并。
- 迁移/恢复以验证器和隔离实验/浏览器端到端测试为前置；不得直接在生产 origin 上试恢复。
- 同一浏览器内多标签页共用 origin；导出通过 `GX_SYNC` 检测并发写入，不声称跨存储引擎的原子快照。

## 测试矩阵

| 层 | 测试 |
|---|---|
| 校验器 | `test_backup_validator.js`：版本 1/2/3、V2/版本 3 counts、缺/错 counts、版本 4 拒绝、V1/V2/V3 兼容、教材图片字段/章节/大小 |
| 白名单 | `test_backup_whitelist_audit.js`：三个 V2 精确键、导出/校验键集合一致、无 `gxv2.*` 动态前缀、`gxbook.ch`/`gxbook.img` 仓库审计 |
| 浏览器导出 | `browser_full_data_export.cjs`：schema 3、V2/教材图片数据与数量、损坏/超限记录、凭证、root/subpath、跨标签页 |
| 教材图库 | `tests/test_book_images.js`、`tests/test_book_image_import.js`、`tests/browser_book_images.cjs`：Markdown 解析、稳定 ID、导入/显示、AI 引用、缺图/远程占位、360px |
| 完整恢复 | `tests/test_restore_runtime.js`：summarize/buildPlan/租约/applyLocalStorage 回滚/规范化哈希与 counts 校验；`tests/browser_restore.cjs`：真实 Chromium 导出→恢复往返、坏包拒绝、跨标签页阻断、恢复闸门 |
| 上传图归档 | `tests/test_book_image_upload.js`、`tests/test_upload_archive.js`：`upload:<hash>` 记录、内容去重、限额、聊天图入库与 AI 图索引 |
| 子路径部署 | `browser_deploy_v2.cjs`：`/sub/` 下 content/vendor/review 资源与首页/复习中心 |
| 全量 | `tests/run_all.js`；`scripts/verify-content.mjs` 不变 |

## 已知限制

- 恢复只做整包替换，不做合并；schema 1/2 备份不覆盖教材图片（现有图片保留）。
- 写前备份依赖用户实际保存下载文件；恢复中断后需在恢复闸门重选备份文件。
- 版本 1/2 备份的 counts 不包含 `bookImages`；这是兼容行为，不是缺失。
- 超限 V2 数据、超限教材图片只能以 partial 导出；不静默截断或删除。
- 教材图片单图 2MB、单册 10MB、总量 20MB；PDF/EPUB 抽图未实现；用户上传图归档只支持当前打开的教材，跨教材同图不去重。
- 模型没有视觉能力，只能依据图注和上下文按 ID 引用教材图，不能真正「看懂」图片内容。
- 部署测试覆盖 V2 资源路径；未在所有真实静态托管/CDN 组合上逐项验证。
- 跨标签页检测依赖 `GX_SYNC` 的 revision/marker；不是跨 localStorage/IndexedDB 的原子事务，也不保证 `gxbook.ch` 与 `gxbook.img` 的跨仓库原子快照。
