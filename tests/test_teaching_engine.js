/* Pure tests for the V2 teaching engine: grading, action selection, state
 * machine, evidence and mastery. No DOM and no storage. */
'use strict';

const assert = require('assert');
const E = require('../teaching-engine.js');
const P = require('../tutor-protocol.js');

function test(name, fn) {
  fn();
  console.log('  ✓ ' + name);
}

function binding() {
  return {
    turnId: 'turn-1', requestId: 'request-1', learningSessionId: 'session-1',
    courseKey: 'course-1', chapterId: 'node-1', knowledgeNodeId: 'node-1', goal: 'test'
  };
}
function mcqSpec(overrides) {
  return Object.assign({
    questionId: 'Q-1', knowledgeNodeId: 'node-1', type: 'mcq', prompt: '选一个',
    options: ['A', 'B'], expectedAnswer: 'A', rubric: '', difficulty: 1,
    sourceRefs: ['self'], verification: 'deterministic'
  }, overrides || {});
}
function modelQuestion(overrides) {
  return Object.assign({
    questionId: 'model-1', knowledgeNodeId: 'node-1', type: 'numeric', prompt: '1+1',
    options: [], expectedAnswer: '2', rubric: '加法', difficulty: 1,
    sourceRefs: ['model-generated'], verification: 'deterministic'
  }, overrides || {});
}
function response(protocol) {
  return '可见文本\n<tutor-protocol>' + JSON.stringify(protocol) + '</tutor-protocol>';
}
function evidence(nodeId, result, extras) {
  return E.buildEvidenceRecord(Object.assign({
    courseId: 'course-1', nodeId: nodeId, source: 'practice', result: result,
    verifiedBy: result === 'ungraded' ? 'none' : 'deterministic',
    createdAt: '2026-12-09T00:00:00.000Z'
  }, extras || {}));
}
function procedureNode(id) {
  return { id: id || 'node-1', type: 'procedure', name: '测试节点' };
}

/* ---------- numeric parsing and grading ---------- */
test('数值解析支持整数、小数、分数和负号', () => {
  assert.equal(E.parseNumeric('7'), 7);
  assert.equal(E.parseNumeric(' 3.75 '), 3.75);
  assert.equal(E.parseNumeric('15/4'), 3.75);
  assert.equal(E.parseNumeric('-2'), -2);
  assert.equal(E.parseNumeric('.5'), 0.5);
  assert.equal(E.parseNumeric('abc'), null);
  assert.equal(E.parseNumeric('1/0'), null);
});

test('选择题按规范化文本判分', () => {
  const spec = mcqSpec();
  assert.equal(E.gradeAnswer(spec, ' A ').result, 'correct');
  assert.equal(E.gradeAnswer(spec, 'B').result, 'incorrect');
  assert.equal(E.gradeAnswer(spec, '').result, 'ungraded');
});

test('数值题按容差判分，无法解析记 ungraded', () => {
  const spec = mcqSpec({ type: 'numeric', options: [], expectedAnswer: '15/4', questionId: 'Q-2' });
  assert.equal(E.gradeAnswer(spec, '3.75').result, 'correct');
  assert.equal(E.gradeAnswer(spec, '3.7').result, 'incorrect');
  assert.equal(E.gradeAnswer(spec, '不知道').result, 'ungraded');
  assert.equal(E.gradeAnswer(spec, '3.75').verifiedBy, 'deterministic');
});

test('符号题用注入的 nerdamer 判分，缺失或异常记 ungraded', () => {
  const spec = mcqSpec({ type: 'symbolic', options: [], expectedAnswer: '(x+1)^2', questionId: 'Q-3' });
  const equal = (a, b) => a === 'x^2+2x+1' && b === '(x+1)^2';
  assert.equal(E.gradeAnswer(spec, 'x^2+2x+1', { symbolicEqual: equal }).result, 'correct');
  assert.equal(E.gradeAnswer(spec, 'x^2', { symbolicEqual: equal }).result, 'incorrect');
  assert.equal(E.gradeAnswer(spec, 'x^2+2x+1', { symbolicEqual: () => null }).result, 'ungraded');
  assert.equal(E.gradeAnswer(spec, 'x^2+2x+1', { symbolicEqual: () => { throw new Error('bad'); } }).result, 'ungraded');
  assert.equal(E.gradeAnswer(spec, 'x^2+2x+1').result, 'ungraded');
  assert.equal(E.gradeAnswer(spec, 'x^2+2x+1').basis, 'symbolic-unavailable');
});

