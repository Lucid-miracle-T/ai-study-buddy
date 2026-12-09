# 统一教学回合（阶段 5）

记录 `teaching-engine.js` 与课堂“知识点教学”面板的设计边界。阶段 5 的目标是先把
“知识模型 → 冻结题目 → 程序判分 → 证据 → 掌握”闭环跑通；复习中心见
`REVIEW_CENTER.md`，完整历史留给阶段 7。

## 模块职责

| 模块 | 职责 |
|---|---|
| `knowledge-model.js` | 载入 Subject / Course / KnowledgeNode / Item / Diagnostic，校验 ID、前置和拓扑序 |
| `tutor-protocol.js` | `tutor-protocol-v1` 数据契约：动作、问题、证据、流事件 |
| `teaching-engine.js` | 教学回合状态机、苏格拉底动作选择、程序判分、证据记录、掌握计算、协议解析 |
| `index.html` 知识点教学面板 | 内容加载、节点选择、外部前置诊断、AI 请求、证据落库、展示 |
| `content/大学数学/diagnostics.json` | 11 道外部前置诊断题，全部确定性判分 |

## 回合流程

```text
档案 course
  → 载入知识模型（subject / nodes / items / diagnostics）
  → 选择节点（默认最靠前未掌握）
  → 外部前置诊断（程序题库；7 天内通过可跳过）
  → 用户点“进入本节”
  → diagnose（模型提问，不评分）
  → 用户回答
  → 动作选择：clarify / scaffold / confront / confirm
      ├─ clarify / scaffold / confront：模型追问或提示，scaffold ≤3 轮
      └─ confirm：模型讲解一步
  → 冻结 QuestionSpec（题库优先；无题库时模型出题）
  → 用户作答
  → 程序判分（mcq / numeric / symbolic）
      ├─ correct → completed（写证据）
      ├─ incorrect / partial → repair（≤1 次）→ 同题重考
      │     ├─ correct → completed（independent=false，计 0.5）
      │     └─ incorrect → stopped
      └─ ungraded → clarify（≤1 次）→ 仍无法判分 → stopped
```

模型不能自行宣布完成：只有程序拿到确定性判分后才能进入 `completed`。

## 状态机

`TeachingEngine.createTurn(binding)` 的状态：

```text
idle
  → diagnosing → awaiting_diagnosis_answer → choosing_action
  → explaining → awaiting_check_answer → checking
      → completed
      → repairing → awaiting_recheck_answer → checking
      → needs_clarification → awaiting_recheck_answer → checking
      → stopped
```

终态：`completed / stopped / stale / cancelled / failed`，不可逆。
`attemptCount = 1 + repairCount + clarificationCount`；`scaffoldCount ≤ 3`。

## 苏格拉底动作选择

`chooseSocraticAction` 只用于检查前的对话阶段：

| 输入 | 动作 | 来源 |
|---|---|---|
| 回答为空或极短 | `clarify` | 程序规则 |
| 模型评价 correct | `confirm` | 程序规则 |
| 模型评价 ungraded/unknown，且尚未澄清 | `clarify` | 程序规则 |
| 模型评价 ungraded/unknown，已澄清 | `scaffold`（≤3） | 程序规则 |
| 模型评价 incorrect/partial | `scaffold`（≤3） | 程序规则 |
| 模型建议 confront，且已有学生原话 | `confront` | 模型建议（不作为证据） |
| scaffold 已 3 轮 | `stop` | 程序规则 |

`chooseCheckAction` 用于检查结果：correct → complete；incorrect/partial → repair；
ungraded → clarify。检查结果完全由程序判分决定，不经过上面的对话选择器。

## 判分

| 题型 | 规则 | verifiedBy |
|---|---|---|
| `mcq` | 规范化后精确匹配选项 | deterministic |
| `numeric` | 整数/小数/简单分数，相对容差 1e-9 | deterministic |
| `symbolic` | `nerdamer.simplify("(作答)-(答案)") === "0"` | deterministic |
| `free_response` | 程序不能独立判分 | none |
| `verification: model/none` | 程序不判分 | none |

- 题库题优先：`items.json` 的 10 道自编题按“最久未使用”轮换。
- 无题库节点：模型在 `explain` 响应里给出 `question`，程序用 `tutor-protocol.js` 校验并冻结，
  标注 `sourceRefs: ["model-generated"]`。模型不能事后改题或改答案键。
- `nerdamer` 懒加载自 jsdelivr（2.1.0，带 SRI）；加载或化简失败一律 `ungraded`，不崩溃。
- 模型自评保存在 `evidence.modelAssessment`；判分结果只认程序。

## 证据

`gxv2.evidence`：

```json
{
  "version": 1,
  "items": [{
    "courseId": "linear_systems",
    "nodeId": "LIN-SYS-01",
    "answer": "学生原话（500 字内）",
    "question": { "...冻结的 QuestionSpec..." },
    "evidence": { "...EvidenceDraft，含 result/verifiedBy/independent/hintsUsed/voided..." }
  }]
}
```

- 上限 500 条；满了拒绝新写入并提示，不静默删除。
- 外部前置诊断证据：`nodeId = "EXT:<course>:<前置>"`，`source: "diagnostic"`；
  不计入节点掌握。
- 写入失败时明确提示，掌握按已落库证据计算。

## 掌握

`masteryFor(evidenceItems, node)`，按证据实时计算，不单独持久化：

- `procedure`：最近 6 条可计分证据；
  - correct 且 independent=1；correct 但有提示/修复=0.5；partial=0.5；incorrect=0；
  - ≥6 条且均分 ≥0.6 → 已掌握。
- `concept`：阶段 5 只显示“待定性评定”，自动掌握留给阶段 6。
- `verifiedBy: none`、`ungraded`、`voided`、`source: diagnostic`、`EXT:*` 节点不计分。

## 数据安全

- `gxv2.evidence` 已进入 `full-data-export.js` 白名单和 `backup-validator.js` 校验：
  version 1、items 数组、≤500 条、每条 question/evidence 字段合法。
- `dataSchemaVersion` 仍为 1；这是新增可选键，不改变旧备份的 counts 结构。
- 本阶段不把整轮对话写入 `gx.*`；刷新只保证已落库证据不丢。

## 已知限制

- 模型生成的答案键可能出错；优先题库并标注 `model-generated`，但风险仍在。
- 模型协议不服从时安全停止，不写证据。
- 回合进行中刷新会丢失当前回合（已落库证据不丢）。
- 概念节点的定性自动评定仍未实现（阶段 6 只显示“待定性”）；复习中心见 `REVIEW_CENTER.md`。
- 旧“教学实验”仍保留，阶段 7 再统一入口。
- 新面板尚未逐项量 360px 窄屏。
