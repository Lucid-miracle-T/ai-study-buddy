# V1 现有架构与数据结构调查

## 1. 调查范围与事实基线

- **调查类型**：只读源码调查，未修改业务代码、测试、数据库、许可证或项目记忆文档。
- **当前分支**：`codex/fix-backup-attachment-count`
- **当前 HEAD**：`d41f31605c8408b5f9e479324fa1081cb75bd2d4`
- **主要入口**：根目录 `index.html`。项目没有 `package.json` 构建入口，站点通过静态文件和 `site-config.json` 运行。
- **调查对象**：`index.html`、`full-data-export.js`、`backup-validator.js`、`README.md`、`tests/`、`scripts/`、`verify/`、`book/`、`store/`、`video/` 和 `manifest.json`。
- **未检查内容**：没有访问真实用户浏览器存储、真实 API 凭证或线上部署环境，因此报告中的实际用户数据规模和线上响应行为标记为未知。

本文记录 V1 的实际结构和现有边界，不定义最终 V2 数据模型。

## 2. 项目架构概览

V1 是一个把页面、状态、提示词、存储适配和大部分事件处理集中在单个 `index.html` 的纯前端应用。外部脚本和资源通过 CDN 或相对路径加载。

```text
浏览器页面
└─ index.html
   ├─ 页面与视图
   │  ├─ 课堂、教材、书城、群聊、网课、闪卡、进度、设置
   │  └─ marked / KaTeX / DOMPurify / PDF.js / JSZip
   ├─ 运行时状态
   │  ├─ COURSE / SESS / MS / PR / CTX / CD
   │  ├─ PERSONA / MODE / PREF / CFG / PX
   │  └─ VS / VSET / VLEC / VCTX
   ├─ 持久化适配
   │  ├─ localStorage：gx.* JSON 字符串
   │  ├─ gxbook.ch：教材章节
   │  └─ gxvid.vid：网课合集
   ├─ AI 请求
   │  └─ sysMsg + ctxText + 当前学习节消息 → BYOK 或代理 → SSE 流式输出
   └─ 数据安全模块
      ├─ full-data-export.js：V2 只读导出
      └─ backup-validator.js：V1/V2 只读解析和验证
```

部署版本由 `site-config.json` 显式控制。默认值是 `edition: lite`、`enabledPacks: ["__sample", "__origin"]` 和空代理地址，配置加载失败回到默认精简版。相关代码在 `index.html:1972-2010`，资源包检查在 `index.html:2283-2336`。

## 3. 存储结构清单

### 3.1 localStorage 总体规则

`index.html:1721-1818` 定义了 `P='gx.'`、`LS.g` 和 `LS.s`。`LS.g` 读取 `gx.` 前缀后的 JSON，`LS.s` 把值 JSON 序列化后写入 `localStorage`。

`GX_SYNC` 在 `index.html:1728-1814` 给 localStorage 写入和 IndexedDB 写事务加上 `gx.sync.rev` 与 `gx.sync.pending.<token>` 标记。同步标记不是业务数据，也不会进入 V2 导出。它能检测导出前后变化，但不构成跨 localStorage、`gxbook` 和 `gxvid` 的原子快照。

按备份白名单，当前有 **40 个显式键**和 **8 个动态键前缀族**。`full-data-export.js:5-18` 与 `backup-validator.js:8-21` 是白名单的主要事实来源。

#### 显式键