test('自由回答和 verification=none 不假装判分', () => {
  const free = mcqSpec({ type: 'free_response', options: [], expectedAnswer: '', questionId: 'Q-4' });
  assert.equal(E.gradeAnswer(free, '我的证明').result, 'ungraded');
  const none = mcqSpec({ verification: 'none', expectedAnswer: '', questionId: 'Q-5' });
  assert.equal(E.gradeAnswer(none, 'A').result, 'ungraded');
  assert.equal(E.gradeAnswer(none, 'A').verifiedBy, 'none');
});

/* ---------- QuestionSpec ---------- */
test('题库题转 QuestionSpec，缺答案键时拒绝', () => {
  const spec = E.buildSpecFromItem({
    id: 'Q-CAL-01', node_id: 'CAL-INT-01', type: 'mcq', prompt: '题干',
    options: ['甲', '乙'], expected_answer: '甲', rubric: '', difficulty: 1,
    source: 'self-authored', verification: 'deterministic'
  });
  assert.equal(spec.questionId, 'Q-CAL-01');
  assert.equal(spec.expectedAnswer, '甲');
  assert.throws(() => E.buildSpecFromItem({
    id: 'Q-X', node_id: 'CAL-INT-01', type: 'numeric', prompt: '题干',
    options: [], expected_answer: '', rubric: '', difficulty: 1,
    source: 'self', verification: 'deterministic'
  }), /答案/);
});

test('诊断题转 QuestionSpec，节点 ID 为 EXT', () => {
  const spec = E.buildSpecFromDiagnostic({
    id: 'D-1', course_id: 'course-1', prerequisite: '极限', type: 'numeric',
    prompt: '1+1', options: [], expected_answer: '2', rubric: '', difficulty: 1,
    source: 'self', verification: 'deterministic'
  });
  assert.equal(spec.questionId, 'D-1');
  assert.equal(spec.knowledgeNodeId, 'EXT:course-1:极限');
  assert.throws(() => E.buildSpecFromDiagnostic({
    id: 'D-2', course_id: 'course-1', prerequisite: '极限', type: 'numeric',
    prompt: '1+1', options: [], expected_answer: '', rubric: '', difficulty: 1,
    source: 'self', verification: 'deterministic'
  }), /确定性/);
});

test('模型题目校验：来源、节点、答案键', () => {
  assert.equal(E.validateModelQuestion(modelQuestion(), { nodeId: 'node-1' }).type, 'numeric');
  assert.throws(() => E.validateModelQuestion(modelQuestion({ sourceRefs: ['self'] })), /model-generated/);
  assert.throws(() => E.validateModelQuestion(modelQuestion(), { nodeId: 'other' }), /节点/);
  assert.throws(() => E.validateModelQuestion(modelQuestion({
    type: 'mcq', options: ['甲', '乙'], expectedAnswer: '丙'
  })), /选项/);
  assert.throws(() => E.validateModelQuestion(modelQuestion({
    type: 'free_response', expectedAnswer: '答'
  })), /自由回答/);
});

/* ---------- protocol parsing ---------- */
test('解析合法教学协议并分离可见文本', () => {
  const parsed = E.parseTutorResponse(response({
    protocolVersion: 'tutor-protocol-v1', action: 'explain', message: '一步讲解',
    suggestedAction: 'confirm',
    modelAssessment: { result: 'partial', reason: '漏一步', evidence: '' }
  }), { nodeId: 'node-1' });
  assert.equal(parsed.ok, true);
  assert.equal(parsed.visibleMessage, '可见文本');
  assert.equal(parsed.protocol.action, 'explain');
  assert.equal(parsed.protocol.suggestedAction, 'confirm');
  assert.equal(parsed.protocol.modelAssessment.result, 'partial');
});

