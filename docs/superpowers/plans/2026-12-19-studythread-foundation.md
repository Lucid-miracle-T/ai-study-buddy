# StudyThread TypeScript Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让首个真实教学协议模块有严格类型检查，建立清晰、可持续的协作入口，同时保持现有静态站和数据完全兼容。

**Architecture:** root 静态站不变；开发专用工具链在 tools/typecheck，TypeScript 类型在 src/core，运行时继续使用现有 UMD JS；先通过 JSDoc 和 noEmit 检查实际模块，再逐步迁移 TS 源码。

**Tech Stack:** JavaScript UMD, TypeScript 5.9.3（实施时验证实际可安装版本并锁定）、Node.js、现有 jsdom/fake-indexeddb、现有浏览器测试。

**Spec:** docs/superpowers/specs/2026-12-19-studythread-foundation-design.md

## Global Constraints

- 基线 e28f190a404c1176a1cea628ebf08c0831000170；只在 refactor/studythread-ts-foundation 实施。先确认本机是否有未推送的更新；远端作业不假设本机已同步。
- 不新增根目录 package.json、不修改部署入口、PWA、URL、数据键、备份版本/恢复语义；不改 index.html 及核心教学行为；不引入运行时依赖。
- 不直接修改 main，不正式更名、不部署、不强推、不删除历史或版权材料。遇到本机状态不明或测试不可运行，明确报告，不合并。
- 所有新增代码/文档配合现有 AGENTS.md；阅读 docs/project/、docs/architecture/DATA_SAFETY.md；只用合成测试数据。

## Review Focus

- 合法协议枚举与未识别值：类型检查拒绝拼错的常量；运行时继续拒绝未验证输入。
- 输入缺字段、null、错误数据类型：旧错误码与默认值不变；unknown 不绕过运行时校验。
- 历史备份 schema 1/2/3：仍能预检；恢复事务、写前备份和本机配置保留行为不变。
- 直接 script 全局与 Node require：UMD 两种入口返回相同导出，静态站无构建也可运行。
- 根目录/CDN/子路径：资源与站点配置不变，无新构建要求；测试分别通过。

## Task 1: 锁定基线并记录回归证据

**Files:** 读取 AGENTS.md、docs/project/CURRENT_STATE.md、docs/architecture/DATA_SAFETY.md、README.md；不改业务。

- [ ] 在隔离工作区 clone/checkout 指定远端分支；执行 `git status --short --branch`、`git rev-parse HEAD`、`git merge-base --is-ancestor e28f190a404c1176a1cea628ebf08c0831000170 HEAD`，确认干净且包含指定基线。询问或通过已授权本机环境确认是否有更新未推送版本；未知则保持独立分支，禁止合并。
- [ ] `node tests/test_tutor_protocol.js`、`node tests/test_teaching_turn.js`、`node tests/test_ai_transport.js`：记录退出码；若环境有已安装 jsdom/fake-indexeddb，则运行 `node tests/run_all.js`。记录实际 Node 及依赖版本，并检查测试脚本自身启动要求。
- [ ] 对照当前代码与数据安全文档，确认 formatVersion 2 / dataSchemaVersion 3、恢复范围、站点配置和本机配置保留规则。检查 git tree 中 book、video、content、vendor 的文件名/许可；不删除内容、不下载真实用户数据。

## Task 2: 建立可复现的开发专用检查

**Files:** 新建 tools/typecheck/package.json、package-lock.json、tsconfig.json；若需要新增 .gitignore 规则，只忽略该目录 node_modules。无根 package.json。

- [ ] 编写 package.json：private true；devDependency typescript 固定版本 5.9.3（若不可安装，报告后选择可验证版本并固定）；script typecheck = tsc -p tsconfig.json。使用 `npm install --prefix tools/typecheck --package-lock-only` 生成真实 lock，再 `npm ci --prefix tools/typecheck`。不得手写虚构 integrity。
- [ ] tsconfig: strict=true, noEmit=true, allowJs=true, checkJs=true, target=ES2020, module=CommonJS；include 仅 ../../src/core/tutor-protocol.types.ts、../../tutor-protocol.js、../../tests/types/tutor-protocol.types.test.ts。禁止扩大范围，禁止跳过协议文件。
- [ ] 执行 `npm --prefix tools/typecheck run typecheck` 记录初始诊断（首轮允许未通过，不能作为最终交付）。检查 `test ! -e package.json`；不得输出编译产物。

## Task 3: 对真实教学协议渐进类型化

**Files:** src/core/tutor-protocol.types.ts、tutor-protocol.js、tests/types/tutor-protocol.types.test.ts、tests/test_tutor_protocol.js（仅增加断言）。

