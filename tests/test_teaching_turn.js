/* Pure tests for the minimal teaching-turn state machine, protocol and math checks. */
'use strict';

const assert = require('assert');
const TeachingTurn = require('../teaching-turn.js');

function binding() {
  return {
    turnId: 'turn-1', requestId: 'request-1', learningSessionId: 'session-1',
    courseKey: 'linear-algebra', chapterId: 'chapter.md#1', goal: 'test'
  };
}

function stateMachine() {
  const t = TeachingTurn.createTurn(binding());
  assert.equal(t.start().state, 'diagnosing');
  assert.equal(t.showDiagnosis().state, 'awaiting_diagnosis_answer');
  assert.equal(t.receiveDiagnosisAnswer('我认为向量可以这样组合').state, 'choosingAction');
  assert.equal(t.beginTeaching().state, 'teaching');
  assert.equal(t.finishTeaching().state, 'awaiting_check_answer');
  assert.equal(t.receiveCheckAnswer('[4,6]').state, 'checking');
  assert.equal(t.applyVerifiedResult('correct').state, 'completed');

  const repair = TeachingTurn.createTurn(binding());
  repair.start(); repair.showDiagnosis(); repair.receiveDiagnosisAnswer('x');
  repair.beginTeaching(); repair.finishTeaching(); repair.receiveCheckAnswer('[0,0]');
  assert.equal(repair.applyVerifiedResult('incorrect').state, 'repairing');
  assert.equal(repair.beginRepair().state, 'awaiting_recheck_answer');
  assert.equal(repair.receiveCheckAnswer('[4,6]').state, 'checking');
  assert.equal(repair.applyVerifiedResult('incorrect').state, 'stopped');

  const unknown = TeachingTurn.createTurn(binding());
  unknown.start(); unknown.showDiagnosis(); unknown.receiveDiagnosisAnswer('x');
  unknown.beginTeaching(); unknown.finishTeaching(); unknown.receiveCheckAnswer('无法判断');
  assert.equal(unknown.applyVerifiedResult('unknown').state, 'needs_clarification');
  assert.equal(unknown.continueAfterClarification().state, 'awaiting_recheck_answer');
  unknown.receiveCheckAnswer('仍然不确定');
  assert.equal(unknown.applyVerifiedResult('unknown').state, 'stopped');

  const stale = TeachingTurn.createTurn(binding());
  stale.start();
  assert.equal(stale.invalidate('course-changed').state, 'stale');
  assert.throws(() => stale.showDiagnosis(), /terminal/);

  /* 终态不可逆：completed 后任何终态转换都不再改变状态 */
  const done = TeachingTurn.createTurn(binding());
  done.start(); done.showDiagnosis(); done.receiveDiagnosisAnswer('x');
  done.beginTeaching(); done.finishTeaching(); done.receiveCheckAnswer('[4,6]');
  assert.equal(done.applyVerifiedResult('correct').state, 'completed');
  assert.equal(done.invalidate('course-changed').state, 'completed');
  assert.equal(done.fail('request-failed').state, 'completed');
  assert.equal(done.stop('user-stopped').state, 'completed');
  assert.equal(done.cancel().state, 'completed');

  /* 其他终态同样锁定 */
  const staleLocked = TeachingTurn.createTurn(binding());
  staleLocked.start(); staleLocked.invalidate('course-changed');
  assert.equal(staleLocked.fail('request-failed').state, 'stale');
  assert.equal(staleLocked.invalidate('again').state, 'stale');

  /* 非终态 stop 保留原因，供 UI 展示 */
  const stopped = TeachingTurn.createTurn(binding());
  stopped.start(); stopped.stop('user-stopped');
  assert.equal(stopped.view().state, 'stopped');
  assert.equal(stopped.view().invalidReason, 'user-stopped');
}

function protocol() {
  const valid = TeachingTurn.parseResponse('可见文本\n<teaching-protocol>{"protocolVersion":"teaching-turn-v1","action":"check","message":"检查","modelAssessment":{"result":"unknown","reason":"","evidence":""}}</teaching-protocol>');
  assert.equal(valid.ok, true);
  assert.equal(valid.visibleMessage, '可见文本');
  assert.equal(valid.protocol.action, 'check');
  assert.equal(TeachingTurn.parseResponse('<teaching-protocol>{bad}</teaching-protocol>').ok, false);
  assert.equal(TeachingTurn.parseResponse('普通文本').code, 'missingProtocol');
  const forged = TeachingTurn.parseResponse('<teaching-protocol>{"protocolVersion":"teaching-turn-v1","action":"check","message":"","verifiedResult":"correct"}</teaching-protocol>');
  assert.equal(forged.ok, true);
  assert.equal(forged.protocol.verifiedResult, 'correct');
  // The adapter preserves model fields for inspection. The state machine only accepts verifyTask results.
}

function sse() {
  let p = TeachingTurn.parseSseChunk('', 'data: {"a":');
  assert.deepEqual(p.events, []);
  p = TeachingTurn.parseSseChunk(p.buffer, '1}\n\ndata: [DONE]\n\n');
  assert.deepEqual(p.events, ['{"a":1}', '[DONE]']);
  p = TeachingTurn.parseSseChunk('', 'event: message\ndata: x\npartial');
  assert.deepEqual(p.events, ['x']);
  assert.equal(p.buffer, 'partial');
}

function math() {
  assert.equal(TeachingTurn.verifyTask({type:'vectorAdd',left:[1,2],right:[3,4]}, '[4,6]').result, 'correct');
  assert.equal(TeachingTurn.verifyTask({type:'vectorAdd',left:[1,2],right:[3,4]}, '[4,7]').result, 'incorrect');
  assert.equal(TeachingTurn.verifyTask({type:'vectorAdd',left:[1,2],right:[3,4]}, '我不知道').result, 'unknown');
  assert.equal(TeachingTurn.verifyTask({type:'scalarMultiply',vector:[2,-1],scalar:3}, '[6,-3]').result, 'correct');
  assert.equal(TeachingTurn.verifyTask({type:'matrixMultiply',left:[[1,2]],right:[[3],[4]]}, '[[11]]').result, 'correct');
  assert.equal(TeachingTurn.verifyTask({type:'linearCombination',basis:[[1,0],[0,1]],coefficients:[3,4]}, '[3,4]').result, 'correct');
  assert.equal(TeachingTurn.verifyTask({type:'unknown'}, '[1]').result, 'unknown');
}

stateMachine();
protocol();
sse();
math();
console.log('teaching turn tests passed');