test('协议缺失、坏 JSON、坏动作、坏评价都被拒绝', () => {
  assert.equal(E.parseTutorResponse('普通文本').code, 'missingProtocol');
  assert.equal(E.parseTutorResponse('<tutor-protocol>{bad}</tutor-protocol>').code, 'invalidJson');
  assert.equal(E.parseTutorResponse(response({
    protocolVersion: 'tutor-protocol-v1', action: 'nope', message: 'x'
  })).code, 'invalidAction');
  assert.equal(E.parseTutorResponse(response({
    protocolVersion: 'tutor-protocol-v1', action: 'diagnose', message: ''
  })).code, 'invalidMessage');
  assert.equal(E.parseTutorResponse(response({
    protocolVersion: 'tutor-protocol-v1', action: 'diagnose', message: 'x',
    suggestedAction: 'repair'
  })).code, 'invalidSuggestedAction');
  assert.equal(E.parseTutorResponse(response({
    protocolVersion: 'tutor-protocol-v1', action: 'diagnose', message: 'x',
    modelAssessment: { result: 'not_applicable' }
  })).code, 'invalid_assessment_result');
});

test('协议里的模型题目必须属于当前节点', () => {
  const parsed = E.parseTutorResponse(response({
    protocolVersion: 'tutor-protocol-v1', action: 'explain', message: '讲解',
    question: modelQuestion()
  }), { nodeId: 'other' });
  assert.equal(parsed.ok, false);
  assert.equal(parsed.code, 'question_node_mismatch');
});

/* ---------- action selection ---------- */
test('对话动作：probe/clarify/scaffold/confront/confirm 的规则', () => {
  assert.equal(E.chooseSocraticAction({ studentText: '我会', modelAssessment: 'correct' }).action, 'confirm');
  assert.equal(E.chooseSocraticAction({ studentText: '' }).action, 'clarify');
  assert.equal(E.chooseSocraticAction({
    studentText: '不会', modelAssessment: 'ungraded', clarificationCount: 0
  }).action, 'clarify');
  assert.equal(E.chooseSocraticAction({
    studentText: '不会', modelAssessment: 'ungraded', clarificationCount: 1
  }).action, 'scaffold');
  assert.equal(E.chooseSocraticAction({
    studentText: '我觉得不对', modelAssessment: 'incorrect', scaffoldCount: 0
  }).action, 'scaffold');
  assert.equal(E.chooseSocraticAction({
    studentText: '我觉得不对', modelAssessment: 'incorrect', scaffoldCount: 3
  }).action, 'stop');
  const confront = E.chooseSocraticAction({
    studentText: '肯定成立', modelAssessment: 'incorrect', modelSuggestion: 'confront',
    hasPriorStudentText: true, scaffoldCount: 0
  });
  assert.equal(confront.action, 'confront');
  assert.equal(confront.source, 'model-suggestion');
  assert.equal(E.chooseSocraticAction({
    studentText: '肯定成立', modelAssessment: 'incorrect', modelSuggestion: 'confront',
    hasPriorStudentText: false
  }).action, 'scaffold');
});

test('检查结果动作：只有程序判分能完成或触发修复', () => {
  assert.equal(E.chooseCheckAction('correct').action, 'complete');
  assert.equal(E.chooseCheckAction('incorrect').action, 'repair');
  assert.equal(E.chooseCheckAction('partial').action, 'repair');
  assert.equal(E.chooseCheckAction('ungraded').action, 'clarify');
  assert.equal(E.chooseCheckAction('unknown').action, 'clarify');
});

/* ---------- turn state machine ---------- */
test('正确回答走完整回合并锁定终态', () => {
  const turn = E.createTurn(binding());
  assert.equal(turn.start().state, 'diagnosing');
  assert.equal(turn.showDiagnosisQuestion().state, 'awaiting_diagnosis_answer');
  assert.equal(turn.receiveDiagnosisAnswer('我的想法').state, 'choosing_action');
  assert.equal(turn.beginExplain().state, 'explaining');
  assert.equal(turn.finishExplain().state, 'awaiting_check_answer');
  assert.equal(turn.receiveCheckAnswer('A').state, 'checking');
  assert.equal(turn.applyGradedResult('correct').state, 'completed');
  assert.equal(turn.invalidate('late').state, 'completed');
  assert.equal(turn.stop('late').state, 'completed');
  assert.throws(() => turn.showDiagnosisQuestion(), /已结束/);
});

test('复习模式可以直接从检查题开始', () => {
  const turn = E.createTurn(binding());
  assert.equal(turn.startCheck().state, 'awaiting_check_answer');
  assert.equal(turn.receiveCheckAnswer('A').state, 'checking');
  assert.equal(turn.applyGradedResult('correct').state, 'completed');
});

