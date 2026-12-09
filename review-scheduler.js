/* AI Study Buddy. Review scheduling boundary for V2 knowledge nodes.
   Wraps the vendored ts-fsrs 5.4.2 UMD build. Pure module: no DOM, no storage.
   See LICENSE and THIRD_PARTY_NOTICES.md for terms. */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./vendor/ts-fsrs-5.4.2.umd.js'));
  } else {
    root.ReviewScheduler = factory(root.FSRS);
  }
})(typeof globalThis === 'object' ? globalThis : this, function (FSRS) {
  'use strict';

  const STORE_VERSION = 1;
  const STORE_LIMIT = 200;
  const SAME_SESSION_MS = 30 * 60 * 1000;
  const RATING = Object.freeze({ Again: 1, Hard: 2, Good: 3, Easy: 4 });
  let schedulerInstance = null;

  function fail(code, message) {
    const e = new Error(message);
    e.code = code;
    return e;
  }
  function nonEmpty(value, name) {
    if (typeof value !== 'string' || !value.trim()) {
      throw fail('invalid_' + name, name + ' 必须是非空字符串');
    }
    return value.trim();
  }
  function finiteNumber(value, name, min, max) {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw fail('invalid_' + name, name + ' 必须是有限数字');
    }
    if (min !== undefined && value < min) throw fail('invalid_' + name, name + ' 太小');
    if (max !== undefined && value > max) throw fail('invalid_' + name, name + ' 太大');
    return value;
  }
  function isoDate(value, name) {
    const date = value instanceof Date ? value : new Date(value);
    if (!date || Number.isNaN(date.getTime())) {
      throw fail('invalid_' + name, name + ' 必须是有效日期');
    }
    return date.toISOString();
  }
  function toDate(value, name) {
    const date = value instanceof Date ? value : new Date(value === undefined ? Date.now() : value);
    if (!date || Number.isNaN(date.getTime())) throw fail('invalid_' + name, name + ' 必须是有效日期');
    return date;
  }
  function optionalIso(value, name) {
    if (value === null || value === undefined || value === '') return null;
    return isoDate(value, name);
  }

  function available() {
    return !!(FSRS && typeof FSRS.fsrs === 'function' && typeof FSRS.createEmptyCard === 'function');
  }
  function scheduler() {
    if (!available()) throw fail('fsrs_unavailable', 'ts-fsrs 未载入，无法调度复习');
    if (!schedulerInstance) {
      schedulerInstance = FSRS.fsrs(FSRS.generatorParameters({ enable_fuzz: false }));
    }
    return schedulerInstance;
  }

  /* Only program-graded evidence drives scheduling. Model assessments and
     ungraded answers never change the due date. */
  function ratingForEvidence(evidence) {
    if (!evidence || evidence.voided === true) return 0;
    if (evidence.verifiedBy !== 'deterministic') return 0;
    const hints = Array.isArray(evidence.hintsUsed) ? evidence.hintsUsed.length : evidence.hintsUsed;
    const hinted = evidence.independent === false || (typeof hints === 'number' && hints > 0);
    if (evidence.result === 'correct') return hinted ? RATING.Hard : RATING.Good;
    if (evidence.result === 'partial') return RATING.Hard;
    if (evidence.result === 'incorrect') return RATING.Again;
    return 0;
  }

  function serializeCard(card) {
    if (!card || typeof card !== 'object') throw fail('invalid_card', 'FSRS 卡片必须是对象');
    return Object.freeze({
      due: isoDate(card.due, 'card_due'),
      stability: finiteNumber(card.stability, 'card_stability', 0),
      difficulty: finiteNumber(card.difficulty, 'card_difficulty', 0),
      elapsed_days: finiteNumber(card.elapsed_days, 'card_elapsed_days', 0),
      scheduled_days: finiteNumber(card.scheduled_days, 'card_scheduled_days', 0),
      reps: finiteNumber(card.reps, 'card_reps', 0),
      lapses: finiteNumber(card.lapses, 'card_lapses', 0),
      learning_steps: finiteNumber(card.learning_steps === undefined ? 0 : card.learning_steps,
        'card_learning_steps', 0),
      state: finiteNumber(card.state, 'card_state', 0, 3),
      last_review: optionalIso(card.last_review, 'card_last_review')
    });
  }

  function deserializeCard(stored) {
    if (!stored || typeof stored !== 'object') throw fail('invalid_card', '已存卡片必须是对象');
    return {
      due: toDate(stored.due, 'card_due'),
      stability: finiteNumber(stored.stability, 'card_stability', 0),
      difficulty: finiteNumber(stored.difficulty, 'card_difficulty', 0),
      elapsed_days: finiteNumber(stored.elapsed_days, 'card_elapsed_days', 0),
      scheduled_days: finiteNumber(stored.scheduled_days, 'card_scheduled_days', 0),
      reps: finiteNumber(stored.reps, 'card_reps', 0),
      lapses: finiteNumber(stored.lapses, 'card_lapses', 0),
      learning_steps: finiteNumber(stored.learning_steps === undefined ? 0 : stored.learning_steps,
        'card_learning_steps', 0),
      state: finiteNumber(stored.state, 'card_state', 0, 3),
      last_review: stored.last_review ? toDate(stored.last_review, 'card_last_review') : undefined
    };
  }

  function sameSession(item, evidence, nowDate, allowSameSession) {
    if (allowSameSession) return false;
    if (!item || !item.lastSessionId || !evidence || !evidence.sessionId) return false;
    if (item.lastSessionId !== evidence.sessionId) return false;
    const last = Date.parse(item.lastRatedAt);
    return Number.isFinite(last) && nowDate.getTime() - last < SAME_SESSION_MS;
  }

  function applyEvidence(item, input, now) {
    const o = input || {};
    const evidence = o.evidence;
    const courseId = nonEmpty(o.courseId || (item && item.courseId), 'courseId');
    const nodeId = nonEmpty(o.nodeId || evidence && evidence.knowledgeNodeId
      || (item && item.nodeId), 'nodeId');
    const rating = ratingForEvidence(evidence);
    if (!rating) return Object.freeze({ item: item || null, changed: false, reason: 'not-rated' });
    const nowDate = toDate(now, 'now');
    if (sameSession(item, evidence, nowDate, !!(o.allowSameSession))) {
      return Object.freeze({
        item: Object.freeze(Object.assign({}, item, {
          lastEvidenceId: evidence.evidenceId || item.lastEvidenceId,
          updatedAt: nowDate.toISOString()
        })),
        changed: false,
        reason: 'same-session'
      });
    }
    const card = item ? deserializeCard(item.card) : FSRS.createEmptyCard(nowDate);
    const result = scheduler().next(card, nowDate, rating);
    const nowIso = nowDate.toISOString();
    const next = Object.freeze({
      nodeId: nodeId,
      courseId: courseId,
      card: serializeCard(result.card),
      lastEvidenceId: evidence.evidenceId || '',
      lastSessionId: evidence.sessionId || '',
      lastRatedAt: nowIso,
      createdAt: item && item.createdAt ? item.createdAt : nowIso,
      updatedAt: nowIso
    });
    return Object.freeze({ item: next, changed: true, reason: 'rated' });
  }

  function dueItems(items, now) {
    const nowMs = toDate(now, 'now').getTime();
    return (Array.isArray(items) ? items : []).filter(item => {
      if (!item || !item.card || !item.card.due) return false;
      const at = Date.parse(item.card.due);
      return Number.isFinite(at) && at <= nowMs;
    }).sort((a, b) => Date.parse(a.card.due) - Date.parse(b.card.due));
  }

  function emptyStore() {
    return Object.freeze({ version: STORE_VERSION, items: Object.freeze([]) });
  }

  function validateItem(item) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw fail('invalid_review_item', '复习项必须是对象');
    }
    const nodeId = nonEmpty(item.nodeId, 'nodeId');
    const courseId = nonEmpty(item.courseId, 'courseId');
    const card = serializeCard(item.card);
    return Object.freeze({
      nodeId: nodeId,
      courseId: courseId,
      card: card,
      lastEvidenceId: typeof item.lastEvidenceId === 'string' ? item.lastEvidenceId : '',
      lastSessionId: typeof item.lastSessionId === 'string' ? item.lastSessionId : '',
      lastRatedAt: isoDate(item.lastRatedAt, 'lastRatedAt'),
      createdAt: isoDate(item.createdAt, 'createdAt'),
      updatedAt: isoDate(item.updatedAt, 'updatedAt')
    });
  }

  function normalizeStore(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)
      || input.version !== STORE_VERSION || !Array.isArray(input.items)) {
      return Object.freeze({ store: emptyStore(), dropped: 0, valid: false });
    }
    const items = [];
    let dropped = 0;
    for (const raw of input.items) {
      try {
        items.push(validateItem(raw));
      } catch (e) {
        dropped += 1;
      }
    }
    return Object.freeze({
      store: Object.freeze({ version: STORE_VERSION, items: Object.freeze(items.slice(0, STORE_LIMIT)) }),
      dropped: dropped + Math.max(0, items.length - STORE_LIMIT),
      valid: true
    });
  }

  return Object.freeze({
    STORE_VERSION: STORE_VERSION,
    STORE_LIMIT: STORE_LIMIT,
    SAME_SESSION_MS: SAME_SESSION_MS,
    RATING: RATING,
    available: available,
    ratingForEvidence: ratingForEvidence,
    serializeCard: serializeCard,
    deserializeCard: deserializeCard,
    applyEvidence: applyEvidence,
    dueItems: dueItems,
    emptyStore: emptyStore,
    normalizeStore: normalizeStore
  });
});
