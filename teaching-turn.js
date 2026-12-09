/* AI Study Buddy. Minimal teaching-turn experiment. See LICENSE for terms. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.TeachingTurn = api;
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';

  const ACTIONS = new Set(['diagnose', 'explain', 'check', 'repair', 'continue', 'needs_clarification']);
  const RESULTS = new Set(['correct', 'incorrect', 'unknown', 'not_applicable']);
  const TERMINAL = new Set(['completed', 'stopped', 'stale', 'cancelled', 'failed']);

  function error(message, code) {
    const e = new Error(message);
    e.code = code;
    return e;
  }

  function requireString(value, name) {
    if (typeof value !== 'string' || !value.trim()) throw error(name + ' is required', 'invalidBinding');
    return value;
  }

  function snapshot(input) {
    const value = {
      turnId: requireString(input.turnId, 'turnId'),
      requestId: requireString(input.requestId, 'requestId'),
      learningSessionId: requireString(input.learningSessionId, 'learningSessionId'),
      courseKey: requireString(input.courseKey, 'courseKey'),
      chapterId: requireString(input.chapterId, 'chapterId'),
      goal: String(input.goal || '').trim(),
      currentStep: input.currentStep || null
    };
    return Object.freeze(value);
  }

  function createTurn(input) {
    const bound = snapshot(input);
    let state = 'idle';
    let action = null;
    let repairCount = 0;
    let clarificationCount = 0;
    let invalidReason = '';

    function ensure(expected) {
      if (TERMINAL.has(state)) throw error('teaching turn is terminal: ' + state, 'terminal');
      if (expected && [].concat(expected).indexOf(state) < 0) {
        throw error('invalid state transition from ' + state, 'invalidTransition');
      }
    }

    function set(next, expected) {
      ensure(expected);
      state = next;
      return view();
    }

    function view() {
      return {
        state,
        action,
        repairCount,
        clarificationCount,
        binding: bound,
        invalidReason
      };
    }

    return {
      binding: bound,
      view,
      start() { return set('diagnosing', 'idle'); },
      showDiagnosis() {
        action = 'diagnose';
        return set('awaiting_diagnosis_answer', 'diagnosing');
      },
      receiveDiagnosisAnswer(answer) {
        ensure('awaiting_diagnosis_answer');
        if (!String(answer || '').trim()) throw error('diagnosis answer is empty', 'emptyAnswer');
        return set('choosingAction');
      },
      beginTeaching() {
        action = 'explain';
        return set('teaching', 'choosingAction');
      },
      finishTeaching() {
        action = 'check';
        return set('awaiting_check_answer', 'teaching');
      },
      beginCheck() {
        action = 'check';
        return set('awaiting_check_answer', ['choosingAction', 'needs_clarification']);
      },
      receiveCheckAnswer(answer) {
        ensure(['awaiting_check_answer', 'awaiting_recheck_answer']);
        if (!String(answer || '').trim()) throw error('check answer is empty', 'emptyAnswer');
        return set('checking');
      },
      applyVerifiedResult(result) {
        ensure('checking');
        if (!RESULTS.has(result)) throw error('invalid verified result', 'invalidResult');
        if (result === 'correct') return set('completed');
        if (result === 'incorrect') {
          if (repairCount >= 1) return set('stopped');
          repairCount += 1;
          action = 'repair';
          return set('repairing');
        }
        clarificationCount += 1;
        if (clarificationCount > 1) return set('stopped');
        action = 'needs_clarification';
        return set('needs_clarification');
      },
      beginRepair() {
        ensure('repairing');
        action = 'repair';
        return set('awaiting_recheck_answer');
      },
      continueAfterClarification() {
        ensure('needs_clarification');
        action = 'check';
        return set('awaiting_recheck_answer');
      },
      stop(reason) {
        if (TERMINAL.has(state)) return view();
        invalidReason = String(reason || 'stopped');
        state = 'stopped';
        return view();
      },
      invalidate(reason) {
        if (TERMINAL.has(state)) return view();
        invalidReason = String(reason || 'stale');
        state = 'stale';
        return view();
      },
      cancel() {
        if (!TERMINAL.has(state)) state = 'cancelled';
        return view();
      },
      fail(reason) {
        if (TERMINAL.has(state)) return view();
        invalidReason = String(reason || 'failed');
        state = 'failed';
        return view();
      }
    };
  }

  function parseResponse(raw) {
    const text = String(raw || '');
    const marker = /<teaching-protocol>([\s\S]*?)<\/teaching-protocol>/i.exec(text);
    if (!marker) return { ok: false, code: 'missingProtocol', visibleMessage: text.trim(), protocol: null };
    const visibleMessage = text.replace(marker[0], '').trim();
    let protocol;
    try {
      protocol = JSON.parse(marker[1].trim());
    } catch (_) {
      return { ok: false, code: 'invalidJson', visibleMessage, protocol: null };
    }
    if (!protocol || typeof protocol !== 'object') {
      return { ok: false, code: 'invalidProtocol', visibleMessage, protocol: null };
    }
    if (protocol.protocolVersion !== 'teaching-turn-v1') {
      return { ok: false, code: 'unsupportedProtocol', visibleMessage, protocol: null };
    }
    if (!ACTIONS.has(protocol.action)) {
      return { ok: false, code: 'invalidAction', visibleMessage, protocol: null };
    }
    if (protocol.modelAssessment !== undefined) {
      const result = protocol.modelAssessment && protocol.modelAssessment.result;
      if (!RESULTS.has(result)) {
        return { ok: false, code: 'invalidAssessment', visibleMessage, protocol: null };
      }
    }
    return { ok: true, code: 'ok', visibleMessage, protocol };
  }

  function parseSseChunk(buffer, chunk) {
    const lines = String(buffer || '').concat(String(chunk || '')).split('\n');
    const remainder = lines.pop();
    const events = lines.filter(line => line.startsWith('data: ')).map(line => line.slice(6).trim());
    return { buffer: remainder, events };
  }

  function finiteNumber(value) {
    return typeof value === 'number' && Number.isFinite(value);
  }

  function vector(value) {
    return Array.isArray(value) && value.length > 0 && value.length <= 64 && value.every(finiteNumber);
  }

  function matrix(value) {
    return Array.isArray(value) && value.length > 0 && value.length <= 32
      && value.every(row => vector(row) && row.length === value[0].length);
  }

  function closeNumber(a, b) {
    return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
  }

  function equalVector(a, b) {
    return vector(a) && vector(b) && a.length === b.length && a.every((x, i) => closeNumber(x, b[i]));
  }

  function equalMatrix(a, b) {
    return matrix(a) && matrix(b) && a.length === b.length && a[0].length === b[0].length
      && a.every((row, i) => equalVector(row, b[i]));
  }

  function parseArrayAnswer(text) {
    const source = String(text || '').trim();
    const start = source.indexOf('[');
    if (start < 0) return null;
    let depth = 0;
    for (let i = start; i < source.length; i += 1) {
      if (source[i] === '[') depth += 1;
      if (source[i] === ']') {
        depth -= 1;
        if (depth === 0) {
          try { return JSON.parse(source.slice(start, i + 1)); } catch (_) { return null; }
        }
      }
    }
    return null;
  }

  function verifyTask(task, answerText) {
    if (!task || typeof task !== 'object' || typeof task.type !== 'string') return { result: 'unknown', basis: 'unsupported-task' };
    const answer = parseArrayAnswer(answerText);
    let expected;
    if (task.type === 'vectorAdd' && vector(task.left) && vector(task.right) && task.left.length === task.right.length) {
      expected = task.left.map((x, i) => x + task.right[i]);
      return { result: answer && equalVector(answer, expected) ? 'correct' : answer ? 'incorrect' : 'unknown', basis: 'deterministic-vector-add' };
    }
    if (task.type === 'scalarMultiply' && vector(task.vector) && finiteNumber(task.scalar)) {
      expected = task.vector.map(x => x * task.scalar);
      return { result: answer && equalVector(answer, expected) ? 'correct' : answer ? 'incorrect' : 'unknown', basis: 'deterministic-scalar-multiply' };
    }
    if (task.type === 'matrixMultiply' && matrix(task.left) && matrix(task.right)
      && task.left[0].length === task.right.length) {
      expected = task.left.map(row => task.right[0].map((_, j) => row.reduce((sum, x, i) => sum + x * task.right[i][j], 0)));
      return { result: answer && equalMatrix(answer, expected) ? 'correct' : answer ? 'incorrect' : 'unknown', basis: 'deterministic-matrix-multiply' };
    }
    if (task.type === 'linearCombination' && Array.isArray(task.basis) && task.basis.length > 0
      && task.basis.every(vector) && vector(task.coefficients) && task.basis.length === task.coefficients.length) {
      const width = task.basis[0].length;
      if (task.basis.some(row => row.length !== width)) return { result: 'unknown', basis: 'invalid-task' };
      expected = task.basis[0].map((_, j) => task.basis.reduce((sum, row, i) => sum + row[j] * task.coefficients[i], 0));
      return { result: answer && equalVector(answer, expected) ? 'correct' : answer ? 'incorrect' : 'unknown', basis: 'deterministic-linear-combination' };
    }
    return { result: 'unknown', basis: 'unsupported-task' };
  }

  return { ACTIONS: Array.from(ACTIONS), RESULTS: Array.from(RESULTS), TERMINAL: Array.from(TERMINAL), createTurn, parseResponse, parseSseChunk, verifyTask };
});
