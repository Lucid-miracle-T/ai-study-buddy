/* Pure tests for the static Subject -> Course -> KnowledgeNode model. */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const KM = require('../knowledge-model.js');

const ROOT = path.join(__dirname, '..');
const CONTENT = path.join(ROOT, 'content', '大学数学');
const read = relative => JSON.parse(fs.readFileSync(path.join(CONTENT, relative), 'utf8'));

const subject = read('subject.json');
const nodesByCourse = {};
subject.courses.forEach(course => {
  nodesByCourse[course.id] = read(course.node_file).nodes;
});
const items = read('items.json');
const diagnostics = read('diagnostics.json');
const model = KM.createModel(subject, nodesByCourse, items, diagnostics);

function miniSubject() {
  return {
    version: 1, id: 'mini', name: 'mini', stage: 'university', grade: 'university_1',
    curriculum: 'mini', textbook: 'mini',
    courses: [{ id: 'c', name: 'C', description: 'C', node_file: 'c.json' }],
    unsupported_topics: ['none'], license: 'MIT', created_at: '2026-12-09'
  };
}

function node(id, prerequisites) {
  return {
    id: id, course_id: 'c', name: id, type: 'concept', module: 'm',
    prerequisite_ids: prerequisites || [], external_prerequisites: [],
    learning_objective: '能验证 ' + id, assessment_type: 'qualitative',
    source_refs: ['self'], textbook_mapping: { chapter: 'c', section: 's' },
    difficulty: 1, tags: []
  };
}

function diagnostic(id, prerequisite, overrides) {
  return Object.assign({
    id: id, course_id: 'c', prerequisite: prerequisite, type: 'mcq',
    prompt: '前置诊断', options: ['A', 'B'], expected_answer: 'A', rubric: '',
    difficulty: 1, source: 'self', license: 'MIT', verification: 'deterministic'
  }, overrides || {});
}

function nodeWithExternal(id, prerequisite) {
  const n = node(id);
  n.external_prerequisites = [prerequisite];
  return n;
}

function test(name, fn) {
  fn();
  console.log('  ✓ ' + name);
}

