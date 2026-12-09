# V2 数据安全、备份与部署边界（阶段 8）

记录 V2 持久化数据、备份格式版本、失败关闭、跨标签页检测和部署边界。
阶段 8 不实现完整恢复运行时；只把导出、校验和预览做扎实，并明确恢复仍未实现。

## V2 数据清单

| 键 | 版本 | 内容 | 上限 | 导出/校验 |
|---|---|---|---|---|
| `gxv2.profile` | 1 | 学习档案：`id`、`stage`、`grade`、`subject`、`course`、`goal`、`curriculum`、时间戳 | 1 条 | 精确键；字段必填校验 |
| `gxv2.evidence` | 1 | `{items:[{courseId,nodeId,answer,question,evidence}]}`；冻结题目 + 学生原话 + EvidenceDraft | 500 条 | 精确键；逐条校验 |
| `gxv2.review` | 1 | `{items:[{nodeId,courseId,card,lastEvidenceId,lastSessionId,lastRatedAt,createdAt,updatedAt}]}`；FSRS card | 200 条 | 精确键；逐条校验 |

- 三个键都在 `full-data-export.js` 的 `exactKeys` 和 `backup-validator.js` 的 `EXACT_KEYS` 中。
- 目前 `gxv2.*` 只允许精确键，不允许动态前缀；白名单审计测试会检查两边键集合一致。
- V1 `gx.*` 的键和含义不变；V2 数据不迁移、不覆盖旧 `gx.*`。

## 备份版本

- `formatVersion`：2（格式结构）。
- `dataSchemaVersion`：**2**（当前导出）。
  - `counts` 新增：`profile`（0/1）、`learningEvidence`（条数）、`reviewItems`（条数）。
  - 校验器接受 `1` 和 `2`；`3+` 拒绝（`unsupportedDataSchemaVersion`）。
  - 版本 1 的旧备份继续可读、可校验；阶段 5/6 的 V2 备份即使带 `gxv2.*`，仍按版本 1 counts 校验。
  - 版本 2 缺 V2 counts 字段 → `invalidCounts`；数量不符 → `countsMismatch`。
- `formatVersion`/`dataSchemaVersion` 任何变化都必须更新验证器和测试，不静默接受。

## 导出预览与失败关闭

- 预览显示 V1 + V2 数量：教材/章节/学习节/消息/错题/闪卡/群聊/网课/附件 + 学习档案/学习证据/复习项。
- 超过上限或形状不符的 V2 键按 damaged 处理，coverage 变 `partial`，界面显示“部分数据未能读取”，不宣称完整。
- 导出仍排除 API Key、邀请码、代理和连接凭证；只保留服务商与模型偏好。
- 原始 PDF/EPUB 不持久化，视频源文件不导出；这些限制继续在预览中说明。
- **完整恢复运行时尚未实现**：导出页明确写出，恢复开发仍需验证器和隔离实验（D-008）。不得把导出或校验描述成“已可恢复”。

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
- 当前可用的跨设备边界是 **V2 完整导出 + 校验**；完整恢复运行时未实现，因此不能承诺“换设备可恢复”。
- 迁移/恢复开发必须以验证器和隔离实验结果为前置；不得直接在生产 origin 上试恢复。
- 同一浏览器内多标签页共用 origin；导出通过 `GX_SYNC` 检测并发写入，不声称跨存储引擎的原子快照。

## 测试矩阵

| 层 | 测试 |
|---|---|
| 校验器 | `test_backup_validator.js`：版本 1/2、V2 counts、缺/错 counts、版本 3 拒绝、V1/V2 兼容 |
| 白名单 | `test_backup_whitelist_audit.js`：三个 V2 精确键、导出/校验键集合一致、无 `gxv2.*` 动态前缀 |
| 浏览器导出 | `browser_full_data_export.cjs`：schema 2、V2 数据/数量、损坏/超限 V2、凭证、root/subpath、跨标签页 V2 |
| 子路径部署 | `browser_deploy_v2.cjs`：`/sub/` 下 content/vendor/review 资源与首页/复习中心 |
| 全量 | `tests/run_all.js` 64+ 套；`scripts/verify-content.mjs` 不变 |

## 已知限制

- 完整恢复仍未实现；V2 备份目前只能导出、预览和校验。
- 版本 1 备份的 V2 counts 不包含 `profile/learningEvidence/reviewItems`；这是兼容行为，不是缺失。
- 超限 V2 数据只能以 partial 导出；不静默截断或删除。
- 部署测试覆盖 V2 资源路径；未在所有真实静态托管/CDN 组合上逐项验证。
- 跨标签页检测依赖 `GX_SYNC` 的 revision/marker；不是跨 localStorage/IndexedDB 的原子事务。
