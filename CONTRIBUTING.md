# 贡献指南 · StudyThread 学脉

仓库暂名 ai-study-buddy。当前 V2 开发基线与默认 main 可能不同，先查看 docs/project/CURRENT_STATE.md 的最新维护记录和 Git 状态，再选择任务分支。不要从历史聊天记录推定最新基线。

## 开始工作

1. 阅读 AGENTS.md、适用的项目决策和 docs/architecture/DATA_SAFETY.md。
2. 运行 git status --short --branch 和 git rev-parse HEAD；确认没有覆盖未提交变更。使用独立分支或工作树，多个开发者明确文件所有权。
3. 实施最小范围的变更；同步更新相应测试。提交说明包含动机、影响范围、实际测试和剩余风险，通过 PR 审查后由负责人合并。

## 本地检查

需要 Node.js 与 npm。类型检查工具仅安装在 tools/typecheck，不是站点运行依赖。

```sh
npm ci --prefix tools/typecheck
npm --prefix tools/typecheck run typecheck
node tests/test_tutor_protocol.js
node tests/test_teaching_turn.js
node tests/test_ai_transport.js
node tests/test_teaching_engine.js
```

全量测试依赖仅在本地测试环境安装（根目录不得生成 package.json 或 lockfile）：

```sh
npm install jsdom@26.1.0 fake-indexeddb@6.2.2 playwright-core@1.51.1 --no-save --no-package-lock
node tests/run_all.js
```

浏览器回归还需与 Playwright 版本兼容的 Chromium（例如 `npx playwright-core install chromium`，以安装命令和环境为准）。运行 tests/browser_*.cjs 中适用的脚本，记录每个退出码。只使用模拟接口、合成学习记录和隔离浏览器上下文；不要在真实学习站点上运行恢复测试。

## 提交边界

- 不提交真实教材、私有学习记录、密钥或本地备份。
- 不提交 node_modules、编译产物、调试日志或浏览器缓存。
- 保留现有静态部署入口、历史记录、版权声明及用户数据格式；更改数据格式、仓库名称或部署必须单独批准。
- 未实际执行的检查明确标为未验证，不引用历史通过结果作为本轮证据。
