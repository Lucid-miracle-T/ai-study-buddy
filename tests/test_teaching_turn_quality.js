/* Quality regression cases for the minimal teaching-turn boundary. */
'use strict';

const assert = require('assert');
const TeachingTurn = require('../teaching-turn.js');

function make() {
  const t = TeachingTurn.createTurn({
    turnId: 'quality-turn', requestId: 'quality-request', learningSessionId: 's1',
    courseKey: 'linear-algebra', chapterId: 'linear.md#1', goal: 'test'
  });
  t.start(); t.showDiagnosis(); t.receiveDiagnosisAnswer('我认为条件不重要');
  t.beginTeaching(); t.finishTeaching(); t.receiveCheckAnswer('[4,7]');
  return t;
}

// A model cannot finish a turn by saying "continue" before a verified check.
const premature = make();
assert.equal(premature.view().state, 'checking');
assert.equal(premature.applyVerifiedResult('unknown').state, 'needs_clarification');

// A model assessment of "correct" does not override an independent wrong result.
const wrongCalculation = make();
const verified = TeachingTurn.verifyTask({ type: 'vectorAdd', left: [1, 2], right: [3, 4] }, '[4,7]');
assert.equal(verified.result, 'incorrect');
assert.equal(wrongCalculation.applyVerifiedResult(verified.result).state, 'repairing');

// The finite validator does not pretend to verify a theorem premise or proof.
const theorem = make();
assert.equal(TeachingTurn.verifyTask({ type: 'theoremProof', premise: 'x>0' }, '所以结论成立').result, 'unknown');
assert.equal(theorem.applyVerifiedResult('unknown').state, 'needs_clarification');

console.log('teaching quality regression tests passed');
