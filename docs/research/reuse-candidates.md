# AI Study Buddy V2 复用候选 fact sheet

- 调研日期：2026-12-09
- 约束：纯静态单页 `index.html`；无构建工具、无 npm 打包；项目 MIT；只复用 MIT / Apache-2.0 的 JS 库；AGPL 只参考思路，不复制代码。
- 方法：以 npm registry 元数据、GitHub 仓库与 LICENSE、官方 README/docs、jsDelivr 文件列表为准；体积为本地下载后 `gzip -9` 实测；对 ts-fsrs 5.4.2 UMD、mathjs 15.3.0 UMD、nerdamer 2.1.0 UMD、compute-engine 0.215.0 ESM 做了小规模运行验证（临时目录，未安装依赖、未改项目代码）。
- 说明：下文的“浏览器可用”指官方提供了可直接 `<script>` 引入的 UMD/IIFE 构建，或有官方文档说明的浏览器用法；运行验证是在 Node 中做的，不等于真实浏览器兼容性测试。

## 1. 结论先行

### 最值得用的 3 个库

1. **ts-fsrs 5.4.2（MIT）**：FSRS 调度直接用。5.4.2 明确带 UMD 构建，`window.FSRS`，72 KB raw / 14.7 KB gzip，零运行时依赖；空卡、Again/Hard/Good/Easy 四档评分、下次到期、复习日志都能算。最新版 6.0.1 已去掉 UMD，只能 ESM，且需要异步初始化（README 示例用 top-level await）和 `srs-kit` 子包，不适合“无构建”优先的页面。
2. **nerdamer 2.1.0（Apache-2.0）**：符号判等首选。`nerdamer.simplify("(左边)-(右边)").text() === "0"` 在多项式展开、平方差、三角恒等式、有理式约分等测试里都能判等；体积 698 KB raw / 179 KB gzip，和 mathjs 同一量级。局限是它仍是启发式化简，不是形式化证明；`buildFunction()` 会触发 CSP 的 `new Function`，应改用 `evaluate()`。
3. **mathjs 15.3.0（Apache-2.0）**：解析、数值求值、单位/矩阵最稳，文档和生态最好；但**不要把它当通用符号判等器**。实测 `simplify("2x+3x")` 能得 `5 * x`，`simplify("2x+3x-5x")` 能得 `0`，但 `(x+1)^2` 与 `x^2+2x+1`、`sin^2+cos^2` 与 `1`、`(x^2-1)/(x-1)` 与 `x+1` 都判不出来；`math.equal()` 不接受符号 Node。若只需要数值判分，mathjs 足够；若要代数等价，选 nerdamer。

### 不建议用

- **@cortex-js/compute-engine 0.215.0**：MIT、维护活跃、CAS 能力很强，但只有 ESM，jsDelivr `+esm` 全量包 5.99 MB raw / 1.82 MB gzip，且包内有 `new Function`；对单页静态应用太重。
- **algebrite 1.4.0**：MIT，有浏览器 bundle（851 KB raw / 168 KB gzip），但最后一次 npm 发布是 2021-04，bundle 内有 5 处 `eval(`，CSP 风险高，不建议新项目采用。
- **mathsteps 0.2.0**：Apache-2.0，但 npm 最后一次发布是 2017-10，仓库 `google/mathsteps` 已归档（最后 push 2023-06），依赖 mathjs 3.11.2，无浏览器 bundle，属于“死项目”。
- **专门的 JS BKT 库**：没有找到维护中的、浏览器可用的、专注 BKT 的成熟库；OATutor 的 BKT 核心只有 14 行（MIT），自己写更合适。
- **Mathua 内容、当前 OpenStax 内容**：都是 CC BY-NC-SA 4.0，NC + SA 与 MIT 项目的可复用/可商用目标冲突，不能直接并入。
- **AGPL 项目**：只参考算法思路，不复制代码；不要把 AGPL 代码片段贴进 MIT 仓库。

### 内容侧一句话

中文高中数学最值得看的是 **LibreMath（内容 CC BY 4.0，偏概念讲解）** 和 **gaoshuV3（Apache-2.0，567 题 + 81 个交互模型，覆盖人教 A 版 2019 全部 73 节）**；**cn-math-taxonomy（CC BY-NC 4.0，17,104 题）** 题库大但限非商业；**OATutor 内容（CC BY 4.0）** 是英文美式大学代数/预科内容，适合参考 JSON 结构与提示/脚手架设计，不适合直接做中文高中数学。

## 2. 对比表

### 2.1 JS 库