| 键 | 主要内容 | 备注 |
|---|---|---|
| `gx.course` | 当前课程键 | 由课程切换写入 |
| `gx.bkn` | 旧版或默认教材名 | 课程级键优先 |
| `gx.msgs` | 旧版自由课程消息 | 迁移到 `gx.msgs.<course>` 后保留兼容读取 |
| `gx.prog` | 旧版章节进度 | 课程级键优先 |
| `gx.ctx` | 旧版章节勾选 | 课程级键优先 |
| `gx.cards` | 全局闪卡和错题卡数组 | 错题用 `w:1` 区分 |
| `gx.chat` | 当前群聊镜像 | 与当前 `gx.chat.log.<id>` 可能重复 |
| `gx.chat.sessions` | 群聊会话名册 | 会话对象带 `id` 和 `mem` |
| `gx.chat.cur` | 当前群聊会话 ID | 指向 `gx.chat.sessions` |
| `gx.chat.members` | 上次群聊成员建议 | 不是已开群的真实成员 |
| `gx.chat.migrated` | 旧自由问答迁移标记 | 迁移后原 `gx.msgs.__free` 不删除 |
| `gx.vpos.set` | 上次网课合集 ID | 指向 `gxvid.vid` 中的 `id` |
| `gx.vpos.lec` | 上次网课课时索引 | 依赖数组位置 |
| `gx.vpos.ctx` | 带入课堂的课时键 | 形式为 `合集 ID#索引` |
| `gx.myps` | 自定义导师对象 | key 到 `{n,p}` |
| `gx.pm` | 导师提示词覆盖 | key 到自定义提示词 |
| `gx.who` | 当前导师 key | 课程节可以另存 `who` |
| `gx.me` | 学习者名片 | `{name,av}`，头像为 data URI |
| `gx.avatars` | 导师头像映射 | key 到 data URI |
| `gx.pref` | 课堂偏好文本 | 长期提示词，限制 500 字符 |
| `gx.meth.v2` | 当前教学规则文本 | 由设置页保存 |
| `gx.meth` | 旧版教学规则 | 启动时归档后删除 |
| `gx.meth.archive` | 旧版规则归档 | 稳定 ID `legacy-method-v1` |
| `gx.mode` | 当前教学模式 | teach / drill / grade / exam / eng |
| `gx.pace` | 当前节奏 | slow / mid / fast |
| `gx.qden` | 提问密度 | one / few |
| `gx.act` | 动作旁白开关 | off / mid / rich |
| `gx.sendkey` | 发送快捷键偏好 | enter / ctrl |
| `gx.fsz` | 对话字号 | 1 / 2 / 3 |
| `gx.syma` | 符号面板默认状态 | 0 / 1 |
| `gx.symt` | 最近符号主题 | 字符串 |
| `gx.tts` | 朗读开关 | 0 / 1 |
| `gx.ttsrate` | 朗读速度 | 数字字符串 |
| `gx.theme` | 深色或浅色主题 | dark / light |
| `gx.stats` | token 和日统计 | `{i,o,days}` |
| `gx.view` | 当前视图 | 页面键 |
| `gx.guide.seen` | 新手引导已读 | 标记 |
| `gx.hasbook` | 是否曾有教材 | 标记 |
| `gx.wfilter` | 闪卡筛选 | all / wrong / plain |
| `gx.cfg` | 服务商、地址、模型和 API Key | 导出只保留服务商与模型偏好 |

#### 动态键前缀

| 前缀 | 结构 | 主要关联 |
|---|---|---|
| `gx.bkn.` | `gx.bkn.<course>` | 课程教材名 |
| `gx.msgs.` | `gx.msgs.<course>` | 课程课堂消息数组 |
| `gx.prog.` | `gx.prog.<course>` | 课程章节 ID 到状态 |
| `gx.ctx.` | `gx.ctx.<course>` | 课程级章节勾选兜底 |
| `gx.csel.` | `gx.csel.<course>` | 闪卡按学习节筛选 |
| `gx.sess.` | `gx.sess.<course>` | 课程学习节数组 |
| `gx.cur.` | `gx.cur.<course>` | 当前学习节 ID |
| `gx.chat.log.` | `gx.chat.log.<chatId>` | 群聊会话消息数组 |

#### 未进入备份的键

- `gx.key` 和 `gx.proxy` 被识别为旧 API Key、代理地址和邀请码存储，不进入导出。
- `gx.cfg.key` 以及嵌套对象中名字命中敏感字段的值会从导出中移除。
- `gx.sync.rev` 和 `gx.sync.pending.<token>` 是导出协调元数据，不进入备份。
- 未知的 `gx.*` 键不会静默宣称完整。导出会记录脱敏名称和跳过数量，验证器会生成 unresolved warning。

### 3.2 IndexedDB

| 数据库 | objectStore | keyPath | 记录来源 | 主要入口 |
|---|---|---|---|---|
| `gxbook` | `ch` | `id` | 教材文件解析后的章节 | `index.html:1824-1877` |
| `gxvid` | `vid` | `id` | 网课 JSON 导入或内置包种子 | `index.html:3790-3816` |

`gxbook.ch` 的读写封装有 `all`、`addMissingFiles`、`del`、`clear`。`gxvid.vid` 有 `put`、`all`、`del`，没有独立的 clear 方法。两个数据库都以版本 1 打开，当前没有数据库版本升级迁移分支。

## 4. 核心数据实体清单

以下按“可独立追踪的持久化业务对象或配置”统计，共 **18 类**。其中学习实体、配置实体和迁移元数据混合存在于两个存储系统中。

