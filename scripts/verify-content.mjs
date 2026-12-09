/**
 * 校验大学数学薄切片：Subject -> Course -> KnowledgeNode -> Item。
 *
 * 用法：
 *   node scripts/verify-content.mjs
 *
 * 检查：
 *   1. Subject/Course/Node/Item 结构合法
 *   2. 节点 ID 唯一、前置存在、无自引用、无环
 *   3. 每个 Course 10–12 个节点，总计 20–30 个
 *   4. 每个节点有可验证目标、来源、教材映射
 *   5. 题目引用的节点存在，确定性判分题有答案
 *   6. 每个外部前置都有确定性判分的诊断题
 *   7. 未支持主题显式列出
 *
 * 退出码：0 全绿；1 有失败项。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CONTENT = path.join(ROOT, 'content', '大学数学');
const require = createRequire(import.meta.url);
const KM = require(path.join(ROOT, 'knowledge-model.js'));

let bad = 0;
const log = s => console.log(s);
const ok = (cond, msg, detail) => {
  if (cond) log('  ✓ ' + msg);
  else { bad++; log('  ✗ ' + msg + (detail ? '\n      → ' + detail : '')); }
};

function readJson(relative) {
  const full = path.join(CONTENT, relative);
  return JSON.parse(fs.readFileSync(full, 'utf8'));
}

let model;
try {
  const subject = readJson('subject.json');
  const nodesByCourse = {};
  for (const course of subject.courses) {
    const file = readJson(course.node_file);
    nodesByCourse[course.id] = file.nodes;
  }
  model = KM.createModel(subject, nodesByCourse, readJson('items.json'), readJson('diagnostics.json'));
} catch (error) {
  console.error('内容结构校验失败：' + error.message);
  process.exit(1);
}

log('══ 大学数学薄切片 ══');
log(`  Subject：${model.subject.name}（${model.subject.id}）`);
log(`  Courses：${model.subject.courses.length}`);
log(`  Nodes：${model.nodes.length}`);
log(`  Items：${model.items.length}`);
log(`  Diagnostics：${model.diagnostics.length}`);
log('');

log('【1】课程与节点数量');
ok(model.subject.courses.length === 2, '恰好两个 Course');
ok(model.nodes.length >= 20 && model.nodes.length <= 30,
  `节点总数 ${model.nodes.length} 在 20–30`);
for (const course of model.subject.courses) {
  const c = model.courses[course.id];
  ok(!!c, 'Course 存在：' + course.id);
  if (!c) continue;
  ok(c.nodes.length >= 10 && c.nodes.length <= 12,
    `${c.name} 有 ${c.nodes.length} 个节点（10–12）`);
  ok(c.topoOrder.length === c.nodes.length,
    `${c.name} 拓扑排序覆盖全部节点`);
  log(`    ${c.name}：${c.nodes.length} 节点 / ${model.items.filter(i => i.course_id === c.id).length} 题`);
}

log('');
log('【2】节点字段');
const missingObjective = model.nodes.filter(n => !n.learning_objective);
const missingSource = model.nodes.filter(n => !n.source_refs.length);
const external = model.nodes.filter(n => n.external_prerequisites.length);
ok(missingObjective.length === 0, '每个节点都有学习目标');
ok(missingSource.length === 0, '每个节点都有来源');
ok(external.length > 0, `有 ${external.length} 个节点标了外部前置`);
ok(model.unsupportedTopics.length >= 2, '未支持主题已显式列出');

log('');
log('【3】题目覆盖');
const covered = model.nodes.filter(n => (model.itemsByNode[n.id] || []).length);
ok(model.items.length >= 10, `至少 10 道样例题（实际 ${model.items.length}）`);
log(`    题目覆盖节点：${covered.length}/${model.nodes.length}`);
for (const item of model.items) {
  if (item.verification === 'deterministic' && !item.expected_answer) {
    ok(false, `确定性判分题缺答案：${item.id}`);
  }
}

log('');
log('【4】外部前置诊断');
const prerequisiteKeys = new Set();
model.nodes.forEach(node => node.external_prerequisites.forEach(p => prerequisiteKeys.add(node.course_id + '/' + p)));
ok(model.diagnostics.length === prerequisiteKeys.size,
  `诊断题 ${model.diagnostics.length} 道，覆盖 ${prerequisiteKeys.size} 个外部前置`);
for (const course of model.subject.courses) {
  const prerequisites = new Set();
  model.courses[course.id].nodes.forEach(node => node.external_prerequisites.forEach(p => prerequisites.add(p)));
  prerequisites.forEach(prerequisite => {
    const list = model.diagnosticsByPrereq[course.id] && model.diagnosticsByPrereq[course.id][prerequisite];
    ok(!!list && list.length > 0, `${course.name}：前置「${prerequisite}」有诊断题`);
    if (list && list.length) {
      ok(list.every(item => item.verification === 'deterministic' && item.expected_answer
        && item.course_id === course.id), `「${prerequisite}」诊断题可确定性判分`);
    }
  });
}

log('');
if (bad) {
  log(`失败 ${bad} 项`);
  process.exit(1);
}
log('全部通过');