| 库 / 版本 | License | 浏览器可用性 | 体积（raw / gzip） | 能解决 | 不能解决 | 建议 |
|---|---|---|---|---|---|---|
| ts-fsrs 5.4.2 | MIT | 官方 UMD `dist/index.umd.js`，全局 `FSRS`；也有 ESM | 72.0 KB / 14.7 KB | FSRS-6 调度：`createEmptyCard`、`fsrs().repeat()` 四档预览、`next()` 评分、下次到期、复习日志 | FSRS-7；v6 新 API | **首选**（纯静态无构建） |
| ts-fsrs 6.0.1 | MIT | 仅 ESM/CJS，无 UMD；jsDelivr `+esm` 可用，但需异步初始化（README 示例用 top-level await），且依赖 `srs-kit` 子包 | 39.9 KB / 12.3 KB（不含子包） | FSRS-3~7，默认 FSRS-7；`DefaultScheduler()`、`newCard`、`preview`、`review` | 经典 `<script>` 直接用；包 engines 要求 Node >=24；浏览器未官方声明 | 需要 FSRS-7 时再上，先做浏览器实测 |
| mathjs 15.3.0 | Apache-2.0 | 官方 UMD `lib/browser/math.js`，全局 `math` | 654 KB / 177 KB | 表达式解析、数值求值、单位/矩阵、简单同类项化简、`rationalize` 多项式展开 | 通用符号等价；展开/因式分解/三角恒等式；`equal` 不接受符号节点 | 可选：解析/数值；不要单独用于判等 |
| nerdamer 2.1.0 | Apache-2.0 | 官方 UMD `dist/bundle.js`，全局 `nerdamer`；README 给出 `<script>` 用法 | 698 KB / 179 KB | 符号化简、展开/因式分解、解方程、求导/积分；`simplify(a-b)` 判等 | 形式化证明；CSP 下 `buildFunction()`；复杂表达式性能边界 | **首选符号判等** |
| algebrite 1.4.0 | MIT | 官方浏览器 bundle `dist/algebrite.bundle-for-browser.js`，全局 `Algebrite` | 851 KB / 168 KB | 符号 CAS、求导/积分等 | 2021 后无更新；bundle 含 `eval(`，CSP 风险 | 不建议 |
| mathsteps 0.2.0 | Apache-2.0 | 无浏览器 bundle；CommonJS | 未测（依赖 mathjs 3） | 有限代数步骤讲解 | 已归档；依赖 mathjs 3；不适合新项目 | 不建议 |
| @cortex-js/compute-engine 0.215.0 | MIT | 仅 ESM；jsDelivr `+esm` 可用 | 5.99 MB / 1.82 MB | 强 CAS：化简、有理式约分、LaTeX 解析；`isSame` 可判部分等价 | 体积过大；无 UMD；无 `expand`；符号 `isEqual` 常为 undefined | 不建议 |
| BKT（OATutor / pyBKT / 自写） | MIT（OATutor、pyBKT） | OATutor 代码可移植；pyBKT 是 Python | OATutor 核心 14 行 | 标准 BKT 掌握度更新 | 没有维护中的浏览器专用库 | **自写**，参考 OATutor/pyBKT |

> 体积说明：raw 为文件字节数，gzip 为 `gzip -9` 后的字节数；KB/MB 按十进制换算；mathjs 654 KB 是官方已压缩的浏览器 UMD；compute-engine 5.99 MB 是 jsDelivr `+esm` 全量包，若用 bundler tree-shake 可能更小，但本项目无 bundler。

### 2.2 内容

| 资源 | License | 语言 / 课标 | 规模 | 能否进 MIT 项目 | 建议 |
|---|---|---|---|---|---|
| OATutor-Content | CC BY 4.0 | 英文为主（含瑞典语 1 本）；美国大学代数/预科微积分/统计/微积分 | 多本 OpenStax 教材的题目 + 提示 + 脚手架，JSON | 可以，需署名 + 许可证链接 + 标明修改；内容仍为 CC BY 4.0 | 参考 JSON 结构与提示/脚手架设计；不适合直接做中文高中数学 |
| Mathua content | CC BY-NC-SA 4.0 | 英文；OpenStax 改编 + Algebrica/ORCCA | 多课程 | **不可直接并入**（NC + SA；非商业也需单独标注） | 不复制内容；代码 MIT 可参考 |
| OpenStax 现行版 | CC BY-NC-SA 4.0 | 英文；美式大学/高中先修 | Algebra & Trigonometry 2e、Precalculus 2e、College Algebra 2e、Calculus Vol 1 等 | **不可直接并入**（NC + SA；旧版 CC BY 另论） | 不复制；逐书核对版权页 |
| OpenStax 旧版（原 CC BY 4.0） | CC BY 4.0 | 英文 | 历史版本 | 可以，需署名 | 语言/课标不匹配，翻译与课标映射成本高 |
| LibreMath | 内容 CC BY 4.0；代码 MIT | 中文；人教 A 版（高中）等 | 全站 1,130 篇，高中 127 篇，教材同步 480 篇 | 可以，需署名并链接回原页面 | **最适合中文概念讲解**；不是题库 |
| gaoshuV3 | Apache-2.0 | 中文；人教 A 版 2019 | 81 个交互模型、567 题、73/73 节 | 可以，保留版权与许可声明 | **最适合中文题库/交互模型**；规模不大 |
| cn-math-taxonomy | CC BY-NC 4.0 | 中文；人教 A 版 2019 | 4,234 知识点、6,671 先修关系、17,104 题 | **不可直接并入**（NC；商业需单独授权） | 仅非商业原型可考虑；不要并入 MIT 分发 |
| Wikibooks 高中數學（版聊式） | CC BY-SA 4.0 | 中文 | 社区教材 | 不可以直接并入（SA） | 参考；不并入 MIT |
| FrogGuaGuaGua/HighSchoolMathematics | MIT | 中文 | 全书 PDF/LaTeX | 可以，保留版权声明 | 参考书，不是题库 |

## 3. 每个候选的细节与一手链接

### 3.1 ts-fsrs

**事实**

- npm 包名：`ts-fsrs`；最新版 **6.0.1**（2026-11-22）；License **MIT**（Copyright (c) 2026 Open Spaced Repetition）。
- v6 入口：`dist/index.mjs` / `dist/index.cjs`，`type: module`；依赖 `@open-spaced-repetition/srs-kit@1.0.1`；`engines.node >= 24.0.0`；README 示例使用 top-level await。
- v6 支持 FSRS-3 / 4 / 4.5 / 5 / 6 / 7，默认 FSRS-7。
- v5 最新 **5.4.2**（2026-09-01）；License MIT；**零运行时依赖**；`exports["."].umd = "./dist/index.umd.js"`；UMD 全局名 `FSRS`；支持 FSRS-6。
- v5.4.2 UMD 实测：72,009 B raw / 14,749 B gzip；`grep` 未发现 `eval(` 或 `new Function`，CSP 风险低；仍需在目标浏览器/目标 CSP 下实测。
- v5 `+esm` 23,013 B raw / 7,493 B gzip，自包含；v6 `+esm` 39,944 B raw / 12,320 B gzip，但会继续 `import` `@open-spaced-repetition/srs-kit@1.0.1/+esm` 等子包。