| # | 对象 | 实际存储 | 关键字段 | 主键/唯一标识 | 关联方式 | 写入入口 | 读取入口 | 删除入口 | V2 备份 | 当前问题 |
|---:|---|---|---|---|---|---|---|---|---|---|
| 1 | 课程选择 | `gx.course` | 当前课程 key | 无独立对象 ID，key 本身 | 指向教材包 key 或文件名 | `switchCourse`、首载入 | `COURSE`、`LS.g('course')` | 随课程切换覆盖 | 是 | 课程实体是派生概念，不是正式记录 |
| 2 | 教材名 | `gx.bkn`、`gx.bkn.<course>` | 书名 | course key | 与课程键约定关联 | `setBkn`、导入 | `getBkn` | `dropCourse` 删除动态键 | 是 | 依赖文件名和包 key |
| 3 | 教材章节 | `gxbook.ch` | `id,file,title,level,txt` | `id=file+'#'+n` | 课程按 `file` 分组，学习记录引用章节 ID | `parseFile`、`IDB.addMissingFiles` | `IDB.all`、`CH` | `IDB.del`、`IDB.clear` | 是 | ID 依赖文件名和标题顺序，重命名或重排会产生悬空引用 |
| 4 | 章节进度 | `gx.prog`、`gx.prog.<course>` | `chapterId -> 0/1/2` | chapter ID 作为对象键 | 指向 `gxbook.ch.id` | `openCh`、进度选择器 | `loadCourseData`、`renderProg` | `clearCourse`、`dropCourse` | 是 | 只有手动状态，没有证据、时间、尝试或知识点 |
| 5 | 上下文勾选 | `gx.ctx`、`gx.ctx.<course>`、`sess.<course>` 内 `ch` | 章节 ID 数组 | 数组项是 chapter ID | 指向教材章节，当前节优先 | `toggleCtx`、`setSessCtx` | `loadCourseData`、`sessCtx` | 课程删除或节删除间接影响 | 是 | 数组顺序和章节 ID 关联，旧全课程值与新节值并存 |
| 6 | 学习节 | `gx.sess.<course>`、`gx.cur.<course>` | `id,t,title,who,ch,pace,beg` 等 | `sess.id`，由时间和随机串生成 | course key、消息 `s`、闪卡 `s` | `loadSess`、`newSess`、`saveSess` | `loadSess`、`sessOf` | `delSess` | 是 | ID 没有全局校验，旧消息无 `s` 时回落第一节 |
| 7 | 课堂消息 | `gx.msgs`、`gx.msgs.<course>` | `r,c,s,img`，可能含编辑或来源字段 | 数组位置，消息没有稳定业务 ID | course key 文件名、学习节 `s` | `ask`、`saveMs`、迁移逻辑 | `MS`、`curMsgs`、`reloadMsgs` | 清空课程、节删除、BYOK 失败回滚 | 是 | 数组位置用于编辑，消息不直接引用章节或知识点 |
| 8 | 闪卡 | `gx.cards` | `id,q,a,box,due,rep,c,s` | 时间随机 `id` | `c` 课程、`s` 学习节 | `addCards`、`learnImport` | `renderCards`、`dueList` | 卡片删除、课程清空 | 是 | 生成 ID 无碰撞检查，内容重复规则有限 |
| 9 | 错题 | `gx.cards` 内 `w:1` | `t,w,from,at` 及闪卡字段 | 同闪卡 `id` | 课程、学习节，批改来源 | `addWrongs`、`markWrong` | `cardList`、`revQueue` | 复习毕业会清除 `w`，卡片删除 | 是 | 错题不是独立实体，按截断文本去重 |
| 10 | 学习统计 | `gx.stats` | `i,o,days[date].m/c` | 日期字符串 | 全局，不直接指向课程或章节 | `bump`、AI usage 处理 | `streak`、统计渲染 | 清空全局数据 | 是 | 主要记录 token 和活动次数，不是掌握指标 |
| 11 | 导师定义 | `PERSONA` 常量、`gx.myps`、`gx.pm`、`gx.who` | name、prompt、当前 key | 内置 key 或自定义 key | 学习节 `who`、群聊 `mem`、消息作者 `w` | 设置页、自定义导师、开课 | `getP`、`pKeys` | 删除自定义导师 | 是（自定义部分） | 内置导师是代码常量，不能由数据版本独立管理 |
| 12 | 学习者名片和头像 | `gx.me`、`gx.avatars` | name、av、导师头像映射 | `__me` 或导师 key | 消息渲染和群聊作者 | 设置页、图片 FileReader | `MECARD`、`AVS` | 删除头像或清空名片 | 是 | data URI 嵌入 localStorage，受配额限制 |
| 13 | 教学偏好 | `gx.pref`、`gx.mode`、`gx.pace`、`gx.qden`、`gx.act` 等 | 文本和枚举设置 | 键本身 | 进入 `sysMsg` | 设置、开课向导 | 初始化变量和设置页 | 单项覆盖或清空 | 是 | 偏好、模式、导师提示词之间没有结构化版本 |
| 14 | 群聊会话 | `gx.chat.sessions`、`gx.chat.cur`、`gx.chat.members` | `id,t,name,mem,beg` | `chat session.id` | `chat.cur`、`chat.log.<id>` | `newChat`、`startChat`、`saveCS` | `chatCur`、`members` | `delChat` | 是 | 成员可用性受 Lite 过滤，成员不是独立成员实体 |
| 15 | 群聊消息 | `gx.chat`、`gx.chat.log.<id>` | `r,c,w,t` | 数组顺序，无稳定消息 ID | chat session ID 通过键名关联 | `chatAsk`、`saveChat` | `GCHAT`、`renderChat` | 清空或删除群聊 | 是 | 当前镜像和会话日志可能重复，计数需去重 |
| 16 | 网课合集和课时 | `gxvid.vid` | 合集 `id,title,url,items,builtin,ver`，课时 `t,u,dur,doc,st` | 合集 `id`，课时依赖数组索引 | `vpos.set`、`vpos.ctx` | `VDB.put`、内置种子、网课导入 | `VDB.all`、`vCur` | `VDB.del`、合集删除 | 是 | 课时没有独立 ID，播放位置依赖顺序 |
| 17 | 网课位置 | `gx.vpos.set`、`.lec`、`.ctx` | 合集 ID、课时索引、上下文 key | 键名 | 指向 `gxvid.vid.id` 和数组索引 | `saveVPos` | `restoreVCtx`、`vLoad` | 删除合集后上下文失效 | 是 | 课程更新、课时重排会使索引失效 |
| 18 | 服务配置与旧迁移元数据 | `gx.cfg`、`gx.key`、`gx.proxy`、`gx.meth*`、`gx.sync.*` | provider、base、model、key、代理邀请码、旧规则、revision | 键名或归档 `legacy-method-v1` | AI 请求、迁移和导出协调 | 设置、`archiveLegacyMethod`、GX_SYNC | `CFG`、`PX`、迁移逻辑 | 凭证不应由备份删除，旧键迁移后删除 | 部分 | 凭证、迁移和同步元数据混在同一键空间 |

