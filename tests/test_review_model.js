/* Pure tests for derived KnowledgeState and review-center suggestions. */
'use strict';

const assert = require('assert');
const M = require('../review-model.js');
const E = require('../teaching-engine.js');

function test(name, fn) {
  fn();
  console.log('  ✓ ' + name);
}

const NOW = new Date('2026-12-09T12:00:00.000Z');

function wrapper(nodeId, result, extras) {
  return E.buildEvidenceRecord(Object.assign({
    courseId: 'c', nodeId: nodeId, source: 'practice', result: result,
    verifiedBy: result === 'ungraded' ? 'none' : 'deterministic',
    createdAt: '2026-12-09T00:00:00.000Z'
  }, extras || {}));
}
function correct(nodeId, index) {
  return wrapper(nodeId, 'correct', { createdAt: '2026-12-09T00:00:0' + index + '.000Z' });
}
const procedure = { id: 'n1', type: 'procedure', name: '节点 1' };
const concept = { id: 'n2', type: 'concept', name: '节点 2' };
const model = {
  courses: { c: { topoOrder: ['n1', 'n2'] } },
  byId: { n1: procedure, n2: concept }
};

test('procedure：unseen → learning → practicing / mastered', () => {
  assert.equal(M.knowledgeState(procedure, [], null, NOW).status, 'unseen');
  assert.equal(M.knowledgeState(procedure, [correct('n1', 0)], null, NOW).status, 'learning');
  const mastered = Array.from({ length: 6 }, (_, i) => correct('n1', i));
  assert.equal(M.knowledgeState(procedure, mastered, null, NOW).status, 'mastered');
  const weak = [
    correct('n1', 0), correct('n1', 1), correct('n1', 2),
    wrapper('n1', 'incorrect', { createdAt: '2026-12-09T00:00:03.000Z' }),
    wrapper('n1', 'incorrect', { createdAt: '2026-12-09T00:00:04.000Z' }),
    wrapper('n1', 'incorrect', { createdAt: '2026-12-09T00:00:05.000Z' })
  ];
  assert.equal(M.knowledgeState(procedure, weak, null, NOW).status, 'practicing');
});

test('已掌握且复习到期 → decaying', () => {
  const mastered = Array.from({ length: 6 }, (_, i) => correct('n1', i));
  const item = { nodeId: 'n1', card: { due: '2026-12-08T00:00:00.000Z' } };
  const state = M.knowledgeState(procedure, mastered, item, NOW);
  assert.equal(state.status, 'decaying');
  assert.equal(state.due, true);
  assert.equal(M.knowledgeState(procedure, mastered, {
    nodeId: 'n1', card: { due: '2026-12-10T00:00:00.000Z' }
  }, NOW).status, 'mastered');
});

test('concept 有证据只到 qualitative，不自动掌握', () => {
  assert.equal(M.knowledgeState(concept, [], null, NOW).status, 'unseen');
  assert.equal(M.knowledgeState(concept, [correct('n2', 0)], null, NOW).status, 'qualitative');
});

test('最近证据按时间倒序，默认最多 3 条', () => {
  const records = [correct('n1', 0), correct('n1', 1), correct('n1', 2), correct('n1', 3)];
  const recent = M.recentEvidenceFor(records, 'n1', 3);
  assert.equal(recent.length, 3);
  assert.equal(recent[0].evidence.createdAt, '2026-12-09T00:00:03.000Z');
  assert.equal(recent[2].evidence.createdAt, '2026-12-09T00:00:01.000Z');
});

test('课程状态汇总', () => {
  const states = M.courseStates(model, 'c', [correct('n2', 0)], [], NOW);
  assert.equal(states.length, 2);
  assert.equal(states[0].status, 'unseen');
  assert.equal(states[1].status, 'qualitative');
  const counts = M.summary(states);
  assert.equal(counts.unseen, 1);
  assert.equal(counts.qualitative, 1);
});

test('下一步建议：复习优先，其次继续，其次开始，最后定性', () => {
  const mastered = Array.from({ length: 6 }, (_, i) => correct('n1', i));
  const states = [
    M.knowledgeState(procedure, mastered, null, NOW),
    M.knowledgeState(concept, [correct('n2', 0)], null, NOW)
  ];
  const due = [{ nodeId: 'n1', card: { due: '2026-12-08T00:00:00.000Z' } }];
  assert.equal(M.nextSuggestion(states, due, [procedure, concept]).kind, 'review');

  const learning = M.knowledgeState(procedure, [correct('n1', 0)], null, NOW);
  assert.equal(M.nextSuggestion([learning, states[1]], [], [procedure, concept]).kind, 'practice');

  const unseen = M.knowledgeState(procedure, [], null, NOW);
  const onlyConcept = M.knowledgeState(concept, [correct('n2', 0)], null, NOW);
  assert.equal(M.nextSuggestion([unseen, onlyConcept], [], [procedure, concept]).kind, 'start');

  assert.equal(M.nextSuggestion([states[0], onlyConcept], [], [procedure, concept]).kind, 'qualitative');
  const allMastered = [states[0], { nodeId: 'n2', node: concept, type: 'concept', status: 'mastered', lastEvidenceAt: null }];
  assert.equal(M.nextSuggestion(allMastered, [], [procedure, concept]), null);
});

test('教材映射只做只读标题提示', () => {
  const node = {
    id: 'n1', textbook_mapping: { chapter: '线性方程组', section: '初等行变换' }
  };
  const chapters = [{ id: 'ch1', title: '线性方程组 · 初等行变换', file: 'linear.md' }];
  const hint = M.chapterHint(node, chapters, { ch1: 2 });
  assert.equal(hint.chapterId, 'ch1');
  assert.equal(hint.status, 2);
  assert.equal(M.chapterHint(node, [{ id: 'x', title: '别的章节', file: 'x.md' }], {}), null);
});

console.log('review model tests passed');