**基本 API（v5，已在 Node 中跑通）**

```js
const { fsrs, createEmptyCard, Rating, generatorParameters } = FSRS;

const scheduler = fsrs(generatorParameters({ enable_fuzz: false }));
const now = new Date();
const card = createEmptyCard(now);

// 四档预览
const rec = scheduler.repeat(card, now);
rec[Rating.Again].card.due; // 立即可复习
rec[Rating.Hard].card.due;
rec[Rating.Good].card.due;
rec[Rating.Easy].card.due;

// 真正提交一档
const result = scheduler.next(card, now, Rating.Good);
result.card.due;            // 下次到期
result.card.scheduled_days; // 间隔天数
result.log;                 // 复习日志
```

实测默认参数（无 fuzz）下：新卡 `Again` 到期 +1 分钟、`Hard` +6 分钟、`Good` +10 分钟、`Easy` +8 天；状态从 `New(0)` 进入 `Learning(1)` 或 `Review(2)`。这说明四档评分和到期计算都正常。

**基本 API（v6）**

```js
import { DefaultScheduler, Rating } from 'ts-fsrs';

const scheduler = await DefaultScheduler(); // 异步，默认 FSRS-7
const card = scheduler.newCard({ now });
const preview = scheduler.preview({ card, now }); // Again/Hard/Good/Easy
const result = scheduler.review({ card, grade: Rating.Good, now });
result.card.due;
result.revlog;
```

**无 bundler 的用法**

- 首选：经典脚本 + UMD。

```html
<script src="https://cdn.jsdelivr.net/npm/ts-fsrs@5.4.2/dist/index.umd.js"
        integrity="sha384-i45WWZuHT8d0SsGTvLVWyTzhdBv5HC8FV4XO+Lh5VBFpzLoqhoqwKFxc+Vqa/1SA"
        crossorigin="anonymous"></script>
<script>
  const { fsrs, createEmptyCard, Rating } = FSRS;
</script>
```

- 备选 CDN：unpkg 同路径可用（实测 200，72,009 B）；npmmirror 的 `files/` 路径在调研时返回 403，暂不作为 ts-fsrs 的兜底源。
- 若要 v6：只能用 `<script type="module">` + `https://cdn.jsdelivr.net/npm/ts-fsrs@6.0.1/+esm`，需要异步初始化（README 示例用 top-level await）和子包加载；没有 UMD，不能直接挂 `window`。对当前页面的经典脚本体系来说，代价明显大于收益。
- 若要完全离线：把 72 KB 的 UMD 文件 vendored 到仓库（例如 `vendor/ts-fsrs-5.4.2.umd.js`），保留 LICENSE；这是本项目里最值得 vendored 的库。

**一手链接**

- npm：https://www.npmjs.com/package/ts-fsrs
- GitHub：https://github.com/open-spaced-repetition/ts-fsrs
- v6 README：https://github.com/open-spaced-repetition/ts-fsrs/blob/main/packages/fsrs/README.md
- v5.4.2 README：https://github.com/open-spaced-repetition/ts-fsrs/blob/v5.4.2/packages/fsrs/README.md
- LICENSE：https://github.com/open-spaced-repetition/ts-fsrs/blob/main/LICENSE
- v5.4.2 UMD：https://cdn.jsdelivr.net/npm/ts-fsrs@5.4.2/dist/index.umd.js
- npm 元数据（版本/依赖/engines）：https://registry.npmjs.org/ts-fsrs

### 3.2 mathjs

**事实**

- npm 包名：`mathjs`；最新版 **15.3.0**（2026-11-23）；License **Apache-2.0**；仓库 `josdejong/mathjs`，约 15k stars。
- 浏览器构建：`lib/browser/math.js`，UMD，全局 `math`；`unpkg` 字段指向它；实测 654,054 B raw / 176,774 B gzip。
- 包内还有 `lib/esm/number.js` 等细粒度入口，但需要 bundler/import map；本项目无构建，直接用 UMD 最省事。
- `NOTICE` 文件存在：https://github.com/josdejong/mathjs/blob/develop/NOTICE

**能做什么（实测）**

```js
math.parse("2x+3x");                 // 解析，支持隐式乘法
math.simplify("2x+3x").toString();   // "5 * x"
math.simplify("2x+3x-5x").toString();// "0"
math.evaluate("2x+3x", { x: 2 });    // 10
math.rationalize("(x+1)^2").toString();
// "x ^ 2 + 2 * x + 1"
```

**不能做什么（实测）**

- `math.equal(math.parse("2x+3x"), math.parse("5x"))` 直接抛错：
  `Unexpected type of argument in function equalScalar (expected: number or Complex or BigNumber or bigint or Fraction or Unit or boolean or string, actual: Node | OperatorNode, index: 0)`。
  也就是说，`equal` 是数值/单位比较，不是符号等价。
- `simplify("(x+1)^2")` 仍是 `(x + 1) ^ 2`，不会展开；`simplify("x^2+2x+1")` 仍是 `x ^ 2 + 2 x + 1`；两者相减也不会化简到 0。
- `simplify("sin(x)^2+cos(x)^2")` 不会变成 1。
- `simplify("(x^2-1)/(x-1)")` 不会约成 `x+1`；`rationalize("(x^2-1)/(x-1)")` 也保持原样。
- 官方文档明确 `simplify` 是“按规则列表反复替换”的规则引擎，不是完整 CAS；可以自定义 `simplify.rules`，但这是额外的规则工程。

**结论**

- 适合：解析用户输入、数值求值、单位/矩阵、简单同类项检查、多项式展开（`rationalize`）。
- 不适合：把“两个代数式是否等价”直接交给 mathjs。高中数学判分若涉及展开、因式分解、三角恒等、有理式约分，mathjs 单独不够。
- 若只要数值判分：mathjs 足够，且生态最好。
- 若要符号判等：用 nerdamer；mathjs 只在需要数值/单位/矩阵时再加。