## 5. 数据关联关系

```text
课程 key / 文件名
├─ gx.bkn.<course>                 教材名
├─ gx.msgs.<course>                课堂消息数组
│  └─ message.s ────────────────┐
├─ gx.prog.<course>               │ 章节状态对象
├─ gx.ctx.<course>                │ 课程级章节勾选
├─ gx.sess.<course>               │
│  ├─ session.id <───────────────┘
│  └─ session.ch ────────> gxbook.ch.id
├─ gx.cur.<course>                 当前学习节
└─ gx.csel.<course>                闪卡筛选

gxbook.ch
└─ chapter.id = file + '#' + 分段序号
   ├─ gx.prog.<course>[chapter.id]
   ├─ gx.ctx.<course>[]
   └─ gx.sess.<course>[].ch[]

gx.cards
├─ card.c ───────────────> 课程 key
├─ card.s ───────────────> 学习节 id
└─ card.w ───────────────> 错题标记

gx.chat.sessions
├─ chat.cur ─────────────> session.id
└─ gx.chat.log.<id> ─────> 群聊消息数组

gxvid.vid
├─ vpos.set ─────────────> collection.id
└─ vpos.ctx ─────────────> collection.id#课时数组索引
```

当前关联主要通过键名、文件名、对象键、数组位置和约定字符串完成。没有统一的课程实体或跨存储引用表。

## 6. 关键写入、读取、删除和迁移入口

### 6.1 课程与学习节

- `loadCourseData`、`saveCourseData` 在 `index.html:2373-2397` 读取和保存进度、课程级上下文以及旧键回落。
- `loadSess`、`saveSess`、`newSess`、`switchSess`、`delSess` 在 `index.html:2406-2413` 和 `index.html:2635-2670` 管理学习节。
- 课程切换使用 `switchCourse`，并通过 `migratePack` 合并内置包旧分册记录。该过程在 `index.html:2450-2465` 附近完成。
- 旧 `gx.msgs` 会迁移到当前课程键，成功写入并读回后删除旧键，逻辑在 `index.html:2346-2351`。

### 6.2 教材

- `parseFile` 在 `index.html:3259-3271` 按 Markdown 一级或二级标题切章节，生成 `file#n` ID。
- `addFile` 在 `index.html:3274-3283` 先解析、拒绝零正文文件，再调用 `IDB.addMissingFiles`。
- `finishBookImport` 在 `index.html:3285-3298` 刷新章节、设置 `gx.hasbook`、迁移包记录，并在首次导入时切换课程。
- `autoLoad` 在 `index.html:3378-3410` 负责整包资源检查和加入书架。
- `clearCourse` 和 `dropCourse` 在 `index.html:3338-3370` 分别清空学习记录或连教材正文一起删除。

### 6.3 AI 课堂和消息

- `ask` 在 `index.html:4490-4595` 是课堂请求入口。
- 发送前组合 `sysMsg()`、`ctxText()`、当前学习节的 `MS` 消息和当前用户消息。
- 流式回答使用 `AbortController`、`fetch`、`ReadableStream.getReader` 和 `TextDecoder`。
- 请求进行期间切换课程会保存到原课程和原学习节，避免回答串课。
- BYOK 失败会移除刚发出的用户消息，代理失败保留问题并显示可操作错误。

### 6.4 群聊

- `saveChat`、`saveMem`、`newChat`、`switchChat`、`delChat` 在 `index.html:4605-4684`。
- 旧 `gx.msgs.__free` 由 `migrateFreeChat` 转移到群聊镜像，原键保留。
- `chatAsk` 在 `index.html:4860` 附近按成员串行发送多次 AI 请求，每位成员生成一条回答。