test('错误只给一次修复，仍错则停止', () => {
  const turn = E.createTurn(binding());
  turn.start(); turn.showDiagnosisQuestion(); turn.receiveDiagnosisAnswer('x');
  turn.beginExplain(); turn.finishExplain(); turn.receiveCheckAnswer('B');
  assert.equal(turn.applyGradedResult('incorrect').state, 'repairing');
  assert.equal(turn.view().repairCount, 1);
  assert.equal(turn.beginRepair().state, 'awaiting_recheck_answer');
  turn.receiveCheckAnswer('B');
  assert.equal(turn.applyGradedResult('incorrect').state, 'stopped');
});

test('无法判分只澄清一次，仍无法判分则停止', () => {
  const turn = E.createTurn(binding());
  turn.start(); turn.showDiagnosisQuestion(); turn.receiveDiagnosisAnswer('x');
  turn.beginExplain(); turn.finishExplain(); turn.receiveCheckAnswer('随便写');
  assert.equal(turn.applyGradedResult('ungraded').state, 'needs_clarification');
  assert.equal(turn.view().attemptCount, 2);
  assert.equal(turn.continueAfterClarification().state, 'awaiting_recheck_answer');
  turn.receiveCheckAnswer('还是随便写');
  assert.equal(turn.applyGradedResult('ungraded').state, 'stopped');
});

test('脚手架最多 3 轮', () => {
  const turn = E.createTurn(binding());
  turn.start(); turn.showDiagnosisQuestion(); turn.receiveDiagnosisAnswer('x');
  turn.markScaffold(); turn.markScaffold();
  assert.equal(turn.markScaffold().scaffoldCount, 3);
  assert.throws(() => turn.markScaffold(), /用完/);
});

test('非法状态转移被拒绝', () => {
  const turn = E.createTurn(binding());
  assert.throws(() => turn.beginExplain(), /不能从/);
  turn.start();
  assert.throws(() => turn.receiveCheckAnswer('A'), /不能从/);
});

/* ---------- evidence ---------- */
test('证据记录校验、截断和节点一致性', () => {
  const record = evidence('node-1', 'correct', { answer: 'x'.repeat(900) });
  assert.equal(record.answer.length, E.ANSWER_LIMIT);
  assert.equal(record.evidence.knowledgeNodeId, 'node-1');
  assert.throws(() => E.buildEvidenceRecord({
    courseId: 'c', nodeId: 'node-1', knowledgeNodeId: 'node-2', source: 'practice',
    result: 'correct', verifiedBy: 'deterministic'
  }), /不一致/);
});

test('证据库规范化会丢弃坏记录但保留外框判断', () => {
  const good = evidence('node-1', 'correct');
  const normalized = E.normalizeEvidenceStore({ version: 1, items: [good, { bad: true }] });
  assert.equal(normalized.valid, true);
  assert.equal(normalized.dropped, 1);
  assert.equal(normalized.store.items.length, 1);
  assert.equal(E.normalizeEvidenceStore({ version: 2, items: [] }).valid, false);
  assert.equal(E.normalizeEvidenceStore({ version: 1, items: 'x' }).valid, false);
});

/* ---------- mastery ---------- */
test('程序性节点：最近 6 条证据均分达到 0.6 才掌握', () => {
  const node = procedureNode();
  const six = ['correct', 'correct', 'correct', 'correct', 'incorrect', 'correct'];
  const records = six.map((result, index) => evidence(node.id, result, {
    createdAt: '2026-12-09T00:00:0' + index + '.000Z'
  }));
  const mastery = E.masteryFor(records, node);
  assert.equal(mastery.count, 6);
  assert.equal(mastery.average, 5 / 6);
  assert.equal(mastery.mastered, true);
  assert.equal(mastery.status, 'mastered');
});

test('帮助过的正确回答按 0.5 计，低于阈值不掌握', () => {
  const node = procedureNode();
  const records = [];
  for (let i = 0; i < 6; i += 1) {
    records.push(evidence(node.id, 'correct', {
      independent: false, hintsUsed: 1,
      createdAt: '2026-12-09T00:00:0' + i + '.000Z'
    }));
  }
  const mastery = E.masteryFor(records, node);
  assert.equal(mastery.average, 0.5);
  assert.equal(mastery.mastered, false);
  assert.equal(mastery.status, 'learning');
});