**一手链接**

- npm：https://www.npmjs.com/package/mathjs
- GitHub：https://github.com/josdejong/mathjs
- 浏览器构建：https://cdn.jsdelivr.net/npm/mathjs@15.3.0/lib/browser/math.js
- `simplify` 文档：https://mathjs.org/docs/reference/functions/simplify.html
- `rationalize` 文档：https://mathjs.org/docs/reference/functions/rationalize.html
- LICENSE：https://github.com/josdejong/mathjs/blob/develop/LICENSE
- NOTICE：https://github.com/josdejong/mathjs/blob/develop/NOTICE

### 3.3 nerdamer

**事实**

- npm 包名：`nerdamer`；最新版 **2.1.0**（2026-11-20）；License **Apache-2.0**；仓库 `jiggzson/nerdamer`，约 567 stars。
- 浏览器构建：`dist/bundle.js`，webpack UMD，全局 `nerdamer`；README 直接给出 `<script src="./node_modules/nerdamer/dist/bundle.js"></script>` 用法；实测 698,469 B raw / 178,643 B gzip。
- Nerdamer 2 是 TypeScript 重写，要求 Node 18+ 或支持 BigInt 的浏览器；`nerdamer(...)` 接收两个参数；结果保留类型。
- `buildFunction()` 会在运行时创建 JS 函数；README 明确：若 CSP 禁止，改用 `evaluate()`。bundle 内检测到 5 处 `new Function`，正常 `parse/simplify/evaluate` 是否触发需在目标 CSP 下实测；不要用 `buildFunction()`。

**能做什么（实测）**

```js
nerdamer("x^2+2*x+1").text();       // "1+2*x+x^2"
nerdamer("(x+1)^2").text();         // "(1+x)^2"

nerdamer.simplify("(x+1)^2-(x^2+2*x+1)").text(); // "0"
nerdamer.simplify("(a^2-b^2)-((a-b)*(a+b))").text(); // "0"
nerdamer.simplify("(sin(x)^2+cos(x)^2)-1").text(); // "0"
nerdamer.simplify("((x^2-1)/(x-1))-(x+1)").text(); // "0"
nerdamer.simplify("sin(x)^2+cos(x)^2").text();     // "1"
```

这组测试覆盖了高中数学最常见的判等场景：多项式展开、平方差、三角恒等式、有理式约分。nerdamer 是本次调研里“每 KB 判等能力”最强的库。

**局限**

- 化简仍是启发式，不是形式化证明；对含参数、定义域、绝对值、根式、分段函数等，需要额外做定义域检查或数值抽样。
- 结果格式/顺序不保证与输入一致；判等时应比较 `simplify(a-b).text() === "0"`，不要直接比较字符串。
- 复杂表达式可能变慢；需要给判等设置超时/降级策略。
- CSP 下不要用 `buildFunction()`；用 `evaluate()`。
- v2 是较新的重写，生态/教程不如 mathjs 多；上线前用真实题库做回归测试。

**一手链接**

- npm：https://www.npmjs.com/package/nerdamer
- GitHub：https://github.com/jiggzson/nerdamer
- README（浏览器用法、BigInt、buildFunction/CSP）：https://github.com/jiggzson/nerdamer/blob/master/README.md
- 浏览器 bundle：https://cdn.jsdelivr.net/npm/nerdamer@2.1.0/dist/bundle.js
- LICENSE：https://github.com/jiggzson/nerdamer/blob/master/LICENSE.md

### 3.4 algebrite

**事实**

- npm 包名：`algebrite`；最新版 **1.4.0**；License **MIT**；最后一次 npm 发布 **2021-04-14**。
- 官方浏览器 bundle：`dist/algebrite.bundle-for-browser.js`，全局 `Algebrite`；实测 850,597 B raw / 167,710 B gzip。
- README 仍介绍浏览器构建；但 npm 包已多年未更新。
- bundle 内检测到 5 处 `eval(`；当前 CSP 没有 `unsafe-eval`，存在被拦截的风险。运行时未做浏览器实测。

**结论**

- 能力上它是完整 CAS，但维护停滞、体积大于 nerdamer、CSP 风险更高；没有理由优先于 nerdamer。
- 不建议新项目采用；如果已有代码依赖它，再单独评估。

**一手链接**

- npm：https://www.npmjs.com/package/algebrite
- GitHub：https://github.com/davidedc/Algebrite
- 浏览器 bundle：https://cdn.jsdelivr.net/npm/algebrite@1.4.0/dist/algebrite.bundle-for-browser.js
- LICENSE：https://github.com/davidedc/Algebrite/blob/master/LICENSE

### 3.5 mathsteps

**事实**

- npm 包名：`mathsteps`；最新版 **0.2.0**；License **Apache-2.0**；npm 最后一次发布 **2017-10-27**。
- GitHub 仓库已从 `socraticorg/mathsteps` 迁移到 `google/mathsteps`，**已归档**，最后 push 2023-06-26。
- 依赖 `mathjs@3.11.2`（非常旧）；CommonJS，无浏览器 bundle。
- 它的定位是“分步代数讲解”，不是通用 CAS；能力范围有限。

**结论**

- 不建议；如果要做步骤讲解，自己写教学步骤层，或参考它的思路，不要引入这个老依赖。

**一手链接**

- npm：https://www.npmjs.com/package/mathsteps
- GitHub（归档）：https://github.com/google/mathsteps

### 3.6 @cortex-js/compute-engine

**事实**

- npm 包名：`@cortex-js/compute-engine`；最新版 **0.215.0**（2026-12-08）；License **MIT**；仓库 `cortex-js/compute-engine`，维护活跃。
- 只有 ESM 构建（`dist/esm-min/compute-engine.js` 及 chunks），没有 UMD；`unpkg` 字段指向 ESM 入口。
- jsDelivr `+esm` 全量包实测 5,987,467 B raw / 1,820,395 B gzip；包含 integration rules 等大块。
- 包内检测到 3 处 `new Function`，CSP 下需注意。