### 6.5 网课

- `VDB` 在 `index.html:3790-3816` 管理 `gxvid.vid`。
- `saveVPos` 和 `restoreVCtx` 在 `index.html:3825-3838` 管理合集、课时索引和带入课堂的讲义片段。
- 内置网课由 `VBUILTIN` 和 `vSeedBuiltin` 载入。状态 `st` 存在课时对象中，版本升级按标题迁移状态。

## 7. 主要功能实现状态

| 功能 | 状态 | 源码证据 | 调查结论 |
|---|---|---|---|
| AI 课堂对话 | 已实现 | `index.html:4490-4595` | 支持 BYOK、代理、SSE、取消、切课写回和错误提示 |
| AI 导师人格 | 已实现 | `index.html:2010-2045` | 内置导师是静态提示词，自定义导师保存在 `gx.myps`/`gx.pm` |
| 五种教学模式 | 已实现 | `index.html:1951-2008`、`sysMsg` | 主要通过静态提示词控制行为 |
| 结构化自适应教学 | 部分实现 | `sysMsg`、`grade`、`lessonClose` | 有提示词追问、批改和小结，但没有独立学习证据或知识掌握引擎 |
| 教材导入 | 已实现 | `parseFile`、`addFile` | 支持 Markdown/文本解析和 IndexedDB 原子批量加入 |
| 书架 | 已实现 | `IDB.all`、`courseList`、`renderBook` | 书架由 IndexedDB 正文是否存在推导 |
| 书城 | 已实现但内容受配置限制 | `STORE_BOOKS`、`publishedBooks` | 已发布并通过文件检查的包才出现，`soon` 元数据仍是界面内容 |
| 课程 | 已实现 | `COURSE`、`switchCourse` | 课程是教材包 key 或文件名的派生分组，不是独立实体 |
| 学习节 | 已实现 | `SESS`、`newSess`、`switchSess` | 对话和闪卡按节隔离，旧消息无 `s` 时回落第一节 |
| 章节进度 | 已实现但粒度较粗 | `PR`、`openCh`、`renderProg` | 只有未学/在学/已掌握三级手动状态 |
| 学习总结 | 已实现 | `lessonClose` | 通过再次请求模型生成文本总结，并触发制卡 |
| 闪卡 | 已实现 | `addCards`、`grade` | Leitner 六档，内容存全局卡数组，按课程和节筛选 |
| 错题本 | 已实现但与闪卡合并 | `addWrongs`、`markWrong` | 错题是 `gx.cards` 中带 `w` 的卡，不是独立表 |
| 学习统计 | 部分实现 | `ST`、`bump` | 统计 token、消息/复习活动和日期，不表示知识掌握质量 |
| 群聊 | 已实现 | `CSESS`、`chatAsk` | 多会话、固定成员、串行多角色回答，成本约随人数增加 |
| 网课 | 已实现 | `VDB`、`VBUILTIN`、`VPOS` | 合集、课时讲义、状态、带入课堂和续看位置可用 |
| 语音输入和朗读 | 部分实现 | `startVoice`、`speechSynthesis` | 依赖浏览器 Web Speech API，兼容性和权限取决于浏览器 |
| 拍题/图片消息 | 部分实现 | `FileReader`、`data:image`、`ask` | 图片作为消息 `img` 和头像 data URI 保存，未形成附件实体表 |
| 独立笔记 | 仅有导出入口 | `exp2`、`dl` | 可把当前学习内容导出 Markdown，没有独立持久化笔记对象 |
| 宠物和世界设定 | 尚未确认实现 | 未发现对应持久化入口或核心函数 | README 或人格文本中的设定不等于独立功能 |
| PWA | 部分实现 | `manifest.json`、`index.html` | 有 manifest 和移动布局，未发现 service worker 注册，离线能力未知 |
| V2 完整数据导出 | 已实现 | `full-data-export.js` | 只读导出 localStorage、两个 IndexedDB 和 coverage/counts/hash |
| V1/V2 备份验证 | 已实现 | `backup-validator.js` | V1 只识别，V2 可验证并生成只读内部候选 |
| V2 恢复运行时 | 尚未实现 | 旧入口拒绝完整 V2 文件 | 当前不能把导出和验证描述为恢复能力 |
| 账号、云同步和跨设备同步 | 尚未实现 | 未发现账号或服务端存储模块 | 数据依赖浏览器 origin 和主动导出 |

## 8. AI 请求与教学流程

### 8.1 请求路径

