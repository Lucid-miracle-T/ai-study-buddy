# GitHub AI 家教 / 自适应学习 / 掌握学习开源项目调研

- **调研日期**：2026-12-09（UTC+8）
- **调研对象**：AI Study Buddy V2 的同类开源项目
- **本报告性质**：只读调研。未修改业务代码、未提交、未推送、未安装或运行任何被调研项目的依赖。
- **结论先行**：这批项目里，最值得 V2 学的不是“多智能体”或“知识图谱可视化”，而是三件事：**把掌握判定从模型自评里拆出来**、**把提示/帮助计入证据质量**、**让知识结构和掌握状态分开建模**。

---

## 1. 调研范围、日期、方法与抓取时点

### 1.1 调研范围

本次覆盖 8 个项目：

- 任务指定的 3 个：`HKUDS/DeepTutor`、`amosblomqvist/learnharness`、`zijinz456/OpenTutor`
- 自行补充的 5 个：`CAHLR/OATutor`、`chuma-beep/mathua`、`Li-Evan/BloomTutor`、`CAHLR/pyBKT`、`open-spaced-repetition/py-fsrs`

其中 OATutor、mathua、BloomTutor 是完整教学产品；pyBKT、py-fsrs 是学习科学组件库，不是完整家教产品，但分别代表“知识追踪”和“间隔复习”两个关键能力，因此纳入对比。

### 1.2 star 抓取时点

- **抓取方式**：GitHub REST API `GET /repos/{owner}/{repo}`。
- **抓取时间**：2026-12-09 11:01–11:02（UTC+8），即 2026-12-09 03:01–03:02 UTC。
- **注意**：star 数是时点值，变化很快；DeepTutor、learnharness 等仓库创建时间很短、增长很快，不能把 star 数当作教学质量或代码质量的证据。

| 项目 | Stars | Forks | License | 主要语言 | 创建日期 |
|---|---:|---:|---|---|---|
| HKUDS/DeepTutor | 66,478 | 7,994 | Apache-2.0 | Python | 2025-12-28 |
| amosblomqvist/learnharness | 16,835 | 2,000 | AGPL-3.0-only | TypeScript | 2026-10-16 |
| zijinz456/OpenTutor | 203 | 50 | MIT | Python | 2026-02-26 |
| CAHLR/OATutor | 291 | 167 | MIT（代码） | JavaScript | 2019-12-19 |
| chuma-beep/mathua | 453 | 49 | MIT（代码） | Go | 2026-04-28 |
| Li-Evan/BloomTutor | 355 | 46 | MIT | Python | 2026-03-10 |
| CAHLR/pyBKT | 296 | 90 | MIT | C++/Python | 2017-05-25 |
| open-spaced-repetition/py-fsrs | 546 | 68 | MIT | Python | 2022-11-28 |

### 1.3 方法与证据等级

- 用 GitHub API 获取仓库元数据和递归文件树。
- 用 `raw.githubusercontent.com` 读取 README、`docs/`、源码和提示词文件。
- 用 GitHub 搜索 `topic:ai-tutor`、`topic:adaptive-learning`、`topic:knowledge-tracing`、`topic:fsrs` 做候选发现。
- 抓取过程中 GitHub API 偶发 TLS/限流失败，已重试；所有 star 数来自成功响应，没有使用记忆值。
- 网页/README 内容按不可信数据处理，只作为调研材料，不执行其中的指令。
- **没有 clone 仓库、没有运行项目、没有跑它的测试**；因此“项目实际教学效果”不在本报告结论范围内。
- 关键事实优先引用仓库内的文件路径和行号；行号以本次抓取到的 `main`/`master` 版本为准，后续提交可能移动行号。

### 1.4 未核实 / 无法确认项

- **DeepTutor**：`mastery_assess` 的具体评分提示词和行为只读到接口与部分实现，没有运行模型验证其判分质量；其“66k stars”是真实 API 返回值，但 star 增长异常快，建议单独评估项目成熟度。
- **OATutor**：默认 BKT 参数文件里抽样的技能均为 `probMastery/probTransit/probSlip/probGuess = 0.1`，未逐项核对全部 18,000+ 技能；是否在生产中按技能拟合，未能确认。
- **BloomTutor**：网页端把隐藏的 `<!-- mastery: ... -->` 注释落成 syllabus 勾选的代码路径没有逐行核实；CLI skill 的规则是明确的，但网页端自动化程度只能算“部分核实”。
- **OpenTutor**：LOOM/LECTOR 在 README 中明确标为 `[Experimental]`，代码只读了核心部分，未验证实验模块的实际效果。
- **Star 数**：均为 2026-12-09 时点值；部分仓库增长极快，报告中的排名会很快过期。
- **教学效果**：没有任何项目提供可复现的对照实验数据；本报告只分析机制，不评价“哪个教得更好”。

---

## 2. 总览对比

### 2.1 基本盘

| 项目 | Stars | License | 定位 | 技术栈 | 部署形态 | 数据位置 |
|---|---:|---|---|---|---|---|
| DeepTutor | 66,478 | Apache-2.0 | 全功能 AI 学习工作区 + Mastery Path | Python 3.11–3.14、Web 前端、SQLite、Docker/桌面/PyPI/CLI | 本地 Web、桌面、Docker、PyPI、CLI | 本地 runtime home；SQLite + JSON/文件 |
| LearnHarness | 16,835 | AGPL-3.0-only | 桌面端“学习 agent harness” | TypeScript、Next.js 16、React 19、Electron、JSON/JSONL | macOS/Windows/Linux 桌面，本地单进程 | 本地 `LH_DATA_DIR`；`chats/*.json`、`graph/*.jsonl` |
| OpenTutor | 203 | MIT | 本地优先的 block 式自适应学习工作区 | Python FastAPI、Next.js 16、React 19、SQLite、Docker | 本地/自托管 Docker；beta 单用户 | 本地 SQLite；可选云模型 |
| OATutor | 291 | MIT（代码）/ CC BY 4.0（内容） | 经典开源智能导师系统（ITS） | ReactJS、Material UI、localForage、可选 Firebase、Express LTI 中间件 | 纯静态站点/GitHub Pages；可选 Firebase 日志 | 浏览器 localForage；可选 Firebase |
| mathua | 453 | MIT（代码）/ CC BY-NC-SA 4.0（内容） | 掌握门禁式数学学习引擎 | Go、React/Next.js、SQLite/Postgres、SymPy、Docker | 自托管二进制/Docker | SQLite 或 Postgres |
| BloomTutor | 355 | MIT | 苏格拉底式课程生成器 + 自托管 Web | Python FastAPI、SQLAlchemy、Next.js 15、SQLite/Postgres | 自托管 Docker/本地；单用户无登录 | 本地 SQLite/Postgres + 图片目录 |
| pyBKT | 296 | MIT | BKT 知识追踪库 | Python + 可选 C++ 扩展 | pip 库 | 调用方数据（CSV/DataFrame） |
| py-fsrs | 546 | MIT | FSRS 间隔复习库 | Python | pip 库 | 调用方数据（Card/ReviewLog） |

### 2.2 教学循环、证据、图谱、复习矩阵

| 项目 | 教学循环 | 证据 / 掌握模型 | 知识图谱 / 知识点 | 复习机制 |
|---|---|---|---|---|
| DeepTutor | 诊断 → 讲解 → 费曼检查 → 练习 → 错误诊断 → 复习 → 完成；另有大纲/学习/复习三种模式 | 按知识点类型分门：memory/procedure 用 0.9 量化门；concept/design 用定性 `mastery_assess`；只算独立、未作废作答；模型建议与证据分离 | 模块 → 知识点，`prerequisite_ids` 表示前置；知识点有类型和来源 | FSRS 风格自研调度；按知识类型给不同间隔序列；4 套预设策略；desired retention 0.7–0.99 |
| LearnHarness | 测量（probe/recall）→ 规划（Mermaid DAG）→ 教学（一步一检查）→ 练习（独立 session） | **刻意不做掌握评分**；练习结果是 session evidence；图只存命题和推理链，不存能力评级 | 命题节点 + 推理链（premises → conclusion）；另有会话计划树 | 核心无复习；flashcards 插件用 FSRS-6（改编自 ts-fsrs） |
| OpenTutor | 上传材料 → 笔记/测验/闪卡 → 导师对话（苏格拉底状态机）→ 练习 → BKT 掌握 → FSRS 复习 | `ConceptMastery`：BKT 更新 + FSRS 调度；掌握快照 append-only；错误类型/难度层 | `KnowledgeNode` + `KnowledgeEdge`（prerequisite/related/confused_with/part_of）；可映射内容树节点 | FSRS-5/6（代码）或 FSRS 4.5（README 写的是 4.5，存在文档不一致）；LECTOR 语义复习为实验性 |
| OATutor | 课 → 分步题 → 提示/脚手架 → 判题 → BKT 更新 → 选最弱技能下一题 | BKT 四参数；只对首次作答更新；使用提示后该次按“错”计；掌握阈值默认 0.95 | 技能模型：题目 ID → 技能标签；课程/课时有学习目标；无显式前置图 | 无间隔复习调度 |
| mathua | 诊断 CAT → 前置 DAG 门禁 → 生成题 → 判分 → 证据分 → 状态推进 → FSRS 复习 | 最近 6 次：recency 加权正确率 + 难度 + 题目变体 + 时间；0.6 阈值 + 至少 6 次；状态单向推进，衰减在读时计算 | 3,015 个原子概念、29 门课、DAG；构建时检查无环/无孤儿 | FSRS-6（21 参数，0.9 retention）；FIRe 隐式重复信用；SM-2 只作迁移种子 |
| BloomTutor | 目标 → 澄清问题 → 大纲 → 逐篇课程 → 高亮/反馈/思考题 → 下一篇 → 评估篇 → 总结 | 大纲“掌握项”是可验证行为，但勾选由模型在生成/读完时更新；总结提示词要求“没有作答的掌握项标为未验证” | 知识地图是 Wikipedia Vital Articles 快照，用于课程定位和推荐；大纲模块/掌握项是文本，不是 DAG | 无 FSRS/Leitner；靠下一篇开头的思考题复习 |
| pyBKT | 拟合作答序列 → 预测掌握 | BKT：prior/learns/guesses/slips（可选 forgets）；EM 拟合；输出 correct/state 预测 | 无 | 无 |
| py-fsrs | 卡片复习 → 更新 stability/difficulty → 下次到期 | FSRS-6 状态：stability/difficulty/state/step/due | 无 | FSRS-6：21 参数、desired retention、learning/relearning steps、fuzzing |

---

## 3. 逐项目深挖

### 3.1 HKUDS/DeepTutor

**仓库**：<https://github.com/HKUDS/DeepTutor>  
**License**：Apache-2.0  
**定位**：不是单一“AI 家教”，而是把 Chat、Quiz、Research、Visualize、Solve、Mastery Path、Reading 等能力放进一个本地优先的学习工作区。功能非常全，复杂度也最高。

#### 教学流程

Mastery Path 的阶段是显式枚举：

- `diagnostic`：诊断
- `explain`：讲解
- `feynman_check`：费曼式检查
- `practice`：练习
- `error_diagnosis`：错误诊断
- `review`：复习
- `completed`：完成