**能力（实测）**

```js
const engine = new ComputeEngine();
engine.parse("2x+3x").simplify().toString();        // "5x"
engine.parse("2x+3x-5x").simplify().toString();     // "0"
engine.parse("(a-b)(a+b)").simplify().toString();   // "a^2 - b^2"
engine.parse("(x^2-1)/(x-1)").simplify().toString();// "x + 1"
engine.parse("2(x+3)").simplify().isSame(
  engine.parse("2x+6").simplify()
); // true
```

但它对 `(x+1)^2` 与 `x^2+2x+1` 的 `isSame` 仍是 `false`（没有 `expand` 方法），符号 `isEqual` 返回 `undefined`；它的强项是有理式化简，不是所有代数等价。

**结论**

- 能力很强，但对“纯静态单页、无 bundler”来说体积不可接受：1.82 MB gzip 是全量包，且只能 ESM。
- 不建议作为主判等库；如果未来要做懒加载的高级判分器，再单独评估。

**一手链接**

- npm：https://www.npmjs.com/package/@cortex-js/compute-engine
- 文档：https://cortexjs.io/compute-engine/
- GitHub：https://github.com/cortex-js/compute-engine
- LICENSE：https://github.com/cortex-js/compute-engine/blob/main/LICENSE

### 3.7 JS BKT 库

**结论：没有找到维护中的、浏览器可用的、专注 BKT 的成熟库。**

调研到的相关项目：

- **OATutor（MIT）**：`src/models/BKT/BKT-brain.js` 是一个 14 行的标准 BKT 更新函数：先按答对/答错计算后验掌握概率，再按 `probTransit` 转移。代码短、可读，适合作为参考实现；OATutor 整体是 React/Firebase 项目，不是独立 BKT 库。
- **pyBKT（MIT，Python）**：`CAHLR/pyBKT`，约 296 stars，维护活跃，是 BKT 及其扩展的参考实现；不是 JS，不能直接在浏览器用。
- **@demystify/play-learn 0.2.0（Apache-2.0，2026-08-08）**：一个 on-device 学习引擎，包含 FSRS 调度、item-Elo 和 BKT mastery；依赖 `ts-fsrs ^5.4.1`；不是专注 BKT 的独立库，且很新。
- **masterytrace-cli 0.1.3（MIT）**：Node CLI，拟合 BKT / 2PL IRT，依赖 `zod`、`commander`；不是浏览器库。
- **learngraph 0.9.0（Apache-2.0）**：包含 BKT 的学习路径引擎，依赖 `zod`、`hono`，偏服务端。

**建议**

- 自己写一个 50~100 行的 BKT 模块：输入 `probMastery`、`probTransit`、`probSlip`、`probGuess`，按答对/答错更新；再加“连续答对 N 次视为掌握”等教学策略。
- 参考 OATutor 的 MIT 实现（保留 attribution）或 pyBKT 的公式；这正好符合“教学/证据/协议层自己写”的原则。

**一手链接**

- OATutor BKT：https://github.com/CAHLR/OATutor/blob/main/src/models/BKT/BKT-brain.js
- OATutor LICENSE：https://github.com/CAHLR/OATutor/blob/main/LICENSE
- pyBKT：https://github.com/CAHLR/pyBKT
- @demystify/play-learn：https://www.npmjs.com/package/@demystify/play-learn
- masterytrace-cli：https://www.npmjs.com/package/masterytrace-cli

### 3.8 开放许可内容

#### OATutor content（CC BY 4.0）

- 仓库：https://github.com/CAHLR/OATutor-Content
- README 明确：仓库内所有内容采用 **CC BY 4.0**；每个 JSON 文件内标注 authoring organization 与 license。
- 样例文件 `content-pool/a005bd5real1/a005bd5real1.json` 的 `license` 字段为 `https://creativecommons.org/licenses/by/4.0/ <CC BY 4.0>`，`oer` 指向 OpenStax Precalculus 的旧版页面。
- 内容范围：Elementary Algebra 2e、Intermediate Algebra 2e、College Algebra 2e with Corequisite Support、Introductory Statistics 2e、Calculus Volume 1、Pre-Calculus Essentials、Matematik 4（瑞典语）。**英文、美式大学/预科课程顺序**。
- 结构：题目 + steps + tutoring pathway + hint/scaffold；对我们设计“题目 JSON / 提示链 / 脚手架”很有参考价值。
- 是否适合中文高中数学：**不适合直接使用**。语言、课标、术语、题目风格都不匹配；翻译和课标映射成本高。适合参考结构与交互，不适合复制题干。
- 注意：OATutor 的 CC BY 4.0 是它自己对改编内容的授权；从样例看，底本指向旧版 OpenStax（当时为 CC BY）。使用前逐文件核对 `license` 字段，不要假定所有文件都和顶层 README 一致。

#### Mathua content（CC BY-NC-SA 4.0）

- 许可页：https://mathua.com/licenses
- 第三方 notices：https://github.com/chuma-beep/mathua/blob/main/THIRD_PARTY_NOTICES.md
- Mathua **代码 MIT**；**改编课程内容 CC BY-NC-SA 4.0**（来自 OpenStax 的 Prealgebra、Precalculus 2e、Calculus Volume 1），另有 Algebrica 内容 CC BY-NC 4.0、ORCCA 内容 CC BY 4.0。
- 为什么不能直接进 MIT 项目：
  - **NC（NonCommercial）**：不能用于“主要目的为商业利益或金钱报酬”的场景；付费课程、付费 App、机构收费服务都可能触发。
  - **SA（ShareAlike）**：改编后的课程内容必须以相同或兼容许可证（CC BY-NC-SA 4.0）发布，不能改成 MIT。
  - MIT 只覆盖代码，不覆盖这些内容；把内容打包进 MIT 仓库会造成“混合许可”分发，下游用户不能把整体当 MIT 用。即使项目本身非商业，也会给再分发和商业化留下法律不确定性。
