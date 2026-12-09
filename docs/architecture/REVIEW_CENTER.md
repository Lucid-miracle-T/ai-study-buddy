# 知识点复习中心（阶段 6）

记录 `review-scheduler.js`、`review-model.js` 与闪卡页“知识点复习”区的设计边界。
阶段 6 的目标是把阶段 5 的 `gxv2.evidence` 接到掌握状态和复习计划，同时**不改变**
V1 `gx.cards` 的闪卡/错题含义。

## 模块职责

| 模块 | 职责 |
|---|---|
| `review-scheduler.js` | 封装 vendored `ts-fsrs 5.4.2`：评级映射、FSRS 排期、卡片序列化、同节去重、到期列表 |
| `review-model.js` | 从证据实时计算 `KnowledgeState`、最近证据、下一步建议、只读教材映射提示 |
| `vendor/ts-fsrs-5.4.2.umd.js` | MIT，72 KB UMD，全局 `FSRS`；许可证见 `vendor/ts-fsrs-5.4.2.LICENSE` |
| `index.html` 闪卡页 `#kreview` | 复习中心：到期知识点、V1 闪卡/错题入口、最近证据、下一步建议 |
| `gxv2.review` | 持久化复习项（FSRS card + 最近证据/会话） |

## 复习项

```json
{
  "version": 1,
  "items": [{
    "nodeId": "LIN-SYS-01",
    "courseId": "linear_systems",
    "card": {
      "due": "2026-12-10T00:00:00.000Z",
      "stability": 2.3, "difficulty": 2.1,
      "elapsed_days": 0, "scheduled_days": 0, "learning_steps": 1,
      "reps": 1, "lapses": 0, "state": 1,
      "last_review": "2026-12-09T00:00:00.000Z"
    },
    "lastEvidenceId": "ev-...",
    "lastSessionId": "s1",
    "lastRatedAt": "2026-12-09T00:00:00.000Z",
    "createdAt": "2026-12-09T00:00:00.000Z",
    "updatedAt": "2026-12-09T00:00:00.000Z"
  }]
}
```

- 上限 200 条（当前 22 个节点，足够）；满时拒绝新写入并提示。
- 只有程序判分证据（`verifiedBy: "deterministic"`）会更新排期；`ungraded`、`voided`、
  诊断证据都不更新。
- 评级映射：
  - correct 且独立 → `Good`
  - correct 但有提示/修复，或 partial → `Hard`
  - incorrect → `Again`
- 同一个学习节 30 分钟内的重复**练习**只更新 `lastEvidenceId`，不重复调用 FSRS，
  避免 stability 膨胀；从复习中心显式发起的 `source: "review"` 证据可以打破这个去重。

## KnowledgeState

`review-model.js` 在读取时计算，不单独持久化：

```text
unseen → learning → practicing → mastered → decaying
```

- `procedure`：
  - 无证据 → `unseen`
  - <6 条可计分证据 → `learning`
  - ≥6 且均分 <0.6 → `practicing`
  - ≥6 且均分 ≥0.6 → `mastered`
  - `mastered` 且复习已到期 → `decaying`
- `concept`：有证据只到 `qualitative`（待定性）；本轮不自动判掌握。
- `decaying` 表示“该复习”，不是“没学会”；衰减在读时计算，不落库。
- 下一步建议顺序：到期复习 → 继续 learning/practicing → 拓扑序下一个 unseen → 定性提示。

## 复习流程

- 复习中心点“去复习” → 切到课堂、打开知识点教学面板、选中节点。
- **跳过外部前置诊断**，直接出检查题：
  - 题库有题：用冻结的 `QuestionSpec`，不调用 AI；
  - 题库无题：模型只生成一道 `check` 题，不讲解；程序校验并冻结。
- 作答 → 程序判分 → 证据 `source: "review"` → 更新 `gxv2.review`。
- 错误仍允许修复 1 次；`ungraded` 只澄清 1 次；判不了不计掌握。

## 与 V1 闪卡/错题的关系

- 闪卡页同时展示：
  - 知识点复习区（`gxv2.review` + `gxv2.evidence`）；
  - 原 V1 闪卡/错题列表（`gx.cards`、Leitner 6 档、`w:1` 错题、连对三次毕业）。
- 两个队列的数据和调度互不改写；`gx.cards` 不新增字段，不迁移。
- 教材章节进度只做**只读标题匹配提示**（`textbook_mapping` vs `CH` 章节标题），
  找不到显示“未匹配”；不写 `PR`、不建映射。

## 数据安全

- `gxv2.review` 已进入 `full-data-export.js` 白名单和 `backup-validator.js` 校验：
  version 1、items 数组、≤200 条；FSRS card 字段类型/范围、ISO 日期。
- `dataSchemaVersion` 仍为 1；不新增导出 `counts` 字段。
- `ts-fsrs` 未载入时复习中心明确提示“复习模块未载入”，不伪造排期。
- 第三方声明见 `THIRD_PARTY_NOTICES.md`；`ts-fsrs` 为 MIT，vendored 版本锁定 5.4.2。

## 已知限制

- `concept` 定性掌握本轮不自动判定；只显示“待定性”，避免把一次模型回复当掌握。
- 无题库的 12 个节点复习时仍需模型出题，答案键风险与阶段 5 相同。
- 章节进度是标题匹配提示，不是稳定 ID 关联。
- 复习项上限 200；满时拒绝新写入，不静默删除。
- 360px 窄屏尚未逐项量。