```text
用户输入
  ↓
ask(text, opt)
  ↓
检查学习节、BYOK/代理配置
  ↓
sysMsg()
  ├─ 当前导师提示词或自定义覆盖
  ├─ 教学规则 gx.meth.v2
  ├─ 节奏、提问密度、问题难度
  ├─ 输出格式、动作旁白和纠错协议
  ├─ 教材信息、模式和课堂偏好
  └─ 当前模式约束
  ↓
ctxText()
  ├─ 当前节勾选的章节正文，每章最多约 3000 字
  └─ 当前网课讲义，最多约 6000 字
  ↓
当前学习节消息 + 新问题
  ↓
BYOK：用户 base + Bearer API Key
或代理：proxyBaseUrl + X-Invite-Code
  ↓
fetch + SSE 流式读取
  ↓
DOM 渲染、保存消息、统计 token
  ↓
批改模式解析错点、下课小结生成闪卡
```

### 8.2 已实现能力

- 服务商和模型预设在 `PROV`，支持智谱、火山、DeepSeek、硅基流动、百炼、OpenRouter 和自定义 OpenAI 兼容地址，见 `index.html:1881-1889`。
- 代理模式固定向代理传递代理地址、邀请码、固定模型和固定上游配置，不发送用户自己的 API Key，见 `index.html:4490-4535`。
- `sysMsg` 把人格、教学规则、节奏、模式、教材依据和课堂偏好拼接为单个 system prompt，见 `index.html:4434-4485`。
- 上下文只发送当前学习节消息，减少跨节串话，见 `index.html:4505-4510`。
- 流式输出可取消，切课时结果写回原课程，见 `index.html:4515-4595`。

### 8.3 当前教学边界

- 模式和导师主要是提示词层的行为约束，没有独立的教学状态机。
- `grade` 只能从模型回复末尾解析“错点清单”，见 `index.html:5137-5165`，未形成可靠的评分证据对象。
- `lessonClose` 要求模型生成“今天学会了/还不太扎实/下次从哪接”，但结果仍是普通消息，见 `index.html:5020-5032`。
- `PR` 的“已掌握”可由用户手动选择，不能证明真正掌握。
- 没有独立的知识点、错误类型历史、作答尝试、复述结果或跨会话教学策略记录。
- 因此当前 AI 有教学引导风格，但尚不具备可验证的结构化自适应教学闭环。

## 9. 备份和验证系统

### 9.1 V2 导出

`full-data-export.js` 的主要流程如下：

1. `readStorage` 在 `full-data-export.js:183-242` 按白名单读取 localStorage，识别未知 `gx.*` 键、损坏 JSON 和凭证字段。
2. `readStore` 在 `full-data-export.js:244-293` 读取 `gxbook.ch` 和 `gxvid.vid` 的全部记录，数据库或 objectStore 不存在时标记 missing，不主动创建缺失数据库。
3. `checkedRows` 校验教材章节和网课记录形状。
4. `countData` 在 `full-data-export.js:312-360` 重新计算教材、章节、学习节、消息、错题、闪卡、群聊、网课合集和附件数量。
5. `collect` 在 `full-data-export.js:381-410` 读取三类存储，检查协调版本，返回 coverage、data、counts 和可疑凭证状态。
6. `prepareFile` 在 `full-data-export.js:412-432` 生成 `formatVersion: 2`、`dataSchemaVersion: 1`、`dataHash`、`manifestHash` 和 UTF-8 JSON。
7. 下载前再次检查协调状态，变化、pending 或失败状态会废弃预览，不生成被标记为一致的文件，见 `full-data-export.js:525` 之后。

导出排除 API Key、邀请码、代理凭证和连接密钥。保留服务商与模型偏好。原始 PDF/EPUB 和视频源文件没有持久化，导出只能包含已解析的章节正文、已保存的网课 JSON 和图片 data URI。

### 9.2 V2 验证

`backup-validator.js` 不访问浏览器存储，不执行写入：

- `validateChapters` 校验章节 `id/file/title/txt`、重复 ID 和 `id` 与文件名的关系，见 `backup-validator.js:224-250`。
- `validateVideos` 校验合集 ID、课时数组和课时字段，见 `backup-validator.js:252-283`。
- `parseImage` 校验 MIME、Base64 padding、单文件和总附件大小，见 `backup-validator.js:285-322`。
- `validateReferences` 检查学习节、进度、上下文、消息、闪卡、网课位置和图片引用，见 `backup-validator.js:365-470`。
- `recomputeCounts` 重算 counts，不能只相信备份自报数量，见 `backup-validator.js:324-363`。
- `parseV1` 只解析 localStorage 范围，教材和网课标记为未包含，并返回不支持恢复警告，见 `backup-validator.js:510-559`。
- `parseV2` 验证格式、coverage、counts、canonical JSON、双哈希、重复 ID、悬空引用、凭证和大小，见 `backup-validator.js:561-668`。
- `fullReplacementEligible` 只有三个存储区域 complete、没有 unresolved、没有 errors 时才为 true。这个结果是验证资格，不是已实现恢复。

### 9.3 当前恢复边界