- 结论：**不复制 Mathua 的课程内容**；如果只参考它的代码结构（MIT），保留 MIT 声明即可。

#### OpenStax（现行 CC BY-NC-SA 4.0；旧版 CC BY 4.0）

- 官方博客：https://openstax.org/blog/openstax-licensing（2026 年 4 月宣布全库转向 CC BY-NC-SA 4.0，少量例外）
- 现行教材页脚示例：https://openstax.org/books/algebra-and-trigonometry-2e/pages/1-introduction-to-prerequisites
  - 页脚写明：`© Jun 12, 2026 OpenStax`；`Creative Commons Attribution-NonCommercial-ShareAlike 4.0 (CC BY NC-SA) license`；链接到 `creativecommons.org/licenses/by-nc-sa/4.0/`。
- GitHub LICENSE：https://github.com/openstax/osbooks-college-algebra-bundle/blob/main/LICENSE
  - 文件头为 `Attribution-NonCommercial-ShareAlike 4.0 International`。
  - 该文件的 commit 历史显示 2026-03-18 的提交信息为 `updating preface and repo to CC BY NC-SA`。
- 旧版：CC 许可证不可撤销（Creative Commons FAQ：https://creativecommons.org/faq/#can-i-change-the-license-terms-or-revoke-the-license ）；2026 年 3 月前发布、原先标注 CC BY 4.0 的版本仍可按 CC BY 4.0 使用，但需要逐书核对版权页。不能把“旧版 CC BY”当成“现行版也是 CC BY”。
- 语言/课标：英文；美式高中/大学先修/大学基础课顺序（Algebra and Trigonometry、Precalculus、College Algebra、Calculus 等）。**没有发现对应中国高中数学课标（人教 A 版/新课标）的官方教材**；公开信息显示 OpenStax 官方本地化以西班牙语、波兰语为主，中文版本多为第三方/AI 翻译，不是官方版本。
- 结论：现行版不能进 MIT 项目（NC+SA）；旧版 CC BY 理论上可以，但语言和课标不匹配，翻译/改编成本高，不如直接用中文开放资源。

#### 中文高中数学开放资源

**LibreMath（内容 CC BY 4.0，代码 MIT）**

- 关于：https://libremath.cn/about/
- 许可说明：https://libremath.cn/license/
- 规模：全站 1,130 篇；高中 127 篇；教材同步 480 篇，覆盖 7 个教材版本，包括人教 A 版（高中）。
- 许可：内容 CC BY 4.0，可共享/改编，必须注明出处并链接回原页面；代码 MIT。
- 适用：概念辨析、定理推导、公式速查、易错点、FAQ；**不是题库**，适合做讲解/知识卡内容。
- 注意：CC BY 4.0 允许商用，但要按它的引用规范注明“出版社版本（审定年份）年级册 章节”，并链接回原页面。

**gaoshuV3（Apache-2.0）**

- 仓库：https://gitcode.com/qzp001/gaoshuV3
- 规模：81 个单文件 HTML 交互模型，覆盖人教 A 版（2019）必修 + 选择性必修全部 73 节；567 道题，每题带“设/代/算/收”错因断点标记；81 套教师包。
- 许可：Apache-2.0；README 明确“教学使用、校内分发、二次修改都可以，保留版权与许可声明即可”；不允许用项目/作者名义做招生宣传或承诺提分。
- 适用：中文高中数学题库 + 交互模型 + 错因标签；是本次调研里**唯一规模可观、许可为 Apache-2.0 的中文高中数学题目资源**。
- 注意：规模不大（567 题）；内容质量/课标覆盖未逐题审计；使用前抽样核对题目与答案。

**cn-math-taxonomy（CC BY-NC 4.0）**

- 仓库：https://github.com/xiaoyang111222/cn-math-taxonomy
- 规模：11 学科、4,234 知识点、6,671 条先修关系、17,104 道题；数学对齐人教 A 版（2019）必修 + 选择性必修。
- 许可：CC BY-NC 4.0；个人学习、教学、研究免费，商业使用需单独授权。
- 适用：非商业原型、知识图谱/先修关系参考；**不能**并入 MIT 商业分发。
- 注意：题库大，但 NC 条款与 MIT 项目的可商用目标冲突；如果只是内部研究/演示，可单独标注 license 使用，不要混入 MIT 代码分发。

**Wikibooks 高中數學（版聊式）（CC BY-SA 4.0）**

- 页面：https://zh.wikibooks.org/wiki/%E9%AB%98%E4%B8%AD%E6%95%B8%E5%AD%B8%EF%BC%88%E7%89%88%E8%81%8A%E5%BC%8F%EF%BC%89
- 页脚链接到 `creativecommons.org/licenses/by-sa/4.0/deed.zh`；CC BY-SA 4.0，衍生作品需同许可证。
- 适用：参考/阅读；不建议并入 MIT 项目。

**FrogGuaGuaGua/HighSchoolMathematics（MIT）**

- 仓库：https://github.com/FrogGuaGuaGua/HighSchoolMathematics
- 内容：《工程师视角下的高中数学》全书 PDF/LaTeX，MIT；约 399 stars。
- 适用：参考书/讲义；不是题库。MIT 用于 prose 不太常见，但仍允许复用，需保留版权与许可声明。

**结论**

- 有中文高中数学开放资源，但**没有找到“纯 CC BY 4.0 或 Apache-2.0、规模大、exam-style 题库”的完美组合**。
- 许可最干净、最适合 MIT 项目的是 **LibreMath（CC BY 4.0，概念讲解）** 和 **gaoshuV3（Apache-2.0，567 题 + 模型）**。
- 题库最大的是 **cn-math-taxonomy（CC BY-NC 4.0，17,104 题）**，但 NC 限制使其不适合商业 MIT 分发。
- 不要直接复制 Mathua / 现行 OpenStax 的 NC-SA 内容；不要复制 AGPL 代码。