(async () => {
  await test('真实内容：2 门课 / 22 个节点 / 10 道题', () => {
    assert.equal(model.subject.courses.length, 2);
    assert.equal(model.nodes.length, 22);
    assert.equal(model.items.length, 10);
    assert.equal(model.courses.calculus_integral.nodes.length, 12);
    assert.equal(model.courses.linear_systems.nodes.length, 10);
  });

  await test('每门课的拓扑序覆盖全部节点', () => {
    for (const id of ['calculus_integral', 'linear_systems']) {
      const course = model.courses[id];
      assert.equal(course.topoOrder.length, course.nodes.length);
      const seen = new Set();
      for (const nid of course.topoOrder) {
        const n = model.byId[nid];
        n.prerequisite_ids.forEach(pid => assert.ok(seen.has(pid), nid + ' 的前置 ' + pid + ' 未先出现'));
        seen.add(nid);
      }
    }
  });

  await test('每个节点有学习目标、来源、教材映射', () => {
    model.nodes.forEach(n => {
      assert.ok(n.learning_objective);
      assert.ok(n.source_refs.length > 0);
      assert.ok(n.textbook_mapping.chapter && n.textbook_mapping.section);
      assert.ok(n.difficulty >= 1 && n.difficulty <= 3);
    });
  });

  await test('外部前置与题目覆盖', () => {
    assert.ok(model.nodes.some(n => n.external_prerequisites.length > 0));
    assert.ok(model.itemsByNode['CAL-INT-01'].length === 1);
    assert.ok(model.itemsByNode['LIN-SYS-01'].length === 1);
    assert.ok(model.unsupportedTopics.length >= 2);
  });

  await test('真实内容：11 道诊断题覆盖全部外部前置', () => {
    assert.equal(model.diagnostics.length, 11);
    assert.equal(model.diagnosticsByPrereq.calculus_integral['极限'].length, 1);
    assert.equal(model.diagnosticsByPrereq.calculus_integral['原函数'].length, 1);
    assert.equal(model.diagnosticsByPrereq.linear_systems['矩阵的秩'].length, 1);
  });

  await test('诊断题：重复 ID、未知前置、缺覆盖被拒绝', () => {
    const nodes = [nodeWithExternal('AA-BB-01', '极限')];
    assert.throws(() => KM.createModel(miniSubject(), { c: nodes }, [], [
      diagnostic('D-1', '极限'), diagnostic('D-1', '极限')
    ]), /重复/);
    assert.throws(() => KM.createModel(miniSubject(), { c: nodes }, [], [
      diagnostic('D-1', '不存在')
    ]), /前置/);
    assert.throws(() => KM.createModel(miniSubject(), { c: nodes }, [], []), /没有诊断题/);
    assert.doesNotThrow(() => KM.createModel(miniSubject(), { c: nodes }, [], [
      diagnostic('D-1', '极限')
    ]));
    assert.doesNotThrow(() => KM.createModel(miniSubject(), { c: nodes }, []));
  });

  await test('诊断题：必须确定性判分且答案在选项内', () => {
    const nodes = [nodeWithExternal('AA-BB-01', '极限')];
    assert.throws(() => KM.createModel(miniSubject(), { c: nodes }, [], [
      diagnostic('D-1', '极限', { verification: 'model' })
    ]), /确定性/);
    assert.throws(() => KM.createModel(miniSubject(), { c: nodes }, [], [
      diagnostic('D-1', '极限', { expected_answer: 'C' })
    ]), /选项/);
    assert.throws(() => KM.createModel(miniSubject(), { c: nodes }, [], [
      diagnostic('D-1', '极限', { course_id: 'other' })
    ]), /课程/);
  });

  await test('重复节点 ID 被拒绝', () => {
    const nodes = [node('AA-BB-01'), node('AA-BB-01')];
    assert.throws(() => KM.createModel(miniSubject(), { c: nodes }, []), /重复/);
  });

  await test('缺失前置被拒绝', () => {
    assert.throws(() => KM.createModel(miniSubject(), { c: [node('AA-BB-01', ['AA-BB-99'])] }, []), /不存在/);
  });

  await test('前置成环被拒绝', () => {
    const nodes = [node('AA-BB-01', ['AA-BB-02']), node('AA-BB-02', ['AA-BB-01'])];
    assert.throws(() => KM.createModel(miniSubject(), { c: nodes }, []), /成环/);
  });

  await test('课程不匹配被拒绝', () => {
    const n = node('AA-BB-01');
    n.course_id = 'other';
    assert.throws(() => KM.createModel(miniSubject(), { c: [n] }, []), /course_id/);
  });

  await test('非法节点类型被拒绝', () => {
    const n = node('AA-BB-01');
    n.type = 'unknown';
    assert.throws(() => KM.createModel(miniSubject(), { c: [n] }, []), /type/);
  });

  await test('题目引用不存在的节点被拒绝', () => {
    assert.throws(() => KM.createModel(subject, nodesByCourse,
      { items: [{ id: 'q', course_id: 'calculus_integral', node_id: 'NOPE-INT-99', type: 'numeric', prompt: 'x', options: [], expected_answer: '1', rubric: '', difficulty: 1, source: 'self', license: 'MIT', verification: 'deterministic' }] }
    ), /不存在/);
  });

  await test('题目课程与节点不匹配被拒绝', () => {
    assert.throws(() => KM.createModel(subject, nodesByCourse,
      { items: [{ id: 'q', course_id: 'linear_systems', node_id: 'CAL-INT-01', type: 'numeric', prompt: 'x', options: [], expected_answer: '1', rubric: '', difficulty: 1, source: 'self', license: 'MIT', verification: 'deterministic' }] }
    ), /course_id/);
  });

  console.log('knowledge model tests passed');
})().catch(error => {
  console.error(error);
  process.exit(1);
});