当前旧版恢复入口位于 `index.html:5860-5943`。它会识别 V1 并明确拒绝，也会拒绝完整 V2 文件。没有分阶段恢复、自动备份、恢复日志、跨存储回滚或恢复启动闸门。因此当前 V1 具备导出和验证能力，尚不具备 V2 完整恢复能力。

## 10. 已发现的数据风险

### 高风险

1. **稳定 ID 不完整**：章节 ID 依赖文件名和标题出现顺序，网课课时位置依赖数组索引，消息依赖数组位置。文件重命名、章节重排或网课更新可能产生悬空引用。
2. **跨存储非原子**：教材、网课和 localStorage 分属三个存储区域，导入、删除、课程切换和未来恢复无法依赖单一事务保证一致。
3. **学习掌握状态缺少证据**：章节 `PR` 的 0/1/2 与错题卡毕业状态不能代表知识点掌握，当前没有结构化作答记录。
4. **恢复能力缺失**：完整 V2 文件目前只能导出和验证，用户不能通过现有入口恢复。
5. **前端凭证风险**：BYOK Key 和代理邀请码存在浏览器 localStorage，代理仍是公开前端可调用的外部接口，成本和滥用控制不在当前前端架构内。

### 中风险

1. **动态键耦合**：课程、学习节和群聊 ID 嵌入键名，迁移、重命名和白名单维护容易遗漏。
2. **重复数据**：`gx.chat` 是当前群聊镜像，日志另存 `gx.chat.log.<id>`；旧 `gx.msgs`、分册消息和包课程消息也可能在迁移期间并存。
3. **配置与用户数据混合**：API 偏好、导师覆盖、课程数据、同步元数据都在 `gx.*` 键空间，但敏感字段和备份字段需要不同处理。
4. **缺少独立笔记实体**：导出笔记是按消息临时生成的 Markdown，不能记录结构化笔记、来源章节或修改历史。
5. **统计指标偏离教学目标**：当前统计主要是 token、消息和复习次数，无法直接衡量理解、迁移和长期记忆。
6. **ID 生成缺少显式冲突检查**：学习节、聊天会话和闪卡 ID 都是时间加随机串，理论上存在碰撞风险。

### 低风险或待确认

1. PWA 有 manifest 和移动端布局，但 service worker 离线能力未在源码中确认。
2. 外部 CDN、浏览器 Speech API 和图片 data URI 的兼容性依赖运行环境。
3. README、测试和源码对部分旧恢复入口的描述存在历史差异，需单独文档同步。
4. 没有真实用户存储样本，无法确认历史键和损坏记录在实际用户群中的比例。

## 11. 可复用、需重构和建议暂缓的模块

### 11.1 值得复用

- `LS.g/LS.s` 的基础 JSON 读写约定，可以作为兼容旧存储的底层适配，但不应继续让业务模块直接拼接键名。
- `GX_SYNC` 的失败关闭和 pending/revision 检测思想，可继续用于导出一致性边界，但不能宣称跨存储原子性。
- `IDB`/`VDB` 的事务封装、超时和错误提示，可抽成独立仓储层。
- `parseFile`、教材包检查、章节正文过滤和手动导入事务逻辑，已被测试覆盖，适合作为教材仓储的旧数据适配入口。
- `ask` 中的 BYOK/代理分支、SSE 读取、AbortController 和错误归一化，适合作为 AI 传输层的行为基线。
- `sysMsg` 的人格、模式、节奏和课堂偏好分层，可以作为提示词编排的现有兼容入口。
- 闪卡 Leitner 调度和错题卡合并逻辑可以作为复习功能的现有实现，但需要补充稳定来源和知识点引用。
- `full-data-export.js` 的白名单、coverage、counts、canonical JSON 和双哈希机制应保留。
- `backup-validator.js` 的纯数据验证边界和 `fullReplacementEligible` 判断应保留，不能把它误用成恢复运行时。

### 11.2 需要重构

- 将 `index.html` 中的 AI 请求、存储、教材、课程、群聊、网课和渲染逻辑拆成可测试模块，先做无行为变化的边界抽取。
- 为课程、章节、学习节、消息、卡片和网课引用增加显式的数据访问边界，逐步减少动态键名和数组位置依赖。
- 将章节级进度与可追溯的作答、错误、复述和复习证据分开，当前不直接改旧数据含义。
- 统一迁移入口，明确旧键保留、归档、删除和读回确认，避免各功能自带一套迁移逻辑。
- 让导出白名单和验证器与新增持久化字段的开发流程绑定，避免出现“功能已上线但备份未知”的状态。
- 把服务配置和凭证隔离，继续保持备份不包含 Key、邀请码和连接密钥。

### 11.3 建议暂缓

以下模块已有 V1 代码，但不应阻塞首个高中数学学习闭环：

