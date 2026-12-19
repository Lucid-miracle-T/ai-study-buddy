/* Pure contract tests for the V2 teaching-turn data protocol. */
'use strict';

const assert = require('assert');
const P = require('../tutor-protocol.js');

function test(name, fn) {
  fn();
  console.log('  ✓ ' + name);
}

function turn(over) {
  return Object.assign({
    protocolVersion: 'tutor-protocol-v1',
    turnId: 'turn-1',
    requestId: 'request-1',
    learningSessionId: 'session-1',
    courseKey: 'math.md',
    chapterId: 'math.md#1',
    knowledgeNodeId: 'node-1',
    action: 'diagnose',
    messages: [{ role: 'user', content: '开始' }],
    contextRefs: ['chunk-1'],
    responseFormat: 'json'
  }, over || {});
}

function question(over) {
  return Object.assign({
    questionId: 'q-1',
    knowledgeNodeId: 'node-1',
    type: 'mcq',
    prompt: '1+1 等于几？',
    options: ['1', '2'],
    expectedAnswer: '2',
    rubric: '',
    difficulty: 1,
    sourceRefs: ['src-1'],
    verification: 'deterministic'
  }, over || {});
}

function evidence(over) {
  return Object.assign({
    evidenceId: 'e-1',
    knowledgeNodeId: 'node-1',
    questionId: 'q-1',
    result: 'correct',
    source: 'practice',
    verifiedBy: 'deterministic',
    createdAt: '2026-12-09T00:00:00Z'
  }, over || {});
}

test('协议版本与枚举', () => {
  assert.equal(P.PROTOCOL_VERSION, 'tutor-protocol-v1');
  assert.ok(P.ACTIONS.indexOf('repair') >= 0);
  assert.ok(P.RESULTS.indexOf('ungraded') >= 0);
  assert.ok(P.ERROR_TYPES.indexOf('computational') >= 0);
  assert.ok(P.STREAM_EVENTS.indexOf('text_delta') >= 0);
});

test('TutorTurnRequest 合法输入', () => {
  const r = P.validateTutorTurnRequest(turn());
  assert.equal(r.action, 'diagnose');
  assert.equal(r.knowledgeNodeId, 'node-1');
  assert.ok(Object.isFrozen(r));
  assert.ok(Object.isFrozen(r.messages));
});

test('TutorTurnRequest 拒绝非法输入', () => {
  assert.throws(() => P.validateTutorTurnRequest(turn({ protocolVersion: 'v0' })), /协议版本/);
  assert.throws(() => P.validateTutorTurnRequest(turn({ action: 'nope' })), /action/);
  assert.throws(() => P.validateTutorTurnRequest(turn({ messages: [] })), /messages/);
  assert.throws(() => P.validateTutorTurnRequest(turn({ turnId: '' })), /turnId/);
});

test('QuestionSpec 合法输入与默认值', () => {
  const q = P.validateQuestionSpec(question());
  assert.equal(q.type, 'mcq');
  assert.deepEqual(q.options, ['1', '2']);
  assert.equal(q.difficulty, 1);
  assert.ok(Object.isFrozen(q));
});

test('QuestionSpec 拒绝非法输入', () => {
  assert.throws(() => P.validateQuestionSpec(question({ type: 'nope' })), /type/);
  assert.throws(() => P.validateQuestionSpec(question({ options: ['1'] })), /选项/);
  assert.throws(() => P.validateQuestionSpec(question({ difficulty: 4 })), /difficulty/);
  assert.throws(() => P.validateQuestionSpec(question({ verification: 'nope' })), /verification/);
});

test('EvidenceDraft 合法输入与默认值', () => {
  const e = P.validateEvidenceDraft(evidence());
  assert.equal(e.result, 'correct');
  assert.equal(e.errorType, 'none');
  assert.equal(e.independent, true);
  assert.equal(e.attemptCount, 1);
  assert.equal(e.hintsUsed, 0);
  assert.equal(e.confidence, null);
  assert.equal(e.voided, false);
  assert.ok(Object.isFrozen(e));
});

