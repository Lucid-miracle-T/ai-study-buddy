/* AI Study Buddy. V2 unified teaching engine: turn state, program grading,
   evidence and mastery rules. Pure UMD module; no DOM and no storage access.
   See LICENSE for terms. */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./tutor-protocol.js'));
  } else {
    root.TeachingEngine = factory(root.TutorProtocol);
  }
})(typeof globalThis === 'object' ? globalThis : this, function (Protocol) {
  'use strict';
  if (!Protocol || Protocol.PROTOCOL_VERSION !== 'tutor-protocol-v1') {
    throw new Error('TeachingEngine 需要先加载 tutor-protocol.js');
  }

  const ENGINE_VERSION = 'teaching-engine-v1';
  const EXTERNAL_PREFIX = 'EXT:';
  const EVIDENCE_VERSION = 1;
  const EVIDENCE_LIMIT = 500;
  const ANSWER_LIMIT = 500;
  const MASTERY_WINDOW = 6;
  const MASTERY_THRESHOLD = 0.6;
  const DIAGNOSTIC_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
  const SOCRATIC_ACTIONS = Object.freeze(['probe', 'clarify', 'confront', 'scaffold', 'confirm']);
  const TURN_STATES = Object.freeze([
    'idle', 'diagnosing', 'awaiting_diagnosis_answer', 'choosing_action', 'explaining',
    'awaiting_check_answer', 'checking', 'repairing', 'awaiting_recheck_answer',
    'needs_clarification', 'completed', 'stopped', 'stale', 'cancelled', 'failed'
  ]);
  const TERMINAL_STATES = Object.freeze(['completed', 'stopped', 'stale', 'cancelled', 'failed']);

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
  function text(value) {
    return String(value === undefined || value === null ? '' : value);
  }
  function normalizeText(value) {
    const s = text(value).trim().replace(/\s+/g, ' ');
    return typeof s.normalize === 'function' ? s.normalize('NFKC') : s;
  }

  const NUM = '[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)';
  const NUM_RE = new RegExp('^' + NUM + '$');
  const FRACTION_RE = new RegExp('^(' + NUM + ')\\s*\\/\\s*(' + NUM + ')$');

  function parseNumeric(value) {
    const raw = text(value).trim().replace(/,/g, '').replace(/[−–—]/g, '-');
    if (!raw) return null;
    if (NUM_RE.test(raw)) return Number(raw);
    const fraction = FRACTION_RE.exec(raw);
    if (fraction) {
      const denominator = Number(fraction[2]);
      if (denominator !== 0) return Number(fraction[1]) / denominator;
    }
    return null;
  }
  function closeNumber(a, b) {
    return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
  }

  function externalNodeId(courseId, prerequisite) {
    return EXTERNAL_PREFIX + nonEmpty(courseId, 'courseId') + ':' + nonEmpty(prerequisite, 'prerequisite');
  }
  function isExternalNodeId(nodeId) {
    return typeof nodeId === 'string' && nodeId.indexOf(EXTERNAL_PREFIX) === 0;
  }

  /* ---------- grading ----------
     Only the program decides the result. A model assessment is stored next to
     the evidence, never used as the graded result. */
  function gradeAnswer(specInput, answerText, options) {
    let spec;
    try {
      spec = Protocol.validateQuestionSpec(specInput);
    } catch (e) {
      return Object.freeze({ result: 'ungraded', verifiedBy: 'none', basis: 'invalid-spec' });
    }
    const answer = text(answerText).trim();
    if (!answer) return Object.freeze({ result: 'ungraded', verifiedBy: 'none', basis: 'empty-answer' });
    if (spec.verification !== 'deterministic') {
      return Object.freeze({ result: 'ungraded', verifiedBy: 'none', basis: 'not-deterministic' });
    }
    if (!spec.expectedAnswer) {
      return Object.freeze({ result: 'ungraded', verifiedBy: 'none', basis: 'missing-answer-key' });
    }
    if (spec.type === 'mcq') {
      const equal = normalizeText(answer) === normalizeText(spec.expectedAnswer);
      return Object.freeze({
        result: equal ? 'correct' : 'incorrect',
        verifiedBy: 'deterministic',
        basis: 'mcq-exact'
      });
    }
    if (spec.type === 'numeric') {
      const expected = parseNumeric(spec.expectedAnswer);
      const actual = parseNumeric(answer);
      if (expected === null || actual === null) {
        return Object.freeze({ result: 'ungraded', verifiedBy: 'none', basis: 'numeric-parse' });
      }
      return Object.freeze({
        result: closeNumber(actual, expected) ? 'correct' : 'incorrect',
        verifiedBy: 'deterministic',
        basis: 'numeric-tolerance'
      });
    }
    if (spec.type === 'symbolic') {
      const symbolicEqual = options && typeof options.symbolicEqual === 'function'
        ? options.symbolicEqual : null;
      let equal = null;
      try {
        equal = symbolicEqual ? symbolicEqual(answer, spec.expectedAnswer) : null;
      } catch (e) {
        equal = null;
      }
      if (equal === null || equal === undefined) {
        return Object.freeze({ result: 'ungraded', verifiedBy: 'none', basis: 'symbolic-unavailable' });
      }
      return Object.freeze({
        result: equal ? 'correct' : 'incorrect',
        verifiedBy: 'deterministic',
        basis: 'symbolic-nerdamer'
      });
    }
    return Object.freeze({ result: 'ungraded', verifiedBy: 'none', basis: 'unsupported-type' });
  }

  function buildSpecFromItem(item) {
    if (!item || typeof item !== 'object') throw fail('invalid_item', '题目必须是对象');
    const spec = Protocol.validateQuestionSpec({
      questionId: nonEmpty(item.id, 'item_id'),
      knowledgeNodeId: nonEmpty(item.node_id, 'node_id'),
      type: item.type,
      prompt: nonEmpty(item.prompt, 'prompt'),
      options: item.options || [],
      expectedAnswer: item.expected_answer || '',
      rubric: item.rubric || '',
      difficulty: item.difficulty,
      sourceRefs: [item.source || 'content'],
      verification: item.verification || 'none'
    });
    if (spec.verification === 'deterministic' && !spec.expectedAnswer) {
      throw fail('missing_answer', '确定性判分题必须有答案：' + spec.questionId);
    }
    return spec;
  }

  function buildSpecFromDiagnostic(item) {
    if (!item || typeof item !== 'object') throw fail('invalid_diagnostic', '诊断题必须是对象');
    const nodeId = externalNodeId(item.course_id, item.prerequisite);
    const spec = Protocol.validateQuestionSpec({
      questionId: nonEmpty(item.id, 'diagnostic_id'),
      knowledgeNodeId: nodeId,
      type: item.type,
      prompt: nonEmpty(item.prompt, 'prompt'),
      options: item.options || [],
      expectedAnswer: item.expected_answer || '',
      rubric: item.rubric || '',
      difficulty: item.difficulty,
      sourceRefs: [item.source || 'content'],
      verification: item.verification || 'deterministic'
    });
    if (spec.verification !== 'deterministic' || !spec.expectedAnswer) {
      throw fail('invalid_diagnostic', '诊断题必须能确定性判分：' + spec.questionId);
    }
    return spec;
  }

  function validateModelQuestion(input, options) {
    const spec = Protocol.validateQuestionSpec(input);
    const expectedNode = options && options.nodeId ? options.nodeId : '';
    if (expectedNode && spec.knowledgeNodeId !== expectedNode) {
      throw fail('question_node_mismatch', '模型题目引用了错误的节点：' + spec.knowledgeNodeId);
    }
    if (spec.sourceRefs.indexOf('model-generated') < 0) {
      throw fail('missing_model_source', '模型题目必须标注 model-generated');
    }
    if (spec.verification === 'deterministic') {
      if (!spec.expectedAnswer) throw fail('missing_answer', '模型出的确定性题必须有答案键');
      if (spec.type === 'free_response') throw fail('invalid_verification', '自由回答不能做确定性判分');
      if (spec.type === 'numeric' && parseNumeric(spec.expectedAnswer) === null) {
        throw fail('invalid_answer_key', '数值题答案键无法解析');
      }
      if (spec.type === 'mcq' && spec.options.indexOf(spec.expectedAnswer) < 0) {
        throw fail('invalid_answer_key', '选择题答案必须是选项之一');
      }
    }
    return Object.freeze(spec);
  }

  function parseAssessment(input) {
    if (input === undefined || input === null) return null;
    if (typeof input !== 'object' || Array.isArray(input)) {
      throw fail('invalid_modelAssessment', 'modelAssessment 必须是对象');
    }
    if (Protocol.RESULTS.indexOf(input.result) < 0) {
      throw fail('invalid_assessment_result', '模型评价结果非法：' + input.result);
    }
    return Object.freeze({
      result: input.result,
      reason: typeof input.reason === 'string' ? input.reason : '',
      evidence: typeof input.evidence === 'string' ? input.evidence : ''
    });
  }

  function parseTutorResponse(raw, options) {
    const optionsSafe = options || {};
    const source = text(raw);
    const marker = /<tutor-protocol>([\s\S]*?)<\/tutor-protocol>/i.exec(source);
    if (!marker) {
      return Object.freeze({ ok: false, code: 'missingProtocol', visibleMessage: source.trim(), protocol: null });
    }
    const visibleMessage = source.replace(marker[0], '').trim();
    let parsed;
    try {
      parsed = JSON.parse(marker[1].trim());
    } catch (e) {
      return Object.freeze({ ok: false, code: 'invalidJson', visibleMessage, protocol: null });
    }
    try {
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw fail('invalidProtocol', '协议必须是对象');
      }
      if (parsed.protocolVersion !== Protocol.PROTOCOL_VERSION) {
        throw fail('unsupportedProtocol', '不支持的协议版本：' + parsed.protocolVersion);
      }
      if (Protocol.ACTIONS.indexOf(parsed.action) < 0) {
        throw fail('invalidAction', '非法教学动作：' + parsed.action);
      }
      if (typeof parsed.message !== 'string' || !parsed.message.trim()) {
        throw fail('invalidMessage', '协议 message 不能为空');
      }
      let suggestedAction = '';
      if (parsed.suggestedAction !== undefined) {
        if (SOCRATIC_ACTIONS.indexOf(parsed.suggestedAction) < 0) {
          throw fail('invalidSuggestedAction', '非法建议动作：' + parsed.suggestedAction);
        }
        suggestedAction = parsed.suggestedAction;
      }
      if (optionsSafe.nodeId && parsed.knowledgeNodeId
        && parsed.knowledgeNodeId !== optionsSafe.nodeId) {
        throw fail('response_node_mismatch', '协议引用了错误的节点：' + parsed.knowledgeNodeId);
      }
      const modelAssessment = parseAssessment(parsed.modelAssessment);
      const question = parsed.question === undefined || parsed.question === null
        ? null : validateModelQuestion(parsed.question, optionsSafe);
      return Object.freeze({
        ok: true,
        code: 'ok',
        visibleMessage,
        protocol: Object.freeze({
          protocolVersion: Protocol.PROTOCOL_VERSION,
          action: parsed.action,
          message: parsed.message.trim(),
          suggestedAction,
          modelAssessment,
          question
        })
      });
    } catch (e) {
      return Object.freeze({
        ok: false,
        code: e.code || 'invalidProtocol',
        visibleMessage,
        protocol: null
      });
    }
  }

  /* ---------- Socratic action selection ----------
     The conversational selector only accepts the model's semantic "confront"
     suggestion; all other moves are program rules. The model suggestion is
     recorded with its source and never becomes evidence. */
  function decision(action, source, basis) {
    return Object.freeze({ action, source, basis });
  }

  function chooseSocraticAction(input) {
    const o = input || {};
    const modelResult = Protocol.RESULTS.indexOf(o.modelAssessment) >= 0 ? o.modelAssessment : 'unknown';
    const suggested = SOCRATIC_ACTIONS.indexOf(o.modelSuggestion) >= 0 ? o.modelSuggestion : '';
    const scaffoldCount = Number(o.scaffoldCount || 0);
    const clarificationCount = Number(o.clarificationCount || 0);
    const studentText = text(o.studentText).trim();
    const hasPriorStudentText = o.hasPriorStudentText !== false;

    if (!studentText) return decision('clarify', 'program-rule', 'empty-answer');
    if (modelResult === 'correct') return decision('confirm', 'program-rule', 'assessment-correct');
    if (suggested === 'confront' && hasPriorStudentText && scaffoldCount < 3) {
      return decision('confront', 'model-suggestion', 'model-contradiction');
    }
    if (modelResult === 'ungraded' || modelResult === 'unknown') {
      if (clarificationCount < 1) return decision('clarify', 'program-rule', 'assessment-ungraded');
      if (scaffoldCount < 3) return decision('scaffold', 'program-rule', 'assessment-ungraded');
      return decision('stop', 'program-rule', 'clarify-exhausted');
    }
    if (modelResult === 'incorrect' || modelResult === 'partial') {
      if (scaffoldCount < 3) return decision('scaffold', 'program-rule', 'assessment-incorrect');
      return decision('stop', 'program-rule', 'scaffold-exhausted');
    }
    return decision('confirm', 'program-rule', 'assessment-unclear');
  }

  /* Program-graded check results bypass the Socratic selector: only the
     program can complete or trigger the single repair. */
  function chooseCheckAction(verifiedResult) {
    if (verifiedResult === 'correct') return decision('complete', 'program-rule', 'verified-correct');
    if (verifiedResult === 'incorrect' || verifiedResult === 'partial') {
      return decision('repair', 'program-rule', 'verified-incorrect');
    }
    return decision('clarify', 'program-rule', 'verified-ungraded');
  }

  /* ---------- turn state machine ---------- */
  function bindingSnapshot(input) {
    const o = input || {};
    return Object.freeze({
      turnId: nonEmpty(o.turnId, 'turnId'),
      requestId: nonEmpty(o.requestId, 'requestId'),
      learningSessionId: nonEmpty(o.learningSessionId, 'learningSessionId'),
      courseKey: nonEmpty(o.courseKey, 'courseKey'),
      chapterId: nonEmpty(o.chapterId, 'chapterId'),
      knowledgeNodeId: nonEmpty(o.knowledgeNodeId, 'knowledgeNodeId'),
      goal: text(o.goal).trim()
    });
  }

  function createTurn(input) {
    const bound = bindingSnapshot(input);
    let state = 'idle';
    let action = '';
    let repairCount = 0;
    let clarificationCount = 0;
    let scaffoldCount = 0;
    let invalidReason = '';

    function view() {
      return Object.freeze({
        state,
        action,
        repairCount,
        clarificationCount,
        scaffoldCount,
        attemptCount: 1 + repairCount + clarificationCount,
        binding: bound,
        invalidReason
      });
    }
    function terminal() {
      return TERMINAL_STATES.indexOf(state) >= 0;
    }
    function ensure(expected) {
      if (terminal()) throw fail('terminal', '教学回合已结束：' + state);
      if (expected && [].concat(expected).indexOf(state) < 0) {
        throw fail('invalidTransition', '不能从 ' + state + ' 进入下一步');
      }
    }
    function set(next, expected) {
      ensure(expected);
      state = next;
      return view();
    }
    function finish(next, reason) {
      if (terminal()) return view();
      invalidReason = text(reason);
      state = next;
      return view();
    }

    return {
      binding: bound,
      view,
      isTerminal: terminal,
      start() { action = 'diagnose'; return set('diagnosing', 'idle'); },
      startCheck() { action = 'check'; return set('awaiting_check_answer', 'idle'); },
      showDiagnosisQuestion() { action = 'diagnose'; return set('awaiting_diagnosis_answer', 'diagnosing'); },
      receiveDiagnosisAnswer(answer) {
        ensure('awaiting_diagnosis_answer');
        if (!text(answer).trim()) throw fail('emptyAnswer', '诊断回答不能为空');
        return set('choosing_action');
      },
      continueDiagnosis() { action = 'diagnose'; return set('awaiting_diagnosis_answer', 'choosing_action'); },
      beginExplain() { action = 'explain'; return set('explaining', 'choosing_action'); },
      finishExplain() { action = 'check'; return set('awaiting_check_answer', 'explaining'); },
      receiveCheckAnswer(answer) {
        ensure(['awaiting_check_answer', 'awaiting_recheck_answer']);
        if (!text(answer).trim()) throw fail('emptyAnswer', '检查回答不能为空');
        return set('checking');
      },
      applyGradedResult(result) {
        ensure('checking');
        if (Protocol.RESULTS.indexOf(result) < 0) {
          throw fail('invalidResult', '非法判分结果：' + result);
        }
        if (result === 'correct') {
          action = 'completed';
          return set('completed');
        }
        if (result === 'incorrect' || result === 'partial') {
          if (repairCount >= 1) {
            action = 'stopped';
            return set('stopped');
          }
          repairCount += 1;
          action = 'repair';
          return set('repairing');
        }
        clarificationCount += 1;
        if (clarificationCount > 1) {
          action = 'stopped';
          return set('stopped');
        }
        action = 'needs_clarification';
        return set('needs_clarification');
      },
      beginRepair() { action = 'repair'; return set('awaiting_recheck_answer', 'repairing'); },
      continueAfterClarification() { action = 'check'; return set('awaiting_recheck_answer', 'needs_clarification'); },
      markScaffold() {
        ensure();
        if (scaffoldCount >= 3) throw fail('scaffoldExhausted', '脚手架提示已用完');
        scaffoldCount += 1;
        return view();
      },
      stop(reason) { return finish('stopped', reason || 'stopped'); },
      invalidate(reason) { return finish('stale', reason || 'stale'); },
      cancel() { return finish('cancelled'); },
      fail(reason) { return finish('failed', reason || 'failed'); }
    };
  }

  /* ---------- evidence, mastery, selection ---------- */
  function evidenceScore(evidence) {
    if (!evidence || evidence.voided === true) return null;
    if (evidence.verifiedBy === 'none') return null;
    const hints = Array.isArray(evidence.hintsUsed) ? evidence.hintsUsed.length : evidence.hintsUsed;
    if (evidence.result === 'correct') {
      const hinted = evidence.independent === false || (typeof hints === 'number' && hints > 0);
      return hinted ? 0.5 : 1;
    }
    if (evidence.result === 'partial') return 0.5;
    if (evidence.result === 'incorrect') return 0;
    return null;
  }

  function buildEvidenceRecord(input) {
    const o = input || {};
    const courseId = nonEmpty(o.courseId, 'courseId');
    const nodeId = nonEmpty(o.nodeId, 'nodeId');
    const evidence = Protocol.validateEvidenceDraft({
      evidenceId: o.evidenceId || ('ev-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8)),
      knowledgeNodeId: o.knowledgeNodeId || nodeId,
      questionId: o.questionId || '',
      result: o.result,
      errorType: o.errorType || 'none',
      hintsUsed: o.hintsUsed === undefined ? 0 : o.hintsUsed,
      independent: o.independent === undefined ? true : o.independent,
      attemptCount: o.attemptCount === undefined ? 1 : o.attemptCount,
      confidence: o.confidence,
      responseTimeMs: o.responseTimeMs,
      source: o.source,
      sessionId: o.sessionId || '',
      turnId: o.turnId || '',
      verifiedBy: o.verifiedBy,
      modelAssessment: o.modelAssessment === null ? undefined : o.modelAssessment,
      voided: o.voided === undefined ? false : o.voided,
      createdAt: o.createdAt || new Date().toISOString()
    });
    if (evidence.knowledgeNodeId !== nodeId) {
      throw fail('evidence_node_mismatch', '证据节点与记录节点不一致');
    }
    const question = o.question ? Protocol.validateQuestionSpec(o.question) : null;
    return Object.freeze({
      courseId,
      nodeId,
      answer: text(o.answer).slice(0, ANSWER_LIMIT),
      question,
      evidence
    });
  }

  function normalizeEvidenceStore(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)
      || input.version !== EVIDENCE_VERSION || !Array.isArray(input.items)) {
      return Object.freeze({
        store: Object.freeze({ version: EVIDENCE_VERSION, items: Object.freeze([]) }),
        dropped: 0,
        valid: false
      });
    }
    const items = [];
    let dropped = 0;
    for (const raw of input.items) {
      try {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw fail('invalid_record', '证据记录必须是对象');
        const evidence = Protocol.validateEvidenceDraft(raw.evidence);
        const question = raw.question === null || raw.question === undefined
          ? null : Protocol.validateQuestionSpec(raw.question);
        const courseId = nonEmpty(raw.courseId, 'courseId');
        const nodeId = nonEmpty(raw.nodeId, 'nodeId');
        if (evidence.knowledgeNodeId !== nodeId) {
          throw fail('evidence_node_mismatch', '证据节点与记录节点不一致');
        }
        items.push(Object.freeze({
          courseId,
          nodeId,
          answer: text(raw.answer).slice(0, ANSWER_LIMIT),
          question,
          evidence
        }));
      } catch (e) {
        dropped += 1;
      }
    }
    return Object.freeze({
      store: Object.freeze({ version: EVIDENCE_VERSION, items: Object.freeze(items) }),
      dropped,
      valid: true
    });
  }

  function masteryFor(evidenceItems, node) {
    const target = node && node.id ? node : null;
    if (!target) throw fail('invalid_node', '缺少知识节点');
    const relevant = (Array.isArray(evidenceItems) ? evidenceItems : [])
      .filter(record => {
        const e = record && record.evidence;
        if (!e || e.knowledgeNodeId !== target.id) return false;
        if (isExternalNodeId(target.id)) return false;
        if (e.source === 'diagnostic') return false;
        return evidenceScore(e) !== null;
      })
      .sort((a, b) => (Date.parse(a.evidence.createdAt) || 0) - (Date.parse(b.evidence.createdAt) || 0));
    const recent = relevant.slice(-MASTERY_WINDOW).map(record => record.evidence);
    const scores = recent.map(evidenceScore);
    const count = scores.length;
    const average = count ? scores.reduce((sum, value) => sum + value, 0) / count : 0;
    const procedural = target.type === 'procedure';
    const mastered = procedural && count >= MASTERY_WINDOW && average >= MASTERY_THRESHOLD;
    let status = 'qualitative';
    if (procedural) {
      if (mastered) status = 'mastered';
      else if (count >= MASTERY_WINDOW) status = 'learning';
      else status = 'insufficient';
    }
    return Object.freeze({
      nodeId: target.id,
      type: target.type,
      status,
      count,
      required: MASTERY_WINDOW,
      average,
      mastered,
      scores: Object.freeze(scores)
    });
  }

  function lastUsedMap(evidenceItems) {
    const used = Object.create(null);
    (Array.isArray(evidenceItems) ? evidenceItems : []).forEach(record => {
      const questionId = (record && record.question && record.question.questionId)
        || (record && record.evidence && record.evidence.questionId);
      if (!questionId) return;
      const at = Date.parse(record.evidence && record.evidence.createdAt) || 0;
      if (!(questionId in used) || at > used[questionId]) used[questionId] = at;
    });
    return used;
  }

  function pickLeastUsed(list, evidenceItems) {
    if (!Array.isArray(list) || !list.length) return null;
    const used = lastUsedMap(evidenceItems);
    return list.slice().sort((a, b) => {
      const delta = (used[a.id] || 0) - (used[b.id] || 0);
      if (delta) return delta;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    })[0];
  }

  function pickItem(model, nodeId, evidenceItems) {
    const list = model && model.itemsByNode ? model.itemsByNode[nodeId] : null;
    return pickLeastUsed(list, evidenceItems);
  }

  function pickDiagnostic(model, courseId, prerequisite, evidenceItems) {
    const byCourse = model && model.diagnosticsByPrereq ? model.diagnosticsByPrereq[courseId] : null;
    return pickLeastUsed(byCourse ? byCourse[prerequisite] : null, evidenceItems);
  }

  function diagnosticDue(evidenceItems, courseId, prerequisite, nowMs, maxAgeMs) {
    const nodeId = externalNodeId(courseId, prerequisite);
    const now = typeof nowMs === 'number' ? nowMs : Date.now();
    const maxAge = typeof maxAgeMs === 'number' ? maxAgeMs : DIAGNOSTIC_MAX_AGE_MS;
    return !(Array.isArray(evidenceItems) ? evidenceItems : []).some(record => {
      const e = record && record.evidence;
      if (!e || e.knowledgeNodeId !== nodeId) return false;
      if (e.result !== 'correct' || e.verifiedBy !== 'deterministic' || e.voided) return false;
      const at = Date.parse(e.createdAt);
      return Number.isFinite(at) && at >= now - maxAge;
    });
  }

  const mathAdapter = Object.freeze({
    id: 'math-v1',
    externalNodeId,
    isExternalNodeId,
    gradeAnswer,
    buildSpecFromItem,
    buildSpecFromDiagnostic,
    validateModelQuestion,
    pickItem,
    pickDiagnostic,
    diagnosticDue,
    masteryFor
  });

  return Object.freeze({
    ENGINE_VERSION,
    EVIDENCE_VERSION,
    EVIDENCE_LIMIT,
    ANSWER_LIMIT,
    MASTERY_WINDOW,
    MASTERY_THRESHOLD,
    DIAGNOSTIC_MAX_AGE_MS,
    SOCRATIC_ACTIONS,
    TURN_STATES,
    TERMINAL_STATES,
    externalNodeId,
    isExternalNodeId,
    parseNumeric,
    gradeAnswer,
    buildSpecFromItem,
    buildSpecFromDiagnostic,
    validateModelQuestion,
    parseTutorResponse,
    chooseSocraticAction,
    chooseCheckAction,
    createTurn,
    evidenceScore,
    buildEvidenceRecord,
    normalizeEvidenceStore,
    masteryFor,
    pickItem,
    pickDiagnostic,
    diagnosticDue,
    mathAdapter
  });
});