## 4. 对“纯静态无构建”约束的落地建议

### 4.1 CDN vs vendored vs 不用

| 方案 | 适合的库 | 优点 | 代价 | 建议 |
|---|---|---|---|---|
| CDN（jsDelivr 主源 + unpkg 兜底） | ts-fsrs 5.4.2 UMD、mathjs 15.3.0 UMD、nerdamer 2.1.0 UMD | 零构建、仓库小、和现有 marked/KaTeX/DOMPurify 模式一致 | 依赖网络；需维护 SRI/版本；国内访问需兜底 | **默认方案** |
| vendored（把 UMD 放进仓库） | ts-fsrs 5.4.2 优先；nerdamer 次之 | 离线/PWA 稳；版本固定；无 CDN 波动 | 仓库变大；要自己保留 LICENSE；更新要手动 | 需要离线时，**只 vendor ts-fsrs**；nerdamer 视离线需求再定 |
| 不用库 | BKT、教学/证据/协议层 | 最可控；符合“自己写教学层” | 需要自己实现和测试 | **BKT 自写**；符号判等不要自己从零写 |

### 4.2 具体落地顺序

1. **ts-fsrs 5.4.2 UMD**：放在使用它的代码之前即可，建议和现有 CDN 脚本放在同一区域。用 jsDelivr 主源 + unpkg 兜底；SRI 可用上面给出的 `sha384-...`。如果做 PWA/离线，vendor 72 KB 的 UMD。
2. **nerdamer 2.1.0 UMD**：只在需要符号判等时加载；用 jsDelivr 主源 + unpkg 兜底；不要调用 `buildFunction()`；判等逻辑用 `simplify(a-b)` 并检查 `"0"`，再加数值抽样/定义域检查兜底。加载 698 KB 的库要有懒加载或“按需启用”的策略，避免首屏变慢。
3. **mathjs 15.3.0 UMD**：如果只需要数值求值/单位/矩阵再加；不要为了判等同时加载 mathjs 和 nerdamer（两者合计约 350 KB gzip）。若只选一个，符号判等选 nerdamer，数值解析选 mathjs。
4. **BKT**：不引入库；写一个独立小模块（可参考 OATutor 的 14 行 MIT 实现），放在教学/证据层，和 FSRS 调度解耦。
5. **内容**：LibreMath/gaoshuV3 作为首批可选内容源；在页面“关于/许可”里按 CC BY 4.0 / Apache-2.0 做 attribution；不要把 NC-SA 内容打包进 MIT 分发。

### 4.3 CSP 与加载方式

- 当前 `index.html` 的 CSP 已允许 `cdn.jsdelivr.net`、`registry.npmmirror.com`、`unpkg.com`、`cdnjs.cloudflare.com`、`cdn.staticfile.org`；新增上述 CDN 不需要改 CSP。
- CSP 没有 `'unsafe-eval'`：
  - ts-fsrs 5.4.2 UMD：未发现 `eval(` / `new Function`，CSP 风险低，仍需实测。
  - mathjs 15.3.0 UMD：未发现 `new Function`，CSP 风险低，仍需实测。
  - nerdamer：bundle 内有 `new Function`；不要用 `buildFunction()`；正常 `simplify/evaluate` 需在目标 CSP 下实测。
  - algebrite：bundle 内有 `eval(`；不建议。
  - compute-engine：bundle 内有 `new Function`；不建议。
- 如果走 jsDelivr `+esm`（例如 ts-fsrs v6）：不要给动态生成的 `+esm` 加 SRI（jsDelivr 明确提示不要对动态文件用 SRI）；用固定版本的 UMD 才能稳定加 SRI。
- 现有项目已有“主源 + 国内镜像 + cdnjs/unpkg 兜底”的 `loadAlt` 模式；新增库可以复用同一模式。实测 npmmirror 对 ts-fsrs/nerdamer 的 `files/` 路径返回 403，建议这两者用 jsDelivr + unpkg 兜底，mathjs 可用 npmmirror。

### 4.4 单页集成的轻量做法

```html
<!-- ts-fsrs：调度 -->
<script src="https://cdn.jsdelivr.net/npm/ts-fsrs@5.4.2/dist/index.umd.js"
        integrity="sha384-i45WWZuHT8d0SsGTvLVWyTzhdBv5HC8FV4XO+Lh5VBFpzLoqhoqwKFxc+Vqa/1SA"
        crossorigin="anonymous"
        onerror="loadAlt(FSRS_SRC,0)"></script>

<!-- 可选：符号判等 -->
<script src="https://cdn.jsdelivr.net/npm/nerdamer@2.1.0/dist/bundle.js"
        crossorigin="anonymous"
        onerror="loadAlt(NERDAMER_SRC,0)"></script>
```

- 版本要钉死（`@5.4.2`、`@2.1.0`），不要用 `@latest`。
- `FSRS_SRC` / `NERDAMER_SRC` 需按现有 `MD_SRC` 模式定义兜底 URL 数组；上面的 `onerror` 只是示意。
- 如果加 SRI，兜底源必须是同一版本、同一文件；否则 SRI 会失败。
- 许可 notices 建议放在页面“关于/第三方许可”区块，或单独的 `THIRD_PARTY_NOTICES.md`；单页应用至少要有一个可访问的链接。

## 5. 许可证边界与 attribution 要求

### 5.1 代码库