test('证据不足、概念节点、作废和诊断证据都不算掌握', () => {
  const node = procedureNode();
  assert.equal(E.masteryFor([], node).status, 'insufficient');
  assert.equal(E.masteryFor([evidence(node.id, 'correct')], node).status, 'insufficient');
  const concept = { id: 'node-1', type: 'concept' };
  const six = [];
  for (let i = 0; i < 6; i += 1) {
    six.push(evidence(node.id, 'correct', { createdAt: '2026-12-09T00:00:0' + i + '.000Z' }));
  }
  assert.equal(E.masteryFor(six, concept).status, 'qualitative');
  const voided = six.slice(0, 5).concat([evidence(node.id, 'correct', { voided: true })]);
  assert.equal(E.masteryFor(voided, node).count, 5);
  const diagnostic = six.map(record => E.buildEvidenceRecord({
    courseId: 'c', nodeId: node.id, source: 'diagnostic', result: 'correct',
    verifiedBy: 'deterministic', createdAt: record.evidence.createdAt
  }));
  assert.equal(E.masteryFor(diagnostic, node).count, 0);
  const external = E.externalNodeId('c', '极限');
  assert.equal(E.masteryFor([evidence(external, 'correct')], { id: external, type: 'procedure' }).count, 0);
});

test('掌握按时间排序取最近 6 条', () => {
  const node = procedureNode();
  const records = [
    evidence(node.id, 'incorrect', { createdAt: '2026-12-01T00:00:00.000Z' }),
    evidence(node.id, 'correct', { createdAt: '2026-12-02T00:00:00.000Z' }),
    evidence(node.id, 'correct', { createdAt: '2026-12-03T00:00:00.000Z' }),
    evidence(node.id, 'correct', { createdAt: '2026-12-04T00:00:00.000Z' }),
    evidence(node.id, 'correct', { createdAt: '2026-12-05T00:00:00.000Z' }),
    evidence(node.id, 'correct', { createdAt: '2026-12-06T00:00:00.000Z' }),
    evidence(node.id, 'correct', { createdAt: '2026-12-07T00:00:00.000Z' })
  ];
  const mastery = E.masteryFor(records.reverse(), node);
  assert.equal(mastery.count, 6);
  assert.equal(mastery.scores.indexOf(0), -1);
  assert.equal(mastery.average, 1);
});

/* ---------- item/diagnostic selection ---------- */
test('题库题与诊断题按最久未使用轮换', () => {
  const model = {
    itemsByNode: { 'node-1': [{ id: 'Q-1' }, { id: 'Q-2' }] },
    diagnosticsByPrereq: { 'course-1': { '极限': [{ id: 'D-1' }, { id: 'D-2' }] } }
  };
  const used = [
    evidence('node-1', 'correct', { questionId: 'Q-1', createdAt: '2026-12-09T00:00:00.000Z' }),
    evidence('node-1', 'correct', { questionId: 'Q-2', createdAt: '2026-12-09T00:10:00.000Z' })
  ];
  assert.equal(E.pickItem(model, 'node-1', used).id, 'Q-1');
  assert.equal(E.pickItem(model, 'missing', used), null);
  assert.equal(E.pickDiagnostic(model, 'course-1', '极限', []).id, 'D-1');
});

test('7 天内通过的诊断可跳过', () => {
  const now = Date.parse('2026-12-09T12:00:00.000Z');
  const recent = E.buildEvidenceRecord({
    courseId: 'course-1', nodeId: E.externalNodeId('course-1', '极限'),
    source: 'diagnostic', result: 'correct', verifiedBy: 'deterministic',
    createdAt: '2026-12-08T12:00:00.000Z'
  });
  assert.equal(E.diagnosticDue([recent], 'course-1', '极限', now), false);
  assert.equal(E.diagnosticDue([recent], 'course-1', '导数', now), true);
  const old = E.buildEvidenceRecord({
    courseId: 'course-1', nodeId: E.externalNodeId('course-1', '极限'),
    source: 'diagnostic', result: 'correct', verifiedBy: 'deterministic',
    createdAt: '2026-11-01T12:00:00.000Z'
  });
  assert.equal(E.diagnosticDue([old], 'course-1', '极限', now), true);
  const wrong = E.buildEvidenceRecord({
    courseId: 'course-1', nodeId: E.externalNodeId('course-1', '极限'),
    source: 'diagnostic', result: 'incorrect', verifiedBy: 'deterministic',
    createdAt: '2026-12-08T12:00:00.000Z'
  });
  assert.equal(E.diagnosticDue([wrong], 'course-1', '极限', now), true);
});

console.log('teaching engine tests passed');