- 群聊的多角色扩展和复杂成员管理。
- 网课合集扩展、课时分析和更复杂的续看能力。
- 语音、拍题和附件能力的跨浏览器增强。
- 宠物、世界设定和其他装饰层。当前源码未确认有独立持久化实现。
- 账号、云同步和服务端恢复。当前项目仍是 origin 绑定的本地应用。
- 书城中 `soon` 状态的未完成内容，避免把元数据卡片当作可用课程。

## 12. 重点问题直接回答

1. **真正独立的数据实体**：按本报告口径有 18 类，真正具有独立稳定存储边界的主要是教材章节、网课合集、学习节名册和群聊会话，其余多为 localStorage JSON 聚合记录或配置。
2. **耦合在 localStorage JSON 中的数据**：课程消息、进度、上下文、学习节、闪卡、群聊、偏好、导师覆盖、统计、头像和网课位置都依赖 JSON 字符串和动态键。
3. **缺少稳定 ID 的数据**：课堂消息、群聊消息、网课课时、章节进度条目和上下文选择没有独立 ID。章节有 ID，但 ID 依赖文件名和分段顺序。
4. **依赖文件名或数组顺序的关联**：章节 ID、包归属、课程键、网课课时位置和上下文 `合集 ID#索引` 都依赖这些约定。
5. **不适合自然支持多学段多学科的结构**：课程键和 `PACKS` 可以把不同教材并列展示，但没有教育阶段、年级、学科或知识点字段。AI 提示词也没有结构化学科适配边界。
6. **是否有独立学习证据**：没有。当前证据主要停留在消息文本、错题卡、闪卡档位、章节手动状态和 token 统计。
7. **是否有真正知识掌握状态**：没有。`PR[id]===2` 是章节级手动状态，闪卡毕业是复习卡调度状态，两者都不是知识点掌握模型。
8. **值得复用的模块**：教材解析和事务导入、AI SSE/取消、提示词编排、学习节隔离、闪卡调度、导出器和验证器。
9. **需要重构的模块**：单文件入口、动态键存储、课程与章节关联、AI 请求与教学流程耦合、进度与证据、迁移入口。
10. **不值得迁移到 V2 初期的模块**：群聊扩展、网课扩展、宠物世界设定、复杂 PWA 离线、账号同步和商业化相关能力。已有用户数据仍需通过备份策略保留。

## 13. 测试和验证资产

- `tests/run_all.js` 会扫描 `tests/test_*.js` 和 `smoke.js`，当前测试文件覆盖课堂、教材、课程、学习节、闪卡、群聊、网课、代理、部署配置、备份白名单和备份验证。
- `tests/browser_manual_import.cjs` 和 `tests/browser_full_data_export.cjs` 使用 Chromium 原生 IndexedDB，覆盖教材导入事务和完整导出。
- `tests/test_backup_whitelist_audit.js` 静态审计 `LS.g`、`LS.s`、直接 localStorage、动态 `gx.*` 和 IndexedDB store。
- `tests/test_backup_validator.js` 覆盖 V1/V2 解析、双哈希、counts、coverage、引用、附件、凭证和大小限制。
- 本次调查未运行测试。报告只记录现有测试入口和源码结构。

## 14. 尚未确认事项

1. 真实用户 localStorage 中是否存在白名单之外的大量历史键，源码无法给出数量。
2. 真实用户教材章节是否发生文件重命名、重复文件名或同名章节冲突，源码和静态测试无法代表全部历史数据。
3. 真实部署环境中外部 CDN、代理地址、浏览器 Speech API 和 HTTPS 配置的可用性。
4. `gx.sync.*` 在旧版本标签页继续写入时的完整追踪能力，当前只知道新版本写入会标记，旧页面无法被可靠拦截。
5. V2 恢复运行时的隔离存储、恢复日志、启动闸门、分阶段写入和回滚方案尚未实现，也未在本调查中设计。

## 15. 证据索引

| 主题 | 文件和位置 |
|---|---|
| localStorage、跨标签页协调、教材 IDB | `index.html:1721-1877` |
| 服务配置和 AI 供应商 | `index.html:1881-2010` |
| 导师人格和运行时状态 | `index.html:2010-2115` |
| 教材包、书城和资源检查 | `index.html:2123-2336`、`index.html:3248-3410` |
| 课程、学习节和迁移 | `index.html:2346-2670` |
| 章节进度和上下文 | `index.html:3740-3787` |
| 网课数据库和播放位置 | `index.html:3790-4010` |
| AI prompt 和请求 | `index.html:4434-4595` |
| 群聊 | `index.html:4605-4900` |
| 朗读、语音输入、下课小结 | `index.html:4943-5037` |
| 闪卡、错题、复习 | `index.html:5069-5230` |
| 设置、头像、偏好、笔记导出 | `index.html:5260-5730` |
| 旧版导出入口和当前恢复边界 | `index.html:5860-5943` |
| 完整 V2 导出 | `full-data-export.js:5-575` |
| V1/V2 验证器 | `backup-validator.js:8-730` |
| 测试总入口和覆盖范围 | `tests/run_all.js`、`README.md:218-256` |