**Interfaces:** Typed actions = diagnose | explain | check | repair | review | needs_clarification | completed；results = correct | incorrect | partial | unknown | ungraded；question types = mcq | numeric | symbolic | free_response；其余枚举严格按现有常量；协议版本字面量 tutor-protocol-v1。导出归一化 TutorTurnRequest、QuestionSpec、EvidenceDraft、TutorStreamEvent discriminated union（type 决定字段）。运行时各 validate 函数入参 unknown，返回对应 readonly 数据。允许当前接受的 hintsUsed 数字或 readonly unknown[]、modelAssessment readonly record 或 null，不扩大校验范围。

- [ ] 写 tests/types/tutor-protocol.types.test.ts：合法 TeachingAction = 'diagnose' 通过；@ts-expect-error 后的 'diagnos' 被拒绝；Result 允许 'ungraded'、拒绝 'passed'；text_delta 事件必须有 text，error 必须有 message；给 QuestionSpec 补字符串 difficulty 应拒绝；不可修改归一化 readonly 字段。使用编译器诊断验证正/负样例。
- [ ] 在既有 tests/test_tutor_protocol.js 增加运行时断言：对于 malformed null、缺失 required field、错误版本，保持 existing .code；validateEvidenceDraft 的默认 errorType/independent/attemptCount、null confidence/responseTimeMs 保持；流事件不应出现与 type 无关字段；浏览器 UMD 用 node:vm 独立 context 加载，断言 Object.keys(globalThis.TutorProtocol) 与 require 返回一致、合法输入输出一致（跨 realm 可 JSON 比较）。先跑现有测试，新增断言不得修改旧预期。
- [ ] 创建纯类型文件，枚举与字段直接依据 tutor-protocol.js；JSDoc @typedef import 类型、输入 unknown、运行时 helper 合法窄化、返回类型；如果需改变 helper 实现表达式，须等价且保留 Error.code、默认值、freeze、属性名和顺序。不得使用 @ts-ignore/@ts-nocheck 或无解释的 any；不把不可信数据强制转换成已验证类型。保持 UMD、CommonJS API 名称。
- [ ] `npm --prefix tools/typecheck run typecheck` 退出 0；`node tests/test_tutor_protocol.js` 退出 0；`node tests/test_teaching_turn.js`、`node tests/test_ai_transport.js`、`node tests/test_teaching_engine.js` 退出 0。对比基线未修改教学输入输出及持久化文件；如有偏差先纠正，不更新旧业务测试期望。
- [ ] commit 本任务相关文件；确认没有编译产物、node_modules、根 package.json 或 secrets。

## Task 4: 协作与对外文档

**Files:** README.md、AGENTS.md、CLAUDE.md、CONTRIBUTING.md、docs/project/CURRENT_STATE.md；不改 runtime metadata。

- [ ] README 首屏写 StudyThread · 学脉（开发中；仓库仍叫 ai-study-buddy），保留历史站点链接并明确默认 main 并非当前 V2；修正完整恢复只支持 schema 1/2/3、完整可恢复 formatVersion 2 的准确描述；不宣称真实用户/成本/教学效果。保留版权与配置说明。
- [ ] AGENTS.md 补充独立工作区、类型契约、单一职责、更新对应测试、先查 Git 状态和不迎合/客观原则；保留原文约束。CLAUDE.md 引用 AGENTS.md，不重复整份。CONTRIBUTING.md 记录实际安装命令、typecheck、纯单测、全量回归、如何开分支/PR；禁止提交真实教材、密钥和学习数据。
- [ ] CURRENT_STATE.md 增加本次基线、修改文件和实际验收结果；旧日志不覆盖，避免把历史通过当本次通过。提交文档。

## Task 5: 全量验收与合并前闸门

- [ ] 在隔离工作区运行 `npm --prefix tools/typecheck run typecheck`，`node tests/run_all.js`（通过现有方式安装 jsdom/fake-indexeddb，仅测试环境），记录通过数/失败数与命令；运行现有 browser_*.cjs 按脚本头部环境要求，重点 browser_restore、browser_full_data_export、browser_manual_import、browser_deploy_v2、browser_teaching_engine；记录失败和无法执行情况。
- [ ] git diff e28f190a404c1176a1cea628ebf08c0831000170...HEAD：确认未改 index.html、site-config.json、manifest.json、backup-validator.js、full-data-export.js、restore-runtime.js、现有学习内容及历史文件；根无 package.json。
- [ ] 复核新文档、类型边界、Git 状态；记录完整提交 SHA，列出不可验证项，确保未合并 main、未部署、未改真实仓库名。若全通过且本机较新版本已对齐，提议独立 PR 和后续改名/Pages 迁移方案；否则保留分支供回滚和审查。

## 后续（不在首轮内）

按收益/风险推进教学协议实际 .ts 源、teaching-engine、ai-transport，再到 backup/restore；每项有单独行为等价与数据安全门槛。仅在新的真实教学使用中确认价值后才扩大 UI 重构。正式仓库改名之前核查重名、外链、Pages、PWA scope、旧地址迁移与本地 remote；先确保学习数据完整备份和可恢复。