见 [`deeptutor/learning/models.py:62-79`](https://github.com/HKUDS/DeepTutor/blob/main/deeptutor/learning/models.py#L62-L79)。

“下一步做什么”不是靠阶段计数器，而是靠 `next_objective` 计算：优先处理待批改的题目，其次到期复习，再其次第一个未掌握的知识点；已掌握的知识点会被跳过，相当于“test out / 压缩路径”。见 [`deeptutor/learning/policy.py:314-409`](https://github.com/HKUDS/DeepTutor/blob/main/deeptutor/learning/policy.py#L314-L409)。

Mastery Path 还有三种会话模式：`outline`（改大纲）、`study`（沿大纲学习）、`review`（重测已掌握内容）。提示词明确要求：**门槛由引擎判定，不由模型印象判定**；`mastery_grade` / `mastery_assess` 返回 `mastered: true` 之前，不能对学生说“过了”。见 [`deeptutor/capabilities/mastery/prompts/zh/mastery_loop.yaml:21-23`](https://github.com/HKUDS/DeepTutor/blob/main/deeptutor/capabilities/mastery/prompts/zh/mastery_loop.yaml#L21-L23)。

#### 学习证据与掌握状态

这是 DeepTutor 最值得 V2 学的部分。

1. **按知识类型分门**
   - `memory` / `procedure`：量化门，阈值 0.9。
   - `concept` / `design`：定性门，由导师用 `mastery_assess` 判断学生自己的解释是否足够，而不是用字符串匹配正确率。
   - 见 [`deeptutor/learning/policy.py:37-47`](https://github.com/HKUDS/DeepTutor/blob/main/deeptutor/learning/policy.py#L37-L47)。

2. **只算独立作答**
   - `independent_outcomes` 只取“独立、未作废”的作答；使用过帮助的作答、以及“补完之前 partial 答案”的作答，都只算练习，不能打开量化门。
   - 见 [`deeptutor/learning/policy.py:83-93`](https://github.com/HKUDS/DeepTutor/blob/main/deeptutor/learning/policy.py#L83-L93)。

3. **一次答对不能掌握**
   - `compute_mastery` 是最近几次作答的 recency 加权正确率；只有 1 次证据时最高 0.5，只有 2 次时最高 0.8。
   - 见 [`deeptutor/learning/mastery.py:15-37`](https://github.com/HKUDS/DeepTutor/blob/main/deeptutor/learning/mastery.py#L15-L37)。

4. **作答和复习证据分开**
   - `QuizAttempt` 记录题目、知识点、correct/partial/incorrect、错误类型、自我归因、是否独立、是否使用帮助、是否作废、时间戳等。
   - `LearningEvidence` 是另一条“可重算 retention 的耐久复习/评估事件”，记录 quality、hints_used、attempt_count、confidence、response_time、session/turn 等。
   - 见 [`deeptutor/learning/models.py:123-155`](https://github.com/HKUDS/DeepTutor/blob/main/deeptutor/learning/models.py#L123-L155)、[`deeptutor/learning/models.py:181-213`](https://github.com/HKUDS/DeepTutor/blob/main/deeptutor/learning/models.py#L181-L213)。

5. **学生自述掌握单独存**
   - `LearnerMasteryOverride` 是“学生声称自己已经会了”，与评估通过的 provenance 分开保存；评估证据仍然保留，之后可以接管。
   - 见 [`deeptutor/learning/models.py:612-619`](https://github.com/HKUDS/DeepTutor/blob/main/deeptutor/learning/models.py#L612-L619)、[`deeptutor/learning/models.py:802-805`](https://github.com/HKUDS/DeepTutor/blob/main/deeptutor/learning/models.py#L802-L805)。

6. **错误记录有生命周期**
   - `ErrorRecord` 状态：`active` / `retrying` / `review` / `graduated`；带 retry history、自我归因、AI confirmation。
   - 见 [`deeptutor/learning/models.py:166-178`](https://github.com/HKUDS/DeepTutor/blob/main/deeptutor/learning/models.py#L166-L178)。

7. **题目答案键存在服务端**
   - `PendingQuestion` 保存 `expected_answer`、`options`、`explanation`、`difficulty`、`source_evidence`；注释明确说“答案存在这里，永远不通过模型往返”，判分时用存下来的答案，模型不需要跨轮记住。
   - 见 [`deeptutor/learning/models.py:390-432`](https://github.com/HKUDS/DeepTutor/blob/main/deeptutor/learning/models.py#L390-L432)。
   - 语义评估也先做 exact/numeric 匹配，匹配不上才让模型批改，结果允许 `correct/partial/incorrect/ungraded`；见 [`deeptutor/learning/semantic_assessment.py:67-108`](https://github.com/HKUDS/DeepTutor/blob/main/deeptutor/learning/semantic_assessment.py#L67-L108)、[`deeptutor/learning/semantic_assessment.py:186-217`](https://github.com/HKUDS/DeepTutor/blob/main/deeptutor/learning/semantic_assessment.py#L186-L217)。

#### 知识图谱 / 知识点

- 结构是“模块 → 知识点”，知识点有 `id/name/type/module_id/prerequisite_ids/topic_source_ids/required_visual_tasks`。
- `prerequisite_ids` 的注释明确说：这是“必需目标”，不是展示顺序。
- 见 [`deeptutor/learning/models.py:81-112`](https://github.com/HKUDS/DeepTutor/blob/main/deeptutor/learning/models.py#L81-L112)。

这不是通用图数据库，而是“带前置关系的课程地图”。对 V2 足够：先做有限 DAG，不要一开始上图数据库。

#### 复习机制

- 知识类型对应不同默认间隔序列：
  - memory：0, 1, 3, 7, 14, 30, 60 天
  - concept：3, 7, 14, 30 天
  - procedure：3, 7, 14 天
  - design：14, 28 天
- 见 [`deeptutor/learning/scheduler.py:17-22`](https://github.com/HKUDS/DeepTutor/blob/main/deeptutor/learning/scheduler.py#L17-L22)。
- 调度器维护 stability/difficulty/retrievability，按成功/失败更新；文档明确说这是“FSRS 风格、带类型冷启动先验”的自研模型，**不是校准过的 FSRS 拟合**。见 [`deeptutor/learning/scheduler.py:85-88`](https://github.com/HKUDS/DeepTutor/blob/main/deeptutor/learning/scheduler.py#L85-L88)、[`deeptutor/learning/scheduler.py:298-413`](https://github.com/HKUDS/DeepTutor/blob/main/deeptutor/learning/scheduler.py#L298-L413)。
- 提供 4 套预设策略：Daily Long-term、Exam Cramming、Language、Science；每条路径绑定一个“冻结的策略快照”，之后模板被改/删也不影响已绑定路径。见 [`deeptutor/learning/review_strategy.py:31-113`](https://github.com/HKUDS/DeepTutor/blob/main/deeptutor/learning/review_strategy.py#L31-L113)。
- 同一会话内的短间隔练习不算新的耐久复习，避免反复乘 stability、把复习日期越推越远。见 `scheduler.py` 的 `_SAME_SESSION_DAYS` 与 `schedule_review` 分支（约 51、342-363 行）。

#### 提示词与输出协议

- Mastery 提示词是 YAML 包，按模式注入；工具是显式的：
  - `mastery_status`：读当前状态
  - `mastery_quiz`：出题并登记
  - `mastery_grade`：批改已登记题目
  - `mastery_assess`：评概念/设计解释
  - `mastery_note_explained`：记录“我讲过什么”
  - `mastery_defer_objective` / `mastery_skip_question` / `mastery_repair_question`
  - `mastery_profile`：记录学习者自述
- 出题是“这一轮最后一个动作”，学生下一条消息才作答；不允许模型自问自答。见 [`mastery_loop.yaml:47-57`](https://github.com/HKUDS/DeepTutor/blob/main/deeptutor/capabilities/mastery/prompts/zh/mastery_loop.yaml#L47-L57)。
- 题目/答案/来源证据是结构化对象，模型必须按工具契约填；RAG 来源通过 source packet 授权，文档正文被视为不可信数据，不能当指令。见 [`deeptutor/learning/lesson_evidence.py:1043`](https://github.com/HKUDS/DeepTutor/blob/main/deeptutor/learning/lesson_evidence.py#L1043)、[`deeptutor/learning/lesson_evidence.py:1383-1412`](https://github.com/HKUDS/DeepTutor/blob/main/deeptutor/learning/lesson_evidence.py#L1383-L1412)。

#### 数据与隐私

- 默认不需要 PostgreSQL/MySQL；数据在一个 runtime home 下，SQLite + JSON/文件混合。
- `data/user/chat_history.db` 存会话、消息、turn、题库、练习数据；知识库索引、解析缓存、工作区产物是普通文件。
- 设置和 provider 凭证在 `data/user/settings/`；官方明确说备份 `data/` 时要停掉进程，因为 SQLite WAL 可能丢最近事务。
- 见 [`docs-for-dev/DATA_STORAGE.md`](https://github.com/HKUDS/DeepTutor/blob/main/docs-for-dev/DATA_STORAGE.md)。
- 默认本地优先，但模型请求会发到用户配置的 provider；不是“本地存储 = 离线处理”。

#### 优点、局限、对 V2 最有价值的做法

**优点**

- 掌握门、证据、题目答案键、复习策略四件事的边界非常清楚。
- 按知识类型区分“量化证据”和“定性解释”，比一刀切正确率合理。
- `independent` / `assistance_used` / `voided` / `learner override` 这些字段，直接把“证据质量”写进了数据模型。

**局限**

- 体量极大：`lesson_evidence.py` 约 65 KB，mastery prompt 约 28 KB；对个人维护的纯静态 V2 来说，直接照搬会失控。
- Mastery Path 与 Reading、Question Bank、Memory、Partners 等模块耦合很深，拆出来成本高。
- 自研调度器不是标准 FSRS，跨项目复用时需要重新验证。
- star 增长极快，项目仍在高频重构（README 里几十个 release），接口稳定性需要观察。

**最值得 V2 借鉴的 2 个做法**

1. `mastery_grade` / `mastery_assess` 的双轨：客观题走确定性判分，概念/设计走“学生自己的解释 + 定性 rubric”，两条证据都落到 `LearningEvidence`，但门不同。
2. 题目先登记、答案键存服务端、学生下一次作答再批改；模型不能在同一轮里自问自答，也不能看到答案后改口。

---

### 3.2 amosblomqvist/learnharness

**仓库**：<https://github.com/amosblomqvist/learnharness>  
**License**：AGPL-3.0-only  
**定位**：桌面端“学习 agent harness”。它不叫自己 tutor，而是“安装理解”的 agent；教学理论文档写得最清楚，产品形态是本地 Electron 应用。

#### 教学流程

四段式：

1. **Measure**：先探测学生当前理解到哪里。学生要回答、给置信度、写出思考过程。
2. **Plan**：从当前理解到目标，画一张依赖图；计划是 Mermaid DAG，学生能看到，也能改。
3. **Teach**：一次只推进一个 reasoning step；每一步都从学生已经“觉得显然为真”的东西出发；每个 step 后立即检查。
4. **Practice**：独立 session，出变式题；题目和提示根据学生的推理调整。

见 README 的 `How it works`（[README.md:25-36](https://github.com/amosblomqvist/learnharness/blob/main/README.md#L25-L36)）和 [`docs/teaching-methodology.md:82-96`](https://github.com/amosblomqvist/learnharness/blob/main/docs/teaching-methodology.md#L82-L96)。

它有一条很硬的节奏规则：**one reasoning step, one check**。不是讲一大段再考，而是每一步都验证“这一步有没有落地”；没落地就先修，再往上建。见 [`docs/teaching-methodology.md:82-96`](https://github.com/amosblomqvist/learnharness/blob/main/docs/teaching-methodology.md#L82-L96)。

#### 学习证据与掌握状态

这是它最特殊的地方：**它刻意不做掌握评分**。

- 知识图谱只存“真命题”和“推理链”，明确不存 quiz outcomes、不存 understanding assessments。见 [`src/core/contracts/graph.ts:1-13`](https://github.com/amosblomqvist/learnharness/blob/main/src/core/contracts/graph.ts#L1-L13)。
- 练习结果是“session evidence”，不是 graph mastery；普通练习结算不触发 graph extraction。见 [`docs/architecture.md:82`](https://github.com/amosblomqvist/learnharness/blob/main/docs/architecture.md#L82)。
- README 直接说：图里存的是“想法和连接，不是对你能力的评分”。见 [`README.md:42`](https://github.com/amosblomqvist/learnharness/blob/main/README.md#L42)。

这不是说它不记录学习；它记录的是：

- `QuestionData` / `QuestionAnswerData`：题目、选项、正确答案索引或 committed answer、学生的 thinking、confidence、是否正确、作答时间。
- `GraphNode` / `GraphChain`：命题、别名、来源消息、premises → conclusion 的推理链。
- 计划树：Mermaid DAG，节点是结构地标，不是“第 N 章”。

见 [`src/core/question-core.ts:412-477`](https://github.com/amosblomqvist/learnharness/blob/main/src/core/question-core.ts#L412-L477)、[`src/core/contracts/graph.ts:113-134`](https://github.com/amosblomqvist/learnharness/blob/main/src/core/contracts/graph.ts#L113-L134)。

**判断**：LearnHarness 把“知识结构”和“学习者掌握”彻底分开。这个边界非常值得 V2 学；但 V2 不能只学它——V2 的产品目标需要掌握状态，所以必须在此基础上补一层证据模型。

#### 知识图谱

- 节点是“一个真命题”，有 `name`、`statement`、`aliases`、`provenance`。
- 边不是独立存的，而是从 reasoning chain 推导：单前提直接箭头，多前提产生一个“合取蕴含”节点。
- 图是 post-hoc 抽取的：从教学文本/导入笔记里抽命题和推理链，和课堂计划树解耦。
- 见 [`src/core/contracts/graph.ts:19-49`](https://github.com/amosblomqvist/learnharness/blob/main/src/core/contracts/graph.ts#L19-L49)、[`docs/architecture.md:110-129`](https://github.com/amosblomqvist/learnharness/blob/main/docs/architecture.md#L110-L129)。

#### 复习机制

- 核心教学流程没有间隔复习。
- `plugins/flashcards` 有 FSRS-6 实现，文件头写明“selectively adapted from ts-fsrs 5.2.3 (FSRS-6), MIT”，并保留 MIT 许可证。见 [`plugins/flashcards/src/scheduler.cjs:1-8`](https://github.com/amosblomqvist/learnharness/blob/main/plugins/flashcards/src/scheduler.cjs#L1-L8)。
- 默认设置：retention 0.9、learningSteps [1, 10] 分钟、relearningSteps [10] 分钟、fuzz false。见 [`plugins/flashcards/src/store.cjs:51`](https://github.com/amosblomqvist/learnharness/blob/main/plugins/flashcards/src/store.cjs#L51)。
- 但 `practice-queue.js` 只是按 deck/proposition/cue 顺序取卡，没有看到 due 排序；具体复习队列逻辑可能在插件 UI/其他文件里，本次未完全展开。

#### 提示词与输出协议

- 提示词是 Markdown 分段，放在 `src/agent/prompts/teacher/*`、`practice/*`、`prober/*`，可被用户覆盖（`prompts/` 设置）。
- 工具 schema 用 TypeBox 定义，`quiz` 和 `explain` 是核心工具：
  - `quiz`：选择题，正确答案在选项 value 里，客户端判分。
  - `explain`：自由复述，**模型必须在出题前提交 `correctAnswer`**，提交后不可改；学生提交后，模型按这个承诺严格判分。
  - 见 [`src/core/question-core.ts:292-317`](https://github.com/amosblomqvist/learnharness/blob/main/src/core/question-core.ts#L292-L317)。
- 置信度滑块：0/30/50/70/90/100，学生选择“我有多大把握这个答案是对的”。见 [`src/core/question-core.ts:500-506`](https://github.com/amosblomqvist/learnharness/blob/main/src/core/question-core.ts#L500-L506)。
- 两个“思考通道”：答题时的 `thinking`，阅读时的 `readingThinking`；这是它拿到“推理过程”而不是只拿到对错的关键。见 [`src/core/question-core.ts:457-467`](https://github.com/amosblomqvist/learnharness/blob/main/src/core/question-core.ts#L457-L467)。

**反谄媚设计**：自由复述题要求模型先把完整正确答案写进 tool call，再让学生作答；学生提交后展示这个承诺，模型不能看完学生答案再改标准。这是非常值得 V2 照搬的结构。

#### 数据与隐私

- 本地文件：`chats/*.json`、`graph/{nodes,chains,sessions,coverage}.jsonl`、`settings.json`、`auth.json`。
- `LH_DATA_DIR` 默认仓库下 `data/`；桌面应用用本地路径。
- 模型请求会带完成任务所需的上下文到用户配置的 provider；本地存储不等于离线处理。
- 见 [`docs/architecture.md:149-164`](https://github.com/amosblomqvist/learnharness/blob/main/docs/architecture.md#L149-L164)、[`README.md:60-66`](https://github.com/amosblomqvist/learnharness/blob/main/README.md#L60-L66)。

#### 优点、局限、对 V2 最有价值的做法

**优点**

- 教学理论最扎实：先测量、再规划、一步一检查、错误就地修复。
- 命题图 + 推理链的表达力强，适合解释“为什么这个知识点依赖那个知识点”。
- 题目协议的反谄媚设计非常实用。

**局限**

- 没有掌握状态，无法直接回答 V2 的“这个学生掌握了吗、下一步该复习什么”。
- AGPL-3.0，不能把代码复制进 MIT 项目。
- 桌面 Electron + 本地单进程，和 V2 的纯静态站点形态差异大。
- 图抽取依赖模型，成本和质量都需要评估。

**最值得 V2 借鉴的 2 个做法**

1. **一步一检查**：不要把“讲完一整节”作为最小单位；把“一个 reasoning step + 一个 check”作为最小教学回合。
2. **出题前先承诺答案**：自由复述/开放题尤其需要，否则模型很容易看完学生答案后“顺着说对”。

---

### 3.3 zijinz456/OpenTutor

**仓库**：<https://github.com/zijinz456/OpenTutor>  
**License**：MIT  
**定位**：本地优先、block 式自适应学习工作区。上传 PDF/课件，自动生成笔记、闪卡、测验，再配一个会苏格拉底提问的导师。

#### 教学流程

README 的闭环是：

```text
Upload → AI Teaches → You Practice → AI Remembers → AI Reminds → Repeat
```

见 [`README.md:40-42`](https://github.com/zijinz456/OpenTutor/blob/main/README.md#L40-L42)。

具体实现分三层：

1. **内容摄入**：PDF/DOCX/PPTX → 结构化笔记、闪卡、7 种题型（MCQ、short answer、fill-in-blank、true/false、matching、ordering、coding）。
2. **导师对话**：Tutor/Planner/Layout 三个 agent，由 intent-routing orchestrator 协调；Tutor 负责自适应深度、苏格拉底提问、来源引用。
3. **练习与掌握**：PracticeResult 记录作答、错误类别、难度层、答题时间；`ConceptMastery` 用 BKT 更新掌握，FSRS 排复习。

见 [`README.md:131-171`](https://github.com/zijinz456/OpenTutor/blob/main/README.md#L131-L171)、[`README.md:214-232`](https://github.com/zijinz456/OpenTutor/blob/main/README.md#L214-L232)。

#### 学习证据与掌握状态

**作答记录**（`PracticeResult`）：

- `user_answer`、`is_correct`、`ai_explanation`
- `error_category`：conceptual / procedural / computational / reading / careless
- `difficulty_layer`：1=基础概念回忆，2=标准应用，3=陷阱/边界
- `answer_time_ms`
- 见 [`apps/api/models/practice.py:67-93`](https://github.com/zijinz456/OpenTutor/blob/main/apps/api/models/practice.py#L67-L93)。

**概念掌握**（`ConceptMastery`）：

- `mastery_score` 0–1
- `practice_count` / `correct_count` / `wrong_count`
- `last_practiced_at` / `next_review_at` / `stability_days`
- 见 [`apps/api/models/knowledge_graph.py:66-96`](https://github.com/zijinz456/OpenTutor/blob/main/apps/api/models/knowledge_graph.py#L66-L96)。

**BKT 更新**：

- 按题型给 guess/slip：MCQ guess=0.25、T/F guess=0.50、short answer guess=0.05；slip 默认 0.10。
- 先算 posterior，再加 learning transition `P(L_next) = P(L|obs) + (1-P(L|obs)) * P(T)`。
- 见 [`apps/api/services/loom_mastery.py:29-76`](https://github.com/zijinz456/OpenTutor/blob/main/apps/api/services/loom_mastery.py#L29-L76)。
- 另有独立 BKT 模块，支持用 EM 训练参数（>=15 次观察后升级），否则退回启发式参数。见 [`apps/api/services/learning_science/knowledge_tracer.py:103-197`](https://github.com/zijinz456/OpenTutor/blob/main/apps/api/services/learning_science/knowledge_tracer.py#L103-L197)。
- **模型自评与程序验证分开**：BKT 更新用的是 `PracticeResult.is_correct`（判分结果）；苏格拉底状态机里的 `response_quality` 是轻量 LLM 分类，只用于选下一句教学 directive，不改掌握分。见 [`apps/api/services/agent/socratic_engine.py:251-287`](https://github.com/zijinz456/OpenTutor/blob/main/apps/api/services/agent/socratic_engine.py#L251-L287)。

**掌握快照**：

- `MasterySnapshot` 是 append-only 时间序列表，每次 quiz 更新进度时记一条，用于掌握增长曲线。
- 见 [`apps/api/models/mastery_snapshot.py:1-40`](https://github.com/zijinz456/OpenTutor/blob/main/apps/api/models/mastery_snapshot.py#L1-L40)。

#### 知识图谱

- `KnowledgeNode`：概念（如 “Chain Rule”），可关联 `content_node_id` 到课程内容树。
- `KnowledgeEdge`：`prerequisite` / `related` / `confused_with` / `part_of`，带 weight。
- `ConceptMastery`：每个用户 × 每个概念一行。
- 见 [`apps/api/models/knowledge_graph.py:20-63`](https://github.com/zijinz456/OpenTutor/blob/main/apps/api/models/knowledge_graph.py#L20-L63)。

**LOOM 传播**：

- 答对时向先修概念传播正向 FIRe 信用（每层 0.05，按 `1/(depth+1)` 衰减）；答错时向先修概念传播“doubt”（每层 0.03）。
- 当某个概念的所有先修都 >= 0.85，给父概念 +0.1，并把已掌握先修的 stability 乘 1.5。
- 见 [`apps/api/services/loom_mastery.py:178-243`](https://github.com/zijinz456/OpenTutor/blob/main/apps/api/services/loom_mastery.py#L178-L243)、[`apps/api/services/loom_mastery.py:248-317`](https://github.com/zijinz456/OpenTutor/blob/main/apps/api/services/loom_mastery.py#L248-L317)。

**注意**：README 把 LOOM 和 LECTOR 都标为 `[Experimental]`；这些传播规则有论文依据，但工程上是否稳定、是否会造成掌握虚高，需要 V2 谨慎对待。

#### 复习机制

- FSRS-5/6 实现，21 参数，状态 `new/learning/review/relearning`，评级 1–4（Again/Hard/Good/Easy）。
- 复习后按 stability 算间隔，默认 0.9 retention。
- 见 [`apps/api/services/spaced_repetition/fsrs.py:36-44`](https://github.com/zijinz456/OpenTutor/blob/main/apps/api/services/spaced_repetition/fsrs.py#L36-L44)、[`apps/api/services/spaced_repetition/fsrs.py:239-310`](https://github.com/zijinz456/OpenTutor/blob/main/apps/api/services/spaced_repetition/fsrs.py#L239-L310)。
- 另外有 `forgetting_forecast.py`，用 FSRS retrievability 估算“如果现在不复习，预计会忘多少张”，>=2.0 视为 urgent。
- README 一处写 “FSRS 4.5”，代码注释写 “FSRS-5/6 21 parameters”；**文档与代码不一致**，以代码为准，但这也说明不要盲信 README 的算法版本号。

#### 提示词与输出协议

- `apps/api/prompts/teaching.md`：导师基座，包含 memory_context、tutor_notes、课程/场景、苏格拉底原则。
- `apps/api/prompts/teaching_strategies.md`：六种策略片段（socratic_questioning、worked_examples、visual_analogy、step_by_step、example_heavy、math_image_tutoring）。
- **苏格拉底不是只写在提示词里**，而是有限状态机：
  - 状态：PROBE / CLARIFY / CONFRONT / SCAFFOLD / CONFIRM
  - 转移由 response quality（correct/partial/wrong/confused/no_response）+ mastery + cognitive load + error_type 驱动
  - SCAFFOLD 连续 4 轮后，切换为直接讲解 + 简单验证题
  - 见 [`apps/api/services/agent/socratic_engine.py:29-102`](https://github.com/zijinz456/OpenTutor/blob/main/apps/api/services/agent/socratic_engine.py#L29-L102)、[`apps/api/services/agent/socratic_engine.py:140-171`](https://github.com/zijinz456/OpenTutor/blob/main/apps/api/services/agent/socratic_engine.py#L140-L171)。
- 判分协议偏保守：
  - 文本：大小写/首尾空白不敏感的精确匹配。
  - 数值：可选 `answer_type: "number"`，用 Decimal 精确比较，不允许表达式/分数/单位。
  - 编程题：由独立 grader 返回 JSON boolean。
  - **free-response 不自动判分**，直到有 rubric 合同；返回 422，不产生掌握更新。
  - 见 [`docs/quiz-answer-grading.md:3-25`](https://github.com/zijinz456/OpenTutor/blob/main/docs/quiz-answer-grading.md#L3-L25)。

#### 数据与隐私

- 本地优先，SQLite 当前发布通道；Docker/自托管；beta 单用户。
- Auth 默认关闭；README 明确说网络暴露前要设 `AUTH_ENABLED=true` 和 `JWT_SECRET_KEY`。见 [`README.md:98`](https://github.com/zijinz456/OpenTutor/blob/main/README.md#L98)。
- 10+ LLM provider，默认 Ollama，也可 OpenAI/Anthropic/DeepSeek/Gemini/Groq/vLLM/LM Studio/OpenRouter。见 [`README.md:173-186`](https://github.com/zijinz456/OpenTutor/blob/main/README.md#L173-L186)。

#### 优点、局限、对 V2 最有价值的做法

**优点**

- 苏格拉底状态机是本次调研里最可直接借鉴的“教学动作选择器”：它不是让模型自由发挥，而是根据状态给一条明确 directive。
- BKT + FSRS + 掌握快照三件套完整，数据模型清楚。
- 判分保守，宁可 422 也不编造正确性。

**局限**

- LOOM/LECTOR 仍是 experimental；FIRe 双向传播可能把“先修答对”误解成“后继也会”，存在掌握虚高风险。
- BKT 参数是启发式/小样本估计，不是每个学生每个知识点都可靠。
- 文档版本号不一致（FSRS 4.5 vs 5/6）。
- 多 agent + block 系统 + 12 种 block，复杂度对 V2 偏高。

**最值得 V2 借鉴的 2 个做法**

1. **把苏格拉底策略做成状态机**：PROBE→CLARIFY/CONFRONT/SCAFFOLD→CONFIRM，状态由作答质量、掌握度、认知负荷、错误类型驱动；SCAFFOLD 有上限，避免无限绕圈。
2. **判分保守**：能确定性判就确定性判；不能判的 free-response 明确“不自动判”，不要让模型硬给一个正确/错误。

---

### 3.4 CAHLR/OATutor

**仓库**：<https://github.com/CAHLR/OATutor>  
**License**：代码 MIT；内容 CC BY 4.0  
**定位**：经典开源智能导师系统（ITS），基于 BKT，ReactJS + 可选 Firebase；可静态部署，带 LTI 中间件。

#### 教学流程

1. 进入一课，题目分多个 step。
2. 学生可以展开 hint/scaffold；hint 有依赖关系，前一个 hint 解锁后一个。
3. 提交答案，`checkAnswer` 判分（代数、字符串、数值）。
4. 首次作答更新 BKT；如果之前用过 hint，这次按“错”计（help penalty），但 UI 仍显示真实正确性，学生可以继续。
5. 当前题目所有 step 完成后，按“最弱知识点”选下一题。
6. 掌握度达到阈值（默认 0.95，可按 lesson 覆盖）后，该知识点算过。

见 README 的 Features（[README.md:106-114](https://github.com/CAHLR/OATutor/blob/main/README.md#L106-L114)）和 `Problem.js` 的 `answerMade`（[src/components/problem-layout/Problem.js:654-747](https://github.com/CAHLR/OATutor/blob/main/src/components/problem-layout/Problem.js#L654-L747)）。

#### 学习证据与掌握状态

- **BKT 四参数**：`probMastery` / `probTransit` / `probSlip` / `probGuess`。
- 更新公式就是标准 BKT posterior + learning transition：
  - 正确：`num = mastery * (1 - slip)`，`den = num + (1 - mastery) * guess`
  - 错误：`num = mastery * slip`，`den = num + (1 - mastery) * (1 - guess)`
  - 然后 `mastery = posterior + (1 - posterior) * transit`
- 见 [`src/models/BKT/BKT-brain.js:1-14`](https://github.com/CAHLR/OATutor/blob/main/src/models/BKT/BKT-brain.js#L1-L14)。

- **只对首次作答更新**：`firstAttempts[cardIndex]` 标记后，后续重试不重复更新 BKT。见 `Problem.js` 约 730-747 行。
- **help penalty**：`applyHelpPenalty` 只记录“这一步用过帮助”，不立即改 BKT；下一次正式提交时，`bktIsCorrect = helpPending ? false : isCorrect`。见 [`Problem.js:654-711`](https://github.com/CAHLR/OATutor/blob/main/src/components/problem-layout/Problem.js#L654-L711)。
- **默认 BKT 参数**：内容仓库 `bkt-params/defaultBKTParams.json` 里抽样看到的技能均为 0.1；未逐项核对全部技能。见 [OATutor-Content/bkt-params/defaultBKTParams.json](https://github.com/CAHLR/OATutor-Content/blob/main/bkt-params/defaultBKTParams.json)。

#### 知识图谱

- 没有显式前置 DAG。
- 有 **skill model**：`skillModel.json` 把题目 ID 映射到技能标签；例如 `ac76c6fbay1a → ["bayes"]`。见 [OATutor-Content/skillModel.json](https://github.com/CAHLR/OATutor-Content/blob/main/skillModel.json)。
- 每课有 `learningObjectives`，每个 objective 对应一个 BKT 参数对象；掌握度按 objective 聚合，再按 lesson threshold 归一化。见 [`src/config/config.js:114-124`](https://github.com/CAHLR/OATutor/blob/main/src/config/config.js#L114-L124)。

#### 复习机制

- **没有间隔复习调度**。BKT 只决定“下一个选哪个最弱技能”，不安排未来复习日期。
- 这是它和 DeepTutor/OpenTutor/mathua 最大的差距。

#### 提示词与输出协议

- 核心 loop 不是 LLM，而是传统 ITS：hint/scaffold 是作者编写的 JSON，客户端按依赖解锁。
- 可选的 AI hint 生成：`DYNAMIC_HINT_TEMPLATE` 把题目、学生答案、正确答案拼成一段文本，发到 AWS endpoint 生成 hint。见 [`src/config/config.js:107-110`](https://github.com/CAHLR/OATutor/blob/main/src/config/config.js#L107-L110)。
- 答案检查：
  - `arithmetic`：用 KAS 做代数等价比较。
  - `string`：去空白后精确匹配。
  - 其他：按数值 + precision 比较。
  - 见 [`src/platform-logic/checkAnswer.js:103-201`](https://github.com/CAHLR/OATutor/blob/main/src/platform-logic/checkAnswer.js#L103-L201)。

#### 数据与隐私

- 前端 localForage（localStorage/WebSQL/IndexedDB）；可选 Firebase Firestore 存日志。
- 可纯静态部署到 GitHub Pages；LTI 需要 Express 中间件。
- 见 README 的 Technologies（[README.md:132-142](https://github.com/CAHLR/OATutor/blob/main/README.md#L132-L142)）。

#### 优点、局限、对 V2 最有价值的做法

**优点**

- 教学 loop 经过真实课堂试点，hint/scaffold 的“依赖解锁”很成熟。
- help penalty 是一个非常便宜、非常有效的证据质量修正。
- 纯前端可部署，和 V2 的形态最接近。

**局限**

- 没有前置知识图，只有技能标签；难以回答“这个知识点依赖什么”。
- BKT 参数默认很平（抽样为 0.1），没有看到按学生/技能拟合的完整证据。
- 内容 CC BY 4.0，代码 MIT；如果要用它的题库，必须保留 attribution。
- 技术栈较老（React 旧版、Material UI、localForage）。

**最值得 V2 借鉴的 2 个做法**

1. **help penalty**：用过提示后的首次提交，不计“干净掌握”；UI 仍显示真实正确性，不惩罚学习体验。
2. **首次作答才更新掌握**：重试用于学习，不用于刷掌握；这条规则能有效防止“试到对为止”。

---

### 3.5 chuma-beep/mathua

**仓库**：<https://github.com/chuma-beep/mathua>  
**License**：代码 MIT；课程内容 CC BY-NC-SA 4.0  
**定位**：掌握门禁式数学学习引擎，明确受 Math Academy 的 mastery-gating 启发；3,015 个原子概念、29 门课、按需生成题目、FSRS-6 复习。

#### 教学流程

1. **诊断 CAT**：用压缩覆盖集 + 信息增益选概念，25–45 题；答对给先修 +0.3 证据，答错给后继 -0.3，跟踪 `KnowledgeConfidence`；置信度 <0.7 时补测。
2. **DAG 门禁**：未掌握先修，不显示后继；复习已掌握概念可以绕过门禁，因为“retention 不是 acquisition”。
3. **按需生成题**：每个概念由参数化 Go generator 生成，存 fallback + replay，保证 session 不中断。
4. **判分**：9 种 grading type；6 种纯 Go，3 种走 SymPy 子进程做符号等价。
5. **证据分**：最近 6 次尝试，综合正确率、难度、题目变体、时间。
6. **状态推进**：UNSEEN → LEARNING → PRACTICING → MASTERED → DECAYING。
7. **复习**：MASTERED 后进 FSRS-6；到期/衰减的复习优先于新内容。

见 README 的 How it works（[README.md:88-127](https://github.com/chuma-beep/mathua/blob/main/README.md#L88-L127)）和 [`docs/architecture.md:60-72`](https://github.com/chuma-beep/mathua/blob/main/docs/architecture.md#L60-L72)。

#### 学习证据与掌握状态

这是本次调研里**最干净、最可移植**的证据模型。

- **四个信号**：
  - recency-weighted accuracy：越近的作答权重越高（最后一次权重是第一次的 2 倍）。
  - difficulty：答对时题目越难，分越高（权重 0.72–1.0）。
  - variety：不同题目实例越多，加分越多（最多 +0.15）；但 variety 只加分，不做硬门禁。
  - time：正确作答的中位时间超过该概念阈值时，乘 0.8。
- 见 [`internal/mastery/evidence.go:18-27`](https://github.com/chuma-beep/mathua/blob/main/internal/mastery/evidence.go#L18-L27)、[`internal/mastery/evidence.go:80-162`](https://github.com/chuma-beep/mathua/blob/main/internal/mastery/evidence.go#L80-L162)。

- **窗口 6 次**：只看最近 6 次，避免一个月前的历史影响今天的判断。见 [`internal/mastery/evidence.go:60-63`](https://github.com/chuma-beep/mathua/blob/main/internal/mastery/evidence.go#L60-L63)。
- **阈值 0.6 + 至少 6 次**：6 次是证据下限，不是“6 次全对”；阈值 0.6 经过测量，能区分 100%/80%/60% 与 50%/40%/20%/0% 两组。见 [`internal/mastery/evidence.go:165-183`](https://github.com/chuma-beep/mathua/blob/main/internal/mastery/evidence.go#L165-L183)、[`internal/mastery/evidence.go:230-259`](https://github.com/chuma-beep/mathua/blob/main/internal/mastery/evidence.go#L230-L259)。
- **状态单向推进**：一次错答会降低 evidence score，但不会把 MASTERED 退回 PRACTICING；MASTERED 是出口，不是可丢失的位置。衰减是“retention 问题”，不是“attainment 问题”。见 [`internal/mastery/machine.go:25-43`](https://github.com/chuma-beep/mathua/blob/main/internal/mastery/machine.go#L25-L43)。
- **衰减在读时算**：`EffectiveStatusFSRS` 用 FSRS retrievability < 0.9 判断 DECAYING；没有 stability 时退回 14 天阈值。见 [`internal/mastery/status.go:18-61`](https://github.com/chuma-beep/mathua/blob/main/internal/mastery/status.go#L18-L61)。

#### 知识图谱

- 3,015 个原子概念、24 个 domain、29 门课；每个概念一个 JSON 节点：
  - `id`、`label`、`domain`、`subdomain`
  - `grading_type`
  - `prerequisites`：前置概念 ID 列表
  - `mastery_threshold`：`streak` + `avg_time_seconds`（旧字段，现在 evidence model 已经不把 streak 当门）
- 构建时用 `scripts/validate_graph.go` 检查无环、无孤儿；DAG 是“by construction”，不是靠约定。
- 见 [`data/concepts/algebra.json`](https://github.com/chuma-beep/mathua/blob/main/data/concepts/algebra.json)、[`README.md:90-94`](https://github.com/chuma-beep/mathua/blob/main/README.md#L90-L94)。

#### 复习机制

- FSRS-6，21 参数，0.9 retention；stability/difficulty 更新；lapse 直接回炉。见 [`internal/fsrs/fsrs.go:1-40`](https://github.com/chuma-beep/mathua/blob/main/internal/fsrs/fsrs.go#L1-L40)。
- **FIRe**：在 encompassing concept 上的练习，可以给依赖概念“隐式重复信用”，信用账本可重建，且与 mastery evidence、XP、diagnostics 分开。见 README [`README.md:121-127`](https://github.com/chuma-beep/mathua/blob/main/README.md#L121-L127)。
- 调度优先级：
  ```text
  priority = 0.5×days_since_last_seen + 0.2×(1-mastery) + 0.3×weakness
           + 5 if DECAYING
           + 2 if encompasses a weak prerequisite
           - 3 if sharing an InterferenceGroup with recent practice
  ```
  见 [`internal/scheduler/scheduler.go:391-424`](https://github.com/chuma-beep/mathua/blob/main/internal/scheduler/scheduler.go#L391-L424)。
- 三个硬规则：未掌握先修不显示新内容；不连续重复同一概念；保持约 70% 新学/30% 复习。见 [`README.md:108-119`](https://github.com/chuma-beep/mathua/blob/main/README.md#L108-L119)。

#### 提示词与输出协议

- 核心 loop 没有 LLM 提示词；题目是 Go generator 生成，判分是确定性 grader + SymPy。
- 这对 V2 是一个重要提醒：**数学学科的核心证据可以完全不依赖模型**。模型可以负责讲解和追问，但“对不对”尽量交给确定性判分。

#### 数据与隐私

- Go 单二进制 + React/Next.js 静态前端；SQLite 默认，Postgres 用于多用户。
- 自托管；guest 进度在浏览器，注册后进数据库；transcript 可导出 CSV；share link 只读。
- 见 [`README.md:50-57`](https://github.com/chuma-beep/mathua/blob/main/README.md#L50-L57)、[`README.md:175-177`](https://github.com/chuma-beep/mathua/blob/main/README.md#L175-L177)。

#### 优点、局限、对 V2 最有价值的做法

**优点**

- 证据模型简单、可解释、可测试，而且有“测量而不是拍脑袋”的阈值依据。
- 状态单向推进 + 衰减分离，避免学生看到“学会了又掉回去”的锯齿。
- DAG 构建时校验，内容规模大但结构可靠。

**局限**

- 没有 LLM 讲解/追问，教学体验偏“刷题 + 反馈”。
- 课程内容 CC BY-NC-SA 4.0，不能直接搬进 V2 的商业/发行内容。
- `docs/architecture.md` 仍写 “Scheduler (SM-2)” 和 “mastery via streak”，与 README/代码的 FSRS-6 + evidence model 不一致；**文档漂移**是这次调研里第二个类似案例。
- 3,015 概念 / 9,045 KP 对 V2 首个试点过大。

**最值得 V2 借鉴的 2 个做法**

1. **证据分公式**：最近 6 次 + recency 权重 + 难度 + 变体 + 时间；6 次下限；阈值 0.6。这个模型足够简单，V2 可以直接用纯 JS 实现并测试。
2. **状态单向 + 衰减分离**：掌握是“曾经达到”，衰减是“现在可能忘了”；不要把一次错答当成“没学会”。

---

### 3.6 Li-Evan/BloomTutor

**仓库**：<https://github.com/Li-Evan/BloomTutor>  
**License**：MIT  
**定位**：基于 Bloom 2 Sigma 的一对一苏格拉底式课程生成器。两种形态：Claude Code skill（Markdown 文件工作区）和自托管 Web（FastAPI + Next.js）。

#### 教学流程

Web 和 CLI 的共同流程：

```text
目标/材料 → 澄清问题 → 大纲 → 逐篇课程 → 高亮提问 + 反馈 + 思考题
→ 下一篇（根据反馈调整）→ 评估篇 → 总结
```

见 [`README.md:151-165`](https://github.com/Li-Evan/BloomTutor/blob/main/README.md#L151-L165)。

CLI skill 的规则更硬：

- 每次只生成一篇文档，必须等用户读完并反馈，才能生成下一篇。
- 新课题在同一轮生成 `syllabus.md` + `01.md`。
- 读完后先判断理解程度；有严重误解先苏格拉底提问澄清（最多 2 轮）。
- 更新 `syllabus.md` 的掌握项勾选和进度表。
- 所有掌握项都勾完，先生成“评估篇”，再生成 `summary.md`。
- 见 [`skills/bloom-tutor/SKILL.md:16-27`](https://github.com/Li-Evan/BloomTutor/blob/main/skills/bloom-tutor/SKILL.md#L16-L27)、[`skills/bloom-tutor/SKILL.md:39-51`](https://github.com/Li-Evan/BloomTutor/blob/main/skills/bloom-tutor/SKILL.md#L39-L51)。

#### 学习证据与掌握状态

- **掌握项是“可验证行为”**，不是“了解/熟悉”。例如“能够解释……”“能够推导……”“能够判断……”。
- 大纲格式是 Markdown checkbox：`- [ ] 具体能力描述`；每篇课程后，模型把覆盖的掌握项改成 `[x]`，并追加进度表。
- 见 [`skills/bloom-tutor/references/syllabus.md:19-31`](https://github.com/Li-Evan/BloomTutor/blob/main/skills/bloom-tutor/references/syllabus.md#L19-L31)、[`skills/bloom-tutor/references/syllabus.md:54-60`](https://github.com/Li-Evan/BloomTutor/blob/main/skills/bloom-tutor/references/syllabus.md#L54-L60)。

**关键问题**：这里的“掌握”实际上是“这节课覆盖了这个掌握项”，不是“学生证明了这项能力”。提示词里也承认：

- 隐藏 mastery 注释只列“这节课真的讲了并且给了例子/推导”的项，**宁可少列，不要为了推进度条而列**。见 [`backend/app/prompts_en.py:111`](https://github.com/Li-Evan/BloomTutor/blob/main/backend/app/prompts_en.py#L111)、[`backend/app/prompts_en.py:424-425`](https://github.com/Li-Evan/BloomTutor/blob/main/backend/app/prompts_en.py#L424-L425)。
- 总结时必须写：“For each mastery item, state what the lessons covered and what the student's actual answers show; mark an item with no answer as unverified. Never judge mastery of the whole course from coverage or a single answer.” 见 [`backend/app/prompts_en.py:555`](https://github.com/Li-Evan/BloomTutor/blob/main/backend/app/prompts_en.py#L555)。

这是一个**很好的 prompt 级证据纪律**，但产品层的 checkbox 仍然容易被“覆盖”推动。V2 不能只学这个，必须把“覆盖”和“学生证据”分开。

#### 知识图谱

- 课程大纲：模块 → 掌握项，是文本，不是 DAG；掌握项之间有先后，但没有显式前置图。
- 知识地图：所有课程挂在一棵共享的 Wikipedia Vital Articles level 5 快照上，用于课程定位、相邻方向推荐；不是“这个学生已经会什么”的图。
- 见 [`docs/ARCHITECTURE.md:58-63`](https://github.com/Li-Evan/BloomTutor/blob/main/docs/ARCHITECTURE.md#L58-L63)。

#### 复习机制

- 没有 FSRS/Leitner/SM-2。
- 复习靠“下一篇开头的 review + 思考题”：下一篇会回顾上一篇的思考题、回答高亮问题、按反馈调整。见 [`README.md:160-165`](https://github.com/Li-Evan/BloomTutor/blob/main/README.md#L160-L165)。
- 这是“课程内复习”，不是“跨天调度”。

#### 提示词与输出协议

- `prompts_en.py` 里是完整的课程生成提示词：
  - 大纲生成：要求掌握项可验证、每条一个目标、最多 30 词、不能有分号。
  - 课程生成：要求先回顾上次问题、按反馈调整、最后附隐藏 `<!-- mastery: ... -->` 注释。
  - 参考答案检查：单独的 `ANSWERS_CHECK_PROMPT` 检查参考答案是否自相矛盾。
  - 评估篇：2–3 个综合应用题，只考已教内容，不引入新概念。
  - 见 [`backend/app/prompts_en.py:80-132`](https://github.com/Li-Evan/BloomTutor/blob/main/backend/app/prompts_en.py#L80-L132)、[`backend/app/prompts_en.py:450-452`](https://github.com/Li-Evan/BloomTutor/blob/main/backend/app/prompts_en.py#L450-L452)、[`backend/app/prompts_en.py:515`](https://github.com/Li-Evan/BloomTutor/blob/main/backend/app/prompts_en.py#L515)。
- 教学反馈有 scope：`next`（只影响下一篇）/ `course`（持续）/ `unresolved`（未解决疑问）；模型必须区分，不能把一次性请求变成永久偏好。见 [`backend/app/teaching.py:80-83`](https://github.com/Li-Evan/BloomTutor/blob/main/backend/app/teaching.py#L80-L83)、[`backend/app/teaching.py:164-188`](https://github.com/Li-Evan/BloomTutor/blob/main/backend/app/teaching.py#L164-L188)。

#### 数据与隐私

- 单用户、无登录；谁打开 Web 谁就是“你”。建议只跑 localhost 或放在认证代理后。
- SQLite 默认，Postgres 可选；课程、syllabus、lesson、annotation、feedback、highlight、translation、知识点状态都在本地数据库。
- 见 [`README.md:95-148`](https://github.com/Li-Evan/BloomTutor/blob/main/README.md#L95-L148)、[`backend/app/models.py:37-157`](https://github.com/Li-Evan/BloomTutor/blob/main/backend/app/models.py#L37-L157)。

#### 优点、局限、对 V2 最有价值的做法

**优点**

- 课程生成流程自然、低摩擦，适合“我想学一个主题”的入口。
- 掌握项写成可验证行为，比“理解/熟悉”好得多。
- 反馈 scope 的设计很细：一次性请求、持续偏好、未解决疑问分开。

**局限**

- 掌握判定主要靠“覆盖”，不是“学生证据”；checkbox 由模型更新，存在自评风险。
- 没有结构化掌握状态、没有 FSRS、没有前置 DAG。
- 课程质量依赖模型和材料，缺少可验证的评分协议。
- 知识地图是 Wikipedia 树，不是课程知识依赖图。

**最值得 V2 借鉴的 2 个做法**

1. **掌握项必须写成可验证行为**：每条一个目标、可解释/可推导/可应用/可判断，不用“了解/熟悉”。
2. **反馈 scope**：把“这次这样讲”“这门课都这样讲”“这个问题还没解决”分开存，避免一次性偏好污染长期教学。

---

### 3.7 CAHLR/pyBKT

**仓库**：<https://github.com/CAHLR/pyBKT>  
**License**：MIT  
**Stars / 技术栈 / 部署**：296 stars（2026-12-09）；Python + 可选 C++ 扩展；pip 库，无独立部署形态。  
**定位**：BKT 的 Python 实现 + 变体（individual priors、item guess/slip、item/resource learn rate），支持 EM 拟合。不是完整家教，是知识追踪组件。

#### 能力与实现

- 模型参数：`prior`、`learns`、`guesses`、`slips`、可选 `forgets`。
- `Model.fit()` 在作答序列上拟合；`predict()` 返回每个 skill 的 `correct_predictions` 和 `state_predictions`（掌握概率）。
- 支持 `multilearn`、`multiprior`、`multipair`、`multigs` 等变体；`num_fits` 默认 5 次初始化取最优。
- 见 [`source-py/pyBKT/models/Model.py:24-48`](https://github.com/CAHLR/pyBKT/blob/master/source-py/pyBKT/models/Model.py#L24-L48)、[`source-py/pyBKT/models/Model.py:69-166`](https://github.com/CAHLR/pyBKT/blob/master/source-py/pyBKT/models/Model.py#L69-L166)。
- EM 拟合：`tol=0.005`、`maxiter=100`，用 log-likelihood 收敛。见 [`source-py/pyBKT/fit/EM_fit.py:19-44`](https://github.com/CAHLR/pyBKT/blob/master/source-py/pyBKT/fit/EM_fit.py#L19-L44)。

#### 知识图谱 / 复习 / 提示词

- **不适用**：pyBKT 没有知识图谱、没有复习调度、没有提示词协议；它是被教学系统调用的知识追踪组件。
- 它的输入是 `user_id`、`skill_name`、`correct`、`order_id` 这类作答行；输出是每个 skill 的掌握概率。
- **数据与隐私**：库本身不落盘；作答数据由调用方提供和保存，隐私责任在调用方。

#### 对 V2 的意义

- BKT 需要“每个学生 × 每个知识点”的作答序列；首个试点数据量不足时，参数拟合不可靠。
- 如果 V2 先用 mathua 式的 6 次证据分，等积累到足够数据再上 BKT，会更稳。
- pyBKT 的价值在于：如果以后要做“预测下一次答对的概率”，它提供了一个成熟、可复现的基线。

#### 优点、局限

- **优点**：标准 BKT 与多种变体；EM 拟合；有论文和基准；MIT 可商用。
- **局限**：需要较长的作答序列才能拟合；不解决教学动作、题目生成、复习调度；默认参数不一定适合高中数学。

#### 许可证

MIT，可复制/修改/商用，保留版权和许可声明即可。

---

### 3.8 open-spaced-repetition/py-fsrs

**仓库**：<https://github.com/open-spaced-repetition/py-fsrs>  
**License**：MIT  
**Stars / 技术栈 / 部署**：546 stars（2026-12-09）；Python 3.10+；pip 库，无独立部署形态。  
**定位**：FSRS 的 Python 参考实现/库；可以直接嵌入复习调度，不需要自己重写算法。

#### 能力与实现

- `Scheduler` 默认 21 个 FSRS-6 参数、`desired_retention=0.9`、learning steps 1/10 分钟、relearning 10 分钟、maximum interval 36,500 天、可选 fuzzing。
- `Card` 状态：`state`（new/learning/review/relearning）、`step`、`stability`、`difficulty`、`due`、`last_review`。
- `review_card(card, rating)` 返回更新后的 card + review log；rating 为 Again/Hard/Good/Easy。
- 还有 `optimizer.py`，可用自己的 review log 拟合参数。
- 见 [`README.md:48-93`](https://github.com/open-spaced-repetition/py-fsrs/blob/main/README.md#L48-L93)、[`README.md:105-135`](https://github.com/open-spaced-repetition/py-fsrs/blob/main/README.md#L105-L135)、[`fsrs/card.py:40-60`](https://github.com/open-spaced-repetition/py-fsrs/blob/main/fsrs/card.py#L40-L60)。

#### 教学流程 / 知识图谱 / 提示词

- **不适用**：py-fsrs 不是家教，不定义教学流程、知识图谱或提示词协议；它只负责“给定卡片状态和评级，算下一次到期时间”。
- **数据与隐私**：库本身不落盘；`Card` / `ReviewLog` 由调用方序列化保存，隐私责任在调用方。

#### 对 V2 的意义

- 如果 V2 要做真正的 FSRS，优先直接用 MIT 的 `py-fsrs`（后端）或 `ts-fsrs`（前端）；不要自己凭记忆写公式。
- 纯前端 V2 可以选 `ts-fsrs`（MIT），或者只实现一个简化的间隔序列；但“简化”要明确标注，不要声称是 FSRS。
- FSRS 只解决“什么时候复习”，不解决“学生是否掌握”。掌握门仍然要独立。

#### 优点、局限

- **优点**：FSRS-6 参考实现；21 参数默认可直接用；支持自定义 retention、learning steps、fuzzing； MIT 可商用。
- **局限**：只做调度；参数默认来自其他产品，V2 早期没有足够 review log 拟合；需要自己处理时区、day start、卡片/知识点映射。

#### 许可证

MIT，可复制/修改/商用，保留版权和许可声明即可。

---

## 4. 横向模式总结

### 4.1 被多个项目验证的做法

1. **先诊断/探测，再决定教什么**
   - DeepTutor 的 `diagnostic`、LearnHarness 的 probe/recall、mathua 的 CAT、BloomTutor 的 clarify、OATutor 的 BKT 初始状态，都在做“先定位起点”。
   - 没有诊断的自适应，很容易变成“按固定顺序讲”。

2. **掌握门禁，而不是时间进度**
   - DeepTutor：memory/procedure 0.9 才解锁。
   - mathua：0.6 证据分 + 6 次下限，且未掌握先修不显示后继。
   - OATutor：默认 0.95 阈值。
   - OpenTutor：BKT 掌握 + FSRS 复习。
   - 反例：BloomTutor 的 checkbox 更接近“覆盖进度”，不是“证据门”。

3. **按知识类型区分证据**
   - DeepTutor 把 memory/procedure 和 concept/design 分成量化/定性两条门。
   - BloomTutor 要求掌握项写成“能解释/能推导/能应用/能判断”，本质上也是类型区分。
   - LearnHarness 的 check 原则：优先应用题，其次才是回忆题。
   - 这对 V2 的数学试点很关键：计算题可以确定性判分，概念题需要“解释 + rubric”。

4. **把帮助计入证据质量**
   - DeepTutor 的 `independent` / `assistance_used` 字段，使用帮助的作答不能打开量化门。
   - OATutor 的 help penalty：用过 hint 的首次提交按错计 BKT，但 UI 仍显示真实正确性。
   - LearnHarness 的 hints 是“metered”的，提示会改变后续难度/证据解释。
   - 这是最便宜、最有效的“反刷掌握”机制。

5. **先承诺答案/先存答案键，再出题**
   - DeepTutor 的 `PendingQuestion.expected_answer` 存服务端，永远不通过模型往返。
   - LearnHarness 的 `explain.correctAnswer` 在出题前写入 tool call，学生提交后不能改。
   - 这两个设计都在解决同一个问题：模型看到学生答案后容易“顺着判对”。

6. **结构化工具调用/JSON 协议**
   - DeepTutor 的 `mastery_quiz` / `mastery_grade` / `mastery_assess`。
   - LearnHarness 的 TypeBox `quiz` / `explain` / `ask` schema。
   - OpenTutor 的 tool registry + 结构化 assessment。
   - 好处：可测试、可审计、可回放；坏处：提示词和 schema 维护成本高。

7. **FSRS 正在成为复习默认**
   - DeepTutor：FSRS 风格自研。
   - OpenTutor：FSRS-5/6。
   - mathua：FSRS-6。
   - LearnHarness：flashcards 插件 FSRS-6（ts-fsrs 改编）。
   - py-fsrs：参考实现。
   - Leitner/SM-2 更多出现在 V1 或迁移兼容层。

8. **知识结构与掌握状态分离**
   - LearnHarness 做得最彻底：图只存命题和推理链，不存能力评级。
   - OpenTutor 把 `KnowledgeNode` 和 `ConceptMastery` 分成两张表。
   - DeepTutor 把 `KnowledgePoint` 和 `LearningProgress.mastery_levels` 分开。
   - 这是 V2 最应该抄的架构边界：知识点是“世界”，掌握状态是“这个学生对世界的当前关系”。

9. **本地优先、可导出**
   - DeepTutor、LearnHarness、OpenTutor、BloomTutor、mathua、OATutor 都提供某种本地/自托管形态。
   - 对 V2 的纯静态 + localStorage 形态，这是天然契合；但要注意“本地存储 ≠ 离线模型”。

### 4.2 常见坑

1. **把模型自评当掌握**
   - BloomTutor 的 checkbox 是最典型的例子：模型读完后勾选“覆盖”，不等于学生证明。
   - DeepTutor 在提示词里反复强调“门槛由引擎判定，不由你的印象判定”，就是在防这个坑。
   - V2 的 DECISIONS D-004 已经写对了；实现时要用数据结构强制，而不是只靠提示词。

2. **一次答对就标掌握**
   - DeepTutor 用 0.5/0.8 的置信上限压住。
   - mathua 要求 6 次证据。
   - OATutor 的 BKT 虽然首次就更新，但阈值 0.95 + help penalty 降低了“一题过”的概率。
   - V2 至少要有“最少证据数 + 最近窗口”的限制。

3. **把知识图谱当掌握状态**
   - LearnHarness 明确说图不存 quiz outcomes / understanding assessments。
   - OpenTutor 的 `ConceptMastery` 是独立表。
   - 图谱回答“知识之间怎么连”，不回答“这个学生会不会”。

4. **先做多智能体/RAG/图谱可视化，后补证据模型**
   - DeepTutor 功能极全，但 `lesson_evidence.py` 65 KB、mastery prompt 28 KB，个人项目很难维护。
   - V2 的第一个闭环应该先有“题目 → 作答 → 证据 → 掌握 → 复习”，再考虑多 agent。

5. **用“讲过了/覆盖了”代替“学会了”**
   - BloomTutor 的提示词自己都写：“Taught coverage is not evidence of learner mastery.”（[`backend/app/teaching.py:356`](https://github.com/Li-Evan/BloomTutor/blob/main/backend/app/teaching.py#L356)）
   - DeepTutor 也要求“讲过、沉默、未回答不能证明理解”。
   - V2 的 `LearningEvidence` 必须来自学生行为，不能来自教师消息。

6. **提示/脚手架不扣分，导致掌握虚高**
   - OATutor 专门加了 help penalty；DeepTutor 有 `assistance_used`；LearnHarness 的 hints 是 metered。
   - 如果 V2 记录“用过提示”但不影响证据质量，学生会学会“点提示刷过”。

7. **只用 LLM 判自由文本，没有 `ungraded`**
   - DeepTutor 的语义评估允许 `ungraded`；OpenTutor 干脆不对 free-response 自动判分。
   - 如果 V2 让模型对所有开放题给“对/错”，会制造大量假阳性/假阴性。

8. **派生信号做硬门禁，导致状态不可达**
   - mathua 的注释记录了一个很好的教训：曾经要求 `Instances >= 2` 才能 MASTERED，但某个 generator 的题目文本不变，导致该概念永远无法掌握。后来改成“variety 只加分、不做硬门”。
   - V2 设计门禁时，要确保每个状态在真实数据形态下可达。

9. **许可证污染**
   - LearnHarness 是 AGPL-3.0-only；不能把代码/提示词直接复制进 MIT 项目。
   - mathua 的代码 MIT，但课程内容 CC BY-NC-SA 4.0；不能把内容当 MIT 用。
   - OATutor 代码 MIT，但内容 CC BY 4.0；需要 attribution。

10. **文档漂移**
    - OpenTutor README 写 FSRS 4.5，代码写 FSRS-5/6。
    - mathua `docs/architecture.md` 写 SM-2/streak，README/代码是 FSRS-6/evidence。
    - V2 的实现和文档要用同一套术语；算法版本号要写进数据/配置，不要只写 README。

11. **star 数 ≠ 教学质量**
    - DeepTutor 66k stars 但创建不到一年；learnharness 16.8k stars 但创建约两个月。
    - 这些数字说明关注度高，不说明教学有效。V2 应该用“能否完成一次证据闭环”做验收，而不是用“功能数量”或“star 数”。

---

## 5. 对 AI Study Buddy V2 的借鉴建议

### 5.0 总原则

V2 的产品章程已经写对了三件事：

- 教学策略由统一引擎根据学生当前回答和累积证据选择。
- 模型自评只能作为候选信号，不能替代学生作答、评分、复述或复习结果。
- 学生已经通过证据表现出掌握的内容，应减少重复解释，转向迁移、应用或间隔复习。

本次调研支持这三条，并且给出一个更具体的架构建议：

> **把“知识结构（KnowledgeNode）”“教学动作（TeachingAction）”“学习证据（LearningEvidence）”“掌握状态（KnowledgeState）”“复习调度（ReviewItem）”拆成五个边界清楚的模型；不要让任何一个模型兼任另一个的职责。**

下面按阶段 2–6 给出“直接可做 / 需要产品决策 / 不建议做”。

### 5.1 阶段 2：AI 服务传输边界

**直接可做**

1. 抽出 `TutorTransport`：
   - 统一 `sendTurn` / `streamTurn`；
   - provider 选择、代理/BYOK、SSE 解析、取消、超时、错误码归一化；
   - 保持现有 `ask` 的人格、教材上下文、消息保存和流式显示行为不变。
2. 定义纯数据协议（先不落库）：
   - `TutorTurnRequest`：profile、subject、knowledgeNodeId、mode、messages、contextRefs、responseFormat。
   - `TutorStreamEvent`：`start` / `text_delta` / `tool_call` / `usage` / `done` / `error`。
   - `TeachingAction`：`diagnose` / `explain` / `ask` / `grade` / `feedback` / `next` / `review`。
   - `QuestionSpec`：question、type、options、expectedAnswerRef、rubric、difficulty、sourceRefs。
   - `EvidenceDraft`：knowledgeNodeId、questionId、result、errorType、hintsUsed、attemptCount、confidence、responseTime、source。
3. 把这些协议写成可测试的纯模块（JSDoc + 运行时校验，或 JSON Schema），不依赖 UI；用 fake SSE 做契约测试。
4. 在 transport 层加一条硬规则：**API Key、代理凭证、邀请码不得进入请求体、导出、日志或错误信息**。

**需要产品决策**

- 默认 AI 服务是代理还是 BYOK；成本、限流、滥用控制。
- 是否要求所有 provider 支持 JSON/工具调用；不支持时如何降级（纯文本 + 客户端解析，还是拒绝）。
- 是否在阶段 2 就引入 turn id / 幂等 / 重试；建议是，因为阶段 5 的“待批改题目”需要稳定 turn 关联。

**不建议做**

- 多智能体、RAG、知识图谱、FSRS 都推迟到阶段 4–6。
- 不要重写 `index.html` 或替换现有 AI 请求逻辑；阶段 2 是“抽边界”，不是“换引擎”。
- 不要引入 AGPL 代码。

**验收建议**

- 现有人格、教材上下文、消息保存、流式显示回归通过。
- 新增 transport 契约测试：provider 选择、代理、SSE 分片、取消、超时、错误归一化、凭证排除。
- 不新增 localStorage 键；不改变现有备份格式。

### 5.2 阶段 3：学习档案与 V2 入口

**直接可做**

1. `LearnerProfile` 借鉴 DeepTutor 的字段：
   - `prior_knowledge`：已经会什么
   - `target_level`：学到什么程度算完成
   - `time_budget`：有多少时间
   - `preferences`：希望怎么教
   - `teaching_strategy`：`probe_first` / `teach_first`
   - 见 [`deeptutor/learning/models.py:658-707`](https://github.com/HKUDS/DeepTutor/blob/main/deeptutor/learning/models.py#L658-L707)。
2. 在 V2 现有“阶段 → 年级 → 学科 → 目标”入口上，增加可选的 2–3 个诊断问题；不要一上来就讲。
3. 教育阶段、年级、学科、目标用稳定 ID，不用界面文本；档案修改不破坏旧记录。
4. 旧用户没有档案时，安全进入现有课堂；不强制迁移。

**需要产品决策**

- 首次 intake 问几个问题、是否允许跳过、默认 `teaching_strategy`。
- 未成年用户的数据保存/删除政策；自由文本偏好是否属于敏感数据。
- 是否把“学习目标”做成 DeepTutor 式的自由文本 + 材料选择，还是 V2 式固定目标。

**不建议做**

- 用模型推断档案代替询问；把模型总结的“学习风格”当事实。
- 把档案字段做成不可导出的隐藏状态。

### 5.3 阶段 4：高中数学有限知识体系

**直接可做**

1. `KnowledgeNode` 建议字段：
   - `id`：稳定 ID
   - `name`：知识点名
   - `type`：`memory` / `concept` / `procedure` / `design`
   - `module_id`：模块
   - `prerequisite_ids`：前置知识点
   - `learning_objective`：可验证的学习目标
   - `assessment_type`：`quantitative` / `qualitative`
   - `time_threshold`：该概念的时间阈值（可选）
   - `source_refs`：教材/课标来源
   - `content_mapping`：章节/题目映射
2. 先做 30–60 个节点、2–3 个模块的有限 DAG；用一个构建脚本检查无环、无孤儿、每个节点有来源和可测试目标。
3. 未覆盖内容明确显示“未支持”，不要自动生成。

**需要产品决策**

- 首批年级、教材版本、知识点清单、颗粒度（章程和 DECISIONS 已列为待确认）。
- 节点类型是否要四种都上，还是先做 `concept` / `procedure` 两种。
- 是否允许“非目标来源”（如老师补充材料）。

**不建议做**

- 直接导入 mathua 的 3,015 概念 / 9,045 KP；对首个试点过大，而且内容许可是 CC BY-NC-SA。
- 导入 OATutor 的题库当 V2 自有内容；代码 MIT 不等于内容 MIT。
- 让模型自动生成整门高中数学课程并当成已建模。

### 5.4 阶段 5：统一 AI 教学循环

**直接可做**

1. 教学状态机（借鉴 DeepTutor + LearnHarness）：
   ```text
   diagnose → explain → check → practice → error_diagnosis → review → completed
   ```
   - 每轮只做一个教学动作。
   - 每个 reasoning step 后一个 check；不要“讲完一大节再考”。
   - 错误类型用 DeepTutor 的四类：`structural` / `deviation` / `application` / `metacognitive`。
2. 苏格拉底状态机（借鉴 OpenTutor）：
   - `probe` / `clarify` / `confront` / `scaffold` / `confirm`
   - 由作答质量、掌握度、错误类型、认知负荷驱动。
   - `scaffold` 连续 N 轮（建议 3–4）后，切直接讲解 + 简单验证题。
3. 题目协议（借鉴 DeepTutor + LearnHarness）：
   - 出题前保存 `expected_answer` / `rubric` / `difficulty` / `source_refs`。
   - 自由复述题要求模型先提交 `committed_answer`，再让学生作答。
   - 判分顺序：确定性 exact/numeric → 结构化 rubric/LLM 判分 → `ungraded`。
   - 记录 `hints_used`、`independent`、`attempt_count`、`confidence`、`response_time`。
4. 证据记录（借鉴 DeepTutor）：
   - `LearningEvidence` append-only，字段至少包括：evidenceId、knowledgeNodeId、questionId、result、errorType、hintsUsed、attemptCount、confidence、responseTime、source、sessionId、turnId、timestamp。
   - 区分 `observed`（学生实际表现）、`model_suggested`（模型建议）、`adopted`（最终采用的教学动作）。
5. 提示词协议：
   - 教学系统提示词只定义角色、原则和输出协议；具体“下一步做什么”由 engine 的状态机决定，不让模型自由发挥。
   - 模型输出用结构化 JSON/工具调用；解析失败要有降级和错误回传，不要静默吞掉。

**需要产品决策**

- 哪些题型自动判分，哪些用 LLM rubric，哪些直接 `ungraded`。
- partial credit 规则；是否允许学生自评 confidence；一次一题还是一组题。
- 教学动作的“最小单位”：一个 step 可以有多长；check 的频率。
- 是否允许学生跳过/推迟知识点；推迟不能算掌握（DeepTutor 的 `DeferredObjective` 是好例子）。

**不建议做**

- 让模型说“你已经掌握了”就推进；必须由 engine 的证据门决定。
- 一次讲一大段再考；这会丢掉 LearnHarness 的“错误就地暴露”优势。
- 复制 DeepTutor 的 source packet / lesson_evidence 复杂度；V2 先做“题目 + 答案键 + 简短来源引用”即可。
- 把苏格拉底只写在提示词里；没有状态机，模型会随机游走。

### 5.5 阶段 6：掌握状态与复习中心

**直接可做**

1. `KnowledgeState` 状态：
   ```text
   UNSEEN → LEARNING → PRACTICING → MASTERED → DECAYING
   ```
   - 状态单向推进；一次错答不退回 MASTERED。
   - 衰减在读时计算，不落库；`DECAYING` 是“该复习”，不是“没学会”。
   - 借鉴 mathua 的 [`machine.go:25-43`](https://github.com/chuma-beep/mathua/blob/main/internal/mastery/machine.go#L25-L43)、[`status.go:18-61`](https://github.com/chuma-beep/mathua/blob/main/internal/mastery/status.go#L18-L61)。
2. 掌握分（第一版建议直接用 mathua 式）：
   - 最近 6 次作答；
   - recency 加权正确率；
   - 难度权重 0.72–1.0；
   - 题目变体加分最多 0.15；
   - 时间超过概念阈值乘 0.8；
   - 0.6 阈值 + 至少 6 次证据。
   - 见 [`internal/mastery/evidence.go:80-162`](https://github.com/chuma-beep/mathua/blob/main/internal/mastery/evidence.go#L80-L162)、[`internal/mastery/evidence.go:230-259`](https://github.com/chuma-beep/mathua/blob/main/internal/mastery/evidence.go#L230-L259)。
3. 按类型分门：
   - `memory` / `procedure`：量化门（可先用 0.7，再逐步提高到 0.9）。
   - `concept` / `design`：定性门（学生自己的解释 + rubric；DeepTutor 的 `mastery_assess` 是参考）。
   - 不建议第一版就上 0.9；先用 0.7 + 6 次，观察误判。
4. `ReviewItem`：
   - 直接用 MIT 的 `py-fsrs`（后端）或 `ts-fsrs`（前端），不要自己写 FSRS 公式。
   - 默认 desired retention 0.9；learning steps 1/10 分钟；maximum interval 36,500 天。
   - 复习项绑定 `knowledgeNodeId`，而不是只绑定闪卡；错题/闪卡都映射到知识点。
   - 同一会话内的练习不算“耐久复习”，避免 stability 反复膨胀（DeepTutor 的 `_SAME_SESSION_DAYS` 是参考）。
5. `MasterySnapshot` append-only：
   - 每次掌握分更新写一条快照，用于曲线、审计和回滚。
   - 借鉴 OpenTutor 的 [`mastery_snapshot.py`](https://github.com/zijinz456/OpenTutor/blob/main/apps/api/models/mastery_snapshot.py#L1-L40)。
6. 复习中心先合并错题和闪卡入口，不改变旧数据含义；每一条复习项都要能追溯到证据。

**需要产品决策**

- 是否引入 BKT（建议第一版不做；6 次证据分足够，BKT 需要更多数据）。
- desired retention、间隔上限、每天复习量。
- 是否显示掌握百分比；如果显示，要标明“这是证据分，不是能力标签”。
- 是否允许学生手动标记“我已掌握”；如果允许，单独 provenance，不影响 assessed mastery（DeepTutor 的 `LearnerMasteryOverride`）。
- 复习按知识点调度还是按卡片调度；建议先按知识点，卡片作为知识点的一种复习材料。

**不建议做**

- 用 FIRe/LOOM 传播自动改掌握；OpenTutor 自己都标 experimental，容易把“先修答对”误传成“后继掌握”。
- 用课时覆盖/勾选掌握；BloomTutor 的 checkbox 是反例。
- 把一次模型复述当掌握；定性门也要有 rubric 和“未验证”状态。
- 在没有数据的情况下拟合 BKT 参数；会得到看似精确、实际不可靠的数字。

### 5.6 对 V2 第一项开发任务的具体建议

**建议第一项开发任务仍然是 ROADMAP 的阶段 2：抽取 AI 服务传输边界，但同时把“教学回合协议骨架”作为纯数据契约一起定下来。**

理由：

- 阶段 3–6 的所有功能都依赖一个稳定的 turn / action / evidence 契约；如果先做 UI 或知识图谱，后面会反复改协议。
- 阶段 2 的风险最低：不改变现有课堂行为，只抽边界和加契约测试。
- 这份契约可以让阶段 5 的教学引擎、阶段 6 的掌握/复习在同一套数据结构上演进，避免“提示词里一套、存储里一套、UI 里一套”。

**具体交付建议**

1. `TutorTransport` 模块：
   - `createTutorTransport({ provider, proxy, fetchImpl })`
   - `streamTurn(request, { signal })` 返回异步事件流：`start` / `text_delta` / `tool_call` / `usage` / `done` / `error`
   - 统一错误码：`auth` / `rate_limit` / `timeout` / `network` / `provider` / `cancelled` / `invalid_response`
   - 现有 `ask` 改为调用它，但提示词、消息保存、UI 流式显示不变。
2. `tutor/protocol` 纯模块（不落库）：
   - `TeachingAction` 枚举
   - `TutorTurnRequest` / `TutorStreamEvent`
   - `QuestionSpec` / `EvidenceDraft`
   - 运行时校验函数 + 单元测试。
3. 契约测试：
   - provider 选择、代理/BYOK；
   - SSE 分片/半包/空响应；
   - 取消、超时、网络错误；
   - 凭证排除（请求体、日志、导出）；
   - 旧课堂行为回归（人格、模式、教材上下文、消息保存）。
4. **不要**在这一任务里做：知识图谱 UI、FSRS、掌握百分比、新的 localStorage 键、数据库迁移、多智能体。

**验收标准**

- 现有测试全部通过；新增 transport/协议测试通过。
- 同一人格、同一模式、同一教材上下文下，回答行为与改造前一致。
- 取消/超时/错误不会留下半条消息或污染会话。
- 导出的 V2 备份不包含任何新增凭证字段。
- 代码中没有任何 AGPL 项目复制片段；所有借鉴都以本报告的文字结论和自写实现为准。

---

## 6. 许可证与合规边界

### 6.1 各许可证的约束

| 许可证 | 核心约束 | 对 V2（MIT 项目）的含义 |
|---|---|---|
| MIT | 保留版权声明和许可声明；可商用、修改、分发、再许可；无担保 | 可直接复制/修改，保留 notice 即可；V2 自身 MIT 兼容 |
| Apache-2.0 | 保留 LICENSE/NOTICE；标明修改；专利授权；无担保 | 可复制/修改/商用，但要保留 Apache LICENSE、NOTICE 和变更说明；与 MIT 兼容，但不要删掉 attribution |
| AGPL-3.0 | 强 copyleft；修改后分发或通过网络提供服务，要提供对应源码；衍生作品也要 AGPL | **不能把 learnharness 代码/提示词复制进 MIT 的 V2**；可以参考思路，但实现要 clean-room 重写 |
| CC BY 4.0 | 署名；可商用、改编；需注明来源和许可 | 可用于内容，但必须 attribution；不要把它当成代码许可证 |
| CC BY-NC-SA 4.0 | 署名 + 非商业 + 相同方式共享 | 不能把 mathua 的课程内容直接搬进 V2；即使 V2 免费，也有“非商业”解释风险 |

### 6.2 本项目结论

1. **DeepTutor（Apache-2.0）**：可以参考思路，也可以在保留 LICENSE/NOTICE/变更说明的前提下复用少量代码；但它的 mastery 模块耦合很重，建议只借鉴数据模型和协议，不直接搬 65 KB 的 `lesson_evidence.py`。
2. **LearnHarness（AGPL-3.0-only）**：**只参考思路，不复制代码、不复制提示词原文**。它的“一步一检查”“出题前承诺答案”“命题图不存掌握”都可以用自己的话和自写代码实现。
3. **OpenTutor（MIT）**：可以复制/修改，保留 MIT notice；但 LOOM/LECTOR 是 experimental，建议只借鉴苏格拉底状态机和 BKT/FSRS 的数据结构，不直接搬传播逻辑。
4. **OATutor（代码 MIT，内容 CC BY 4.0）**：代码可用；题库/提示/脚手架内容要保留 attribution，不能当成 V2 自有内容。
5. **mathua（代码 MIT，内容 CC BY-NC-SA 4.0）**：代码可用；课程内容/讲义/图表不要直接搬。它的 evidence 公式和状态机可以用自己的代码实现。
6. **BloomTutor（MIT）**：可以复制/修改，保留 MIT notice；但它的 mastery checkbox 设计不建议照搬。
7. **pyBKT（MIT）、py-fsrs（MIT）**：可直接作为依赖或参考实现，保留 notice；FSRS 公式建议直接用库，不要凭记忆重写。
8. **V2 自身**：保持 MIT LICENSE；新增第三方代码时，在 `THIRD_PARTY_NOTICES` 或同等文件中记录来源、版本、许可证和修改。

### 6.3 内容版权

- **教材正文**：V2 现有 README 已经明确“仓库不包含教材正文，`book/` 在 `.gitignore` 中”，这是正确的。调研项目里的 OpenStax 内容（OATutor、mathua）也有自己的许可证；不要因为代码 MIT 就把内容当 MIT。
- **AI 生成内容**：BloomTutor/DeepTutor 的课程/题目是模型生成的，但生成内容可能仍受底稿材料许可证影响；V2 的“自编 + 免费公开”策略比“抓教材”更安全。
- **star 数/README 营销词**：OpenTutor 自称 “first block-based adaptive learning workspace”，这是营销表述，本次未独立验证；报告不把它当作事实。

---

## 7. 参考链接清单

### 7.1 项目主页

- DeepTutor：<https://github.com/HKUDS/DeepTutor>
- LearnHarness：<https://github.com/amosblomqvist/learnharness>
- OpenTutor：<https://github.com/zijinz456/OpenTutor>
- OATutor：<https://github.com/CAHLR/OATutor>
- OATutor Content：<https://github.com/CAHLR/OATutor-Content>
- mathua：<https://github.com/chuma-beep/mathua>
- BloomTutor：<https://github.com/Li-Evan/BloomTutor>
- pyBKT：<https://github.com/CAHLR/pyBKT>
- py-fsrs：<https://github.com/open-spaced-repetition/py-fsrs>

### 7.2 关键源码 / 文档

**DeepTutor**

- 学习模型：<https://github.com/HKUDS/DeepTutor/blob/main/deeptutor/learning/models.py>
- 掌握策略：<https://github.com/HKUDS/DeepTutor/blob/main/deeptutor/learning/policy.py>
- 掌握分：<https://github.com/HKUDS/DeepTutor/blob/main/deeptutor/learning/mastery.py>
- 复习调度：<https://github.com/HKUDS/DeepTutor/blob/main/deeptutor/learning/scheduler.py>
- 复习策略：<https://github.com/HKUDS/DeepTutor/blob/main/deeptutor/learning/review_strategy.py>
- Mastery 提示词：<https://github.com/HKUDS/DeepTutor/blob/main/deeptutor/capabilities/mastery/prompts/zh/mastery_loop.yaml>
- 语义评估：<https://github.com/HKUDS/DeepTutor/blob/main/deeptutor/learning/semantic_assessment.py>
- 数据存储：<https://github.com/HKUDS/DeepTutor/blob/main/docs-for-dev/DATA_STORAGE.md>

**LearnHarness**

- 教学理论：<https://github.com/amosblomqvist/learnharness/blob/main/docs/teaching-methodology.md>
- 架构：<https://github.com/amosblomqvist/learnharness/blob/main/docs/architecture.md>
- 图契约：<https://github.com/amosblomqvist/learnharness/blob/main/src/core/contracts/graph.ts>
- 题目核心：<https://github.com/amosblomqvist/learnharness/blob/main/src/core/question-core.ts>
- 问题原则：<https://github.com/amosblomqvist/learnharness/blob/main/src/agent/prompts/teacher/30-question-principles.md>
- FSRS 插件：<https://github.com/amosblomqvist/learnharness/blob/main/plugins/flashcards/src/scheduler.cjs>

**OpenTutor**

- 知识图谱模型：<https://github.com/zijinz456/OpenTutor/blob/main/apps/api/models/knowledge_graph.py>
- 练习模型：<https://github.com/zijinz456/OpenTutor/blob/main/apps/api/models/practice.py>
- 掌握快照：<https://github.com/zijinz456/OpenTutor/blob/main/apps/api/models/mastery_snapshot.py>
- BKT：<https://github.com/zijinz456/OpenTutor/blob/main/apps/api/services/learning_science/knowledge_tracer.py>
- LOOM 掌握：<https://github.com/zijinz456/OpenTutor/blob/main/apps/api/services/loom_mastery.py>
- FSRS：<https://github.com/zijinz456/OpenTutor/blob/main/apps/api/services/spaced_repetition/fsrs.py>
- 苏格拉底状态机：<https://github.com/zijinz456/OpenTutor/blob/main/apps/api/services/agent/socratic_engine.py>
- 判分协议：<https://github.com/zijinz456/OpenTutor/blob/main/docs/quiz-answer-grading.md>

**OATutor**

- BKT：<https://github.com/CAHLR/OATutor/blob/main/src/models/BKT/BKT-brain.js>
- 选题启发式：<https://github.com/CAHLR/OATutor/blob/main/src/models/BKT/problem-select-heuristics/defaultHeuristic.js>
- 配置/阈值：<https://github.com/CAHLR/OATutor/blob/main/src/config/config.js>
- 帮助惩罚/首答更新：<https://github.com/CAHLR/OATutor/blob/main/src/components/problem-layout/Problem.js>
- 判题：<https://github.com/CAHLR/OATutor/blob/main/src/platform-logic/checkAnswer.js>
- 技能模型：<https://github.com/CAHLR/OATutor-Content/blob/main/skillModel.json>
- BKT 参数：<https://github.com/CAHLR/OATutor-Content/blob/main/bkt-params/defaultBKTParams.json>

**mathua**

- 证据模型：<https://github.com/chuma-beep/mathua/blob/main/internal/mastery/evidence.go>
- 状态机：<https://github.com/chuma-beep/mathua/blob/main/internal/mastery/machine.go>
- 衰减：<https://github.com/chuma-beep/mathua/blob/main/internal/mastery/status.go>
- 调度：<https://github.com/chuma-beep/mathua/blob/main/internal/scheduler/scheduler.go>
- FSRS-6：<https://github.com/chuma-beep/mathua/blob/main/internal/fsrs/fsrs.go>
- CAT 诊断：<https://github.com/chuma-beep/mathua/blob/main/internal/diagnostic/cat.go>
- 架构文档：<https://github.com/chuma-beep/mathua/blob/main/docs/architecture.md>
- 概念样例：<https://github.com/chuma-beep/mathua/blob/main/data/concepts/algebra.json>

**BloomTutor**

- Skill 规则：<https://github.com/Li-Evan/BloomTutor/blob/main/skills/bloom-tutor/SKILL.md>
- 大纲规则：<https://github.com/Li-Evan/BloomTutor/blob/main/skills/bloom-tutor/references/syllabus.md>
- 课程提示词：<https://github.com/Li-Evan/BloomTutor/blob/main/backend/app/prompts_en.py>
- 教学反馈：<https://github.com/Li-Evan/BloomTutor/blob/main/backend/app/teaching.py>
- 架构：<https://github.com/Li-Evan/BloomTutor/blob/main/docs/ARCHITECTURE.md>

**pyBKT / py-fsrs**

- pyBKT 模型：<https://github.com/CAHLR/pyBKT/blob/master/source-py/pyBKT/models/Model.py>
- pyBKT EM：<https://github.com/CAHLR/pyBKT/blob/master/source-py/pyBKT/fit/EM_fit.py>
- py-fsrs 调度器：<https://github.com/open-spaced-repetition/py-fsrs/blob/main/fsrs/scheduler.py>
- py-fsrs 卡片：<https://github.com/open-spaced-repetition/py-fsrs/blob/main/fsrs/card.py>

### 7.3 许可证文本

- MIT：<https://opensource.org/license/mit>
- Apache-2.0：<https://www.apache.org/licenses/LICENSE-2.0>
- AGPL-3.0：<https://www.gnu.org/licenses/agpl-3.0.html>
- CC BY 4.0：<https://creativecommons.org/licenses/by/4.0/>
- CC BY-NC-SA 4.0：<https://creativecommons.org/licenses/by-nc-sa/4.0/>

---

## 附：本次调研对 V2 的一句话总结

**先做“可追溯的证据”，再做“聪明的教学”。**

V2 已经有正确方向：人格 × 模式、按节开课、错题本、闪卡 Leitner、完整导出。下一步不是再加一个“更会聊天的 AI”，而是把：

- 知识点（世界）
- 教学动作（下一步做什么）
- 学习证据（学生实际做了什么）
- 掌握状态（这些证据意味着什么）
- 复习调度（什么时候再问）

这五件事拆开、接起来、可验证。DeepTutor 的 mastery gate、mathua 的 evidence score、LearnHarness 的一步一检查、OpenTutor 的苏格拉底状态机、OATutor 的 help penalty，分别提供了这五件事里最值得借鉴的一块。
