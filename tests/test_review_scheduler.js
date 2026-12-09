/* Pure tests for the ts-fsrs review scheduler boundary. */
'use strict';

const assert = require('assert');
const S = require('../review-scheduler.js');
const E = require('../teaching-engine.js');

function test(name, fn) {
  fn();
  console.log('  ✓ ' + name);
}

const COURSE = 'course-1';
const NODE = 'CAL-INT-01';

function evidence(result, extras) {
  return E.buildEvidenceRecord(Object.assign({
    courseId: COURSE, nodeId: NODE, source: 'practice', result: result,
    verifiedBy: result === 'ungraded' ? 'none' : 'deterministic',
    sessionId: 's1', createdAt: '2026-12-09T00:00:00.000Z'
  }, extras || {})).evidence;
}

test('ts-fsrs 已载入', () => {
  assert.equal(S.available(), true);
});

test('证据到 FSRS 评级的映射', () => {
  assert.equal(S.ratingForEvidence(evidence('correct')), S.RATING.Good);
  assert.equal(S.ratingForEvidence(evidence('correct', { independent: false })), S.RATING.Hard);
  assert.equal(S.ratingForEvidence(evidence('correct', { hintsUsed: 1 })), S.RATING.Hard);
  assert.equal(S.ratingForEvidence(evidence('partial')), S.RATING.Hard);
  assert.equal(S.ratingForEvidence(evidence('incorrect')), S.RATING.Again);
  assert.equal(S.ratingForEvidence(evidence('ungraded')), 0);
  assert.equal(S.ratingForEvidence(evidence('correct', { voided: true })), 0);
  assert.equal(S.ratingForEvidence(evidence('correct', { verifiedBy: 'model' })), 0);
});

test('首次证据创建复习项并按 FSRS 排期', () => {
  const now = new Date('2026-12-09T00:00:00.000Z');
  const ev = evidence('correct');
  const result = S.applyEvidence(null, {
    courseId: COURSE, nodeId: NODE, evidence: ev
  }, now);
  assert.equal(result.changed, true);
  assert.equal(result.reason, 'rated');
  assert.equal(result.item.nodeId, NODE);
  assert.equal(result.item.courseId, COURSE);
  assert.equal(result.item.card.reps, 1);
  assert.equal(result.item.card.state, 1);
  assert.equal(Date.parse(result.item.card.due), now.getTime() + 10 * 60 * 1000);
  assert.equal(result.item.lastSessionId, 's1');
  assert.equal(result.item.lastEvidenceId, ev.evidenceId);
});

test('同一学习节 30 分钟内不重复调度', () => {
  const t0 = new Date('2026-12-09T00:00:00.000Z');
  const first = S.applyEvidence(null, {
    courseId: COURSE, nodeId: NODE, evidence: evidence('correct', { sessionId: 's1' })
  }, t0).item;
  const again = S.applyEvidence(first, {
    courseId: COURSE, nodeId: NODE,
    evidence: evidence('correct', { sessionId: 's1', evidenceId: 'ev-2' })
  }, new Date('2026-12-09T00:05:00.000Z'));
  assert.equal(again.changed, false);
  assert.equal(again.reason, 'same-session');
  assert.equal(again.item.card.due, first.card.due);
  assert.equal(again.item.lastEvidenceId, 'ev-2');
});

test('显式复习可以打破同节去重', () => {
  const t0 = new Date('2026-12-09T00:00:00.000Z');
  const first = S.applyEvidence(null, {
    courseId: COURSE, nodeId: NODE, evidence: evidence('correct', { sessionId: 's1' })
  }, t0).item;
  const review = S.applyEvidence(first, {
    courseId: COURSE, nodeId: NODE, allowSameSession: true,
    evidence: evidence('correct', { sessionId: 's1' })
  }, new Date('2026-12-09T00:05:00.000Z'));
  assert.equal(review.changed, true);
  assert.equal(review.item.card.reps, 2);
});

test('不同学习节会重新调度', () => {
  const first = S.applyEvidence(null, {
    courseId: COURSE, nodeId: NODE, evidence: evidence('correct', { sessionId: 's1' })
  }, new Date('2026-12-09T00:00:00.000Z')).item;
  const second = S.applyEvidence(first, {
    courseId: COURSE, nodeId: NODE,
    evidence: evidence('correct', { sessionId: 's2' })
  }, new Date('2026-12-10T00:00:00.000Z'));
  assert.equal(second.changed, true);
  assert.equal(second.item.card.reps, 2);
  assert.ok(Date.parse(second.item.card.due) > Date.parse(first.card.due));
});

test('答错会回到 Again，日期可序列化回环', () => {
  const first = S.applyEvidence(null, {
    courseId: COURSE, nodeId: NODE, evidence: evidence('correct')
  }, new Date('2026-12-09T00:00:00.000Z')).item;
  const wrong = S.applyEvidence(first, {
    courseId: COURSE, nodeId: NODE,
    evidence: evidence('incorrect', { sessionId: 's2' })
  }, new Date('2026-12-10T00:00:00.000Z')).item;
  assert.ok(wrong.card.reps > first.card.reps);
  assert.ok(Date.parse(wrong.card.due) > 0);
  const revived = S.deserializeCard(wrong.card);
  assert.ok(revived.due instanceof Date);
  assert.equal(revived.due.toISOString(), wrong.card.due);
  assert.equal(S.serializeCard(revived).due, wrong.card.due);
});

test('到期列表按 due 排序', () => {
  const now = new Date('2026-12-09T00:00:00.000Z');
  const first = S.applyEvidence(null, {
    courseId: COURSE, nodeId: NODE, evidence: evidence('correct')
  }, now).item;
  const other = S.applyEvidence(null, {
    courseId: COURSE, nodeId: 'LIN-SYS-01', evidence: evidence('correct', { nodeId: 'LIN-SYS-01' })
  }, now).item;
  const due = S.dueItems([first, other], new Date('2026-12-09T00:10:00.000Z'));
  assert.equal(due.length, 2);
  assert.ok(due[0].card.due <= due[1].card.due);
  assert.equal(S.dueItems([first], new Date('2026-12-09T00:09:00.000Z')).length, 0);
});

test('复习库规范化：版本、坏记录和上限', () => {
  const now = new Date('2026-12-09T00:00:00.000Z');
  const item = S.applyEvidence(null, {
    courseId: COURSE, nodeId: NODE, evidence: evidence('correct')
  }, now).item;
  const normalized = S.normalizeStore({ version: 1, items: [item, { bad: true }] });
  assert.equal(normalized.valid, true);
  assert.equal(normalized.dropped, 1);
  assert.equal(normalized.store.items.length, 1);
  assert.equal(S.normalizeStore({ version: 2, items: [] }).valid, false);
  assert.equal(S.normalizeStore({ version: 1, items: 'x' }).valid, false);
  const many = Array.from({ length: S.STORE_LIMIT + 1 }, () => item);
  const capped = S.normalizeStore({ version: 1, items: many });
  assert.equal(capped.store.items.length, S.STORE_LIMIT);
  assert.ok(capped.dropped >= 1);
});

console.log('review scheduler tests passed');