| License | 义务 | 对本项目的含义 |
|---|---|---|
| MIT（ts-fsrs、algebrite、compute-engine、OATutor 代码、FrogGuaGuaGua） | 保留版权声明和许可声明；允许商用、修改、再分发 | 最省事；在第三方 notices 中保留原文即可 |
| Apache-2.0（mathjs、nerdamer、gaoshuV3） | 附许可证副本；保留版权/专利/商标/归属声明；如有 NOTICE 一并保留；标明修改 | 可以进 MIT 项目，但 Apache-2.0 部分仍是 Apache-2.0；mathjs 有 NOTICE，nerdamer 未发现 NOTICE |
| AGPL（仅参考思路） | 网络使用也可能触发源码开放；传染性强 | **不复制代码**；只参考算法/交互思路 |

### 5.2 内容

| License | 义务 | 对本项目的含义 |
|---|---|---|
| CC BY 4.0（OATutor、LibreMath、ORCCA、旧版 OpenStax） | 署名、许可证链接、标明是否修改；不得暗示背书；允许商用/改编 | 可以进 MIT 项目，但内容仍是 CC BY 4.0；在页面注明来源、作者、链接、修改 |
| CC BY-NC-SA 4.0（Mathua、现行 OpenStax） | 署名 + 非商业 + 相同方式共享 | **不能**用于商业 MIT 分发；改编内容不能改成 MIT |
| CC BY-NC 4.0（cn-math-taxonomy、Algebrica） | 署名 + 非商业 | 只能非商业原型；不能并入 MIT 商业分发 |
| CC BY-SA 4.0（Wikibooks） | 署名 + 相同方式共享 | 衍生内容需 CC BY-SA；不建议并入 MIT |

### 5.3 attribution 写法（静态页面）

- CC BY 4.0 示例：
  `内容来源：OATutor Project，OATutor-Content，CC BY 4.0，https://github.com/CAHLR/OATutor-Content；本页对原文进行了翻译/删改。`
- Apache-2.0 示例：
  `本页使用 mathjs 15.3.0（Apache-2.0），Copyright (C) 2013-2026 Jos de Jong；许可证全文见 NOTICE/LICENSE。`
- MIT 示例：
  `本页使用 ts-fsrs 5.4.2（MIT），Copyright (c) 2026 Open Spaced Repetition；许可证全文见 LICENSE。`
- CC BY-NC-SA 内容如果只是“参考思路”而没有复制文本，不需要把它列成内容来源；一旦复制/翻译/改编，就必须按 NC-SA 处理。

### 5.4 特别提醒

- **OpenStax 2026 年许可证变更**：不要沿用“OpenStax 都是 CC BY 4.0”的旧假设；现行版是 CC BY-NC-SA 4.0。旧版 CC BY 仍可用，但要逐书核对版权页。
- **OATutor 的 CC BY 4.0 与 OpenStax 现行 NC-SA 是两件事**：OATutor 对自己改编的内容给出 CC BY 4.0；从样例看底本是旧版 OpenStax。使用 OATutor 内容时看它每个 JSON 的 `license` 字段，不要拿现行 OpenStax 页面去反推。
- **MIT 项目 ≠ 所有内容都 MIT**：代码可以 MIT，内容可以 CC BY 4.0；要在 README/页面明确“代码 MIT、内容 CC BY 4.0、第三方库各自许可证”，避免下游误用。
- **商标**：OpenStax、Rice University、OATutor、LibreMath 等名称/logo 通常不在 CC 许可内；不要用它们做背书或招生宣传。

## 6. 未核实项

1. **ts-fsrs 6.0.1 的真实浏览器运行**：只检查了 ESM 包和 `+esm` 产物，没有在浏览器中跑 `DefaultScheduler()`；top-level await、`srs-kit` 子包加载、Node >=24 的 engines 限制都需要真实浏览器验证。
2. **ts-fsrs 5.4.2 的长期支持**：v5 是上一代主版本，v6 已发布；官方是否长期维护 v5 未明确。若依赖 v5 UMD，建议锁版本并做回归测试。
3. **algebrite 浏览器运行时**：未实测；只核对了官方 README、bundle 文件和 `eval(` 痕迹。CSP 下是否可用需单独验证。
4. **nerdamer 在目标 CSP 下的行为**：bundle 内有 `new Function`，README 明确 `buildFunction()` 受限；正常 `simplify/evaluate` 是否完全避开 `new Function` 未逐路径验证。上线前用页面同款 CSP 做一次实测。
5. **nerdamer 的判等边界**：只测了多项式展开、平方差、三角恒等式、有理式约分；含根式、绝对值、分段函数、参数范围、定义域限制的题目未系统测试。判等结果不能当作形式化证明。
6. **mathjs 的判等边界**：只测了常见代数式；`simplify.rules` 可扩展，但自定义规则的效果/性能未评估。
7. **compute-engine 的 `isEqual` 语义**：实测符号 `isEqual` 返回 `undefined`，只做了少量 `isSame` 测试；未穷尽其 CAS 能力。
8. **OpenStax 博客的精确日期/全文**：博客页是 JS 渲染，未能直接读取正文；许可证变更通过现行教材页脚（© Jun 12, 2026）和 GitHub LICENSE commit（2026-03-18）交叉确认。公开信息称“全库统一，少量例外”，未逐书核对所有数学书目。
9. **OATutor 内容逐文件许可**：README 与样例 JSON 均为 CC BY 4.0，但仓库很大，未逐文件检查；使用前应扫描每个 JSON 的 `license` 字段。
10. **中文开放资源的质量/覆盖**：LibreMath、gaoshuV3、cn-math-taxonomy 只核对了 README/许可/规模，没有逐题审计；题目正确性、课标覆盖、难度分布需要抽样验证。
11. **中文高中数学“完美题库”是否存在**：本次搜索是 best-effort；没有找到“纯 CC BY 4.0 或 Apache-2.0、规模大、exam-style”的资源。若后续发现新的 CC BY 题库，应优先复核许可证和题目质量。
12. **AGPL 项目**：没有纳入代码复用评估；按约束只参考思路。若未来要参考某 AGPL 项目的算法，先单独做许可证审查。