test('EvidenceDraft 拒绝非法输入', () => {
  assert.throws(() => P.validateEvidenceDraft(evidence({ result: 'nope' })), /result/);
  assert.throws(() => P.validateEvidenceDraft(evidence({ source: 'nope' })), /source/);
  assert.throws(() => P.validateEvidenceDraft(evidence({ verifiedBy: 'nope' })), /verifiedBy/);
  assert.throws(() => P.validateEvidenceDraft(evidence({ confidence: 101 })), /confidence/);
});

test('TutorStreamEvent 各类型', () => {
  assert.equal(P.validateTutorStreamEvent({ type: 'start' }).type, 'start');
  assert.equal(P.validateTutorStreamEvent({ type: 'text_delta', text: 'hi' }).text, 'hi');
  assert.equal(P.validateTutorStreamEvent({ type: 'tool_call', name: 'quiz', args: {} }).name, 'quiz');
  assert.equal(P.validateTutorStreamEvent({ type: 'usage', usage: { prompt_tokens: 1 } }).type, 'usage');
  assert.equal(P.validateTutorStreamEvent({ type: 'done' }).type, 'done');
  assert.equal(P.validateTutorStreamEvent({ type: 'error', message: 'bad' }).message, 'bad');
  assert.throws(() => P.validateTutorStreamEvent({ type: 'text_delta' }), /text/);
  assert.throws(() => P.validateTutorStreamEvent({ type: 'nope' }), /type/);
});

test('校验失败保留错误码', () => {
  assert.throws(() => P.validateTutorTurnRequest(null), { code: 'invalid_TutorTurnRequest' });
  assert.throws(() => P.validateTutorTurnRequest(turn({ turnId: undefined })), { code: 'invalid_turnId' });
  assert.throws(() => P.validateTutorTurnRequest(turn({ protocolVersion: 'v0' })), { code: 'unsupported_version' });
  assert.throws(() => P.validateQuestionSpec(question({ difficulty: '2' })), { code: 'invalid_difficulty' });
  assert.throws(() => P.validateTutorStreamEvent({ type: 'error' }), { code: 'invalid_message' });
});

test('归一化默认值与冻结', () => {
  const e = P.validateEvidenceDraft(evidence({ hintsUsed: [{ hint: 'sample' }] }));
  assert.equal(e.responseTimeMs, null);
  assert.equal(e.modelAssessment, null);
  assert.ok(Object.isFrozen(e.hintsUsed));
  assert.equal(P.validateQuestionSpec(question({ difficulty: 1.5 })).difficulty, 1.5);
  const normalized = P.validateTutorTurnRequest(turn());
  assert.ok(Object.isFrozen(normalized.messages[0]));
  assert.ok(Object.isFrozen(normalized.contextRefs));
});

test('流事件仅保留当前类型字段', () => {
  assert.deepStrictEqual(P.validateTutorStreamEvent({ type: 'done', text: 'ignored' }), { type: 'done' });
  assert.deepStrictEqual(P.validateTutorStreamEvent({ type: 'error', message: 'bad', text: 'ignored' }), { type: 'error', code: '', message: 'bad' });
  assert.deepStrictEqual(P.validateTutorStreamEvent({ type: 'tool_call', name: 'quiz' }), { type: 'tool_call', name: 'quiz', args: {} });
});

test('浏览器全局与 CommonJS 合同一致', () => {
  const vm = require('node:vm');
  const fs = require('node:fs');
  const context = vm.createContext({});
  vm.runInContext(fs.readFileSync(require.resolve('../tutor-protocol.js'), 'utf8'), context);
  const browser = context.TutorProtocol;
  assert.deepStrictEqual(Object.keys(browser), Object.keys(P));
  for (const [fn, input] of [
    ['validateTutorTurnRequest', turn()],
    ['validateQuestionSpec', question()],
    ['validateEvidenceDraft', evidence()],
    ['validateTutorStreamEvent', { type: 'error', message: 'sample' }]
  ]) {
    assert.equal(JSON.stringify(browser[fn](input)), JSON.stringify(P[fn](input)));
  }
});

console.log('tutor protocol tests passed');
