/* AI Study Buddy. Pure data contracts for the V2 teaching turn.
   See LICENSE for terms. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.TutorProtocol = api;
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';

  const PROTOCOL_VERSION = 'tutor-protocol-v1';
  const ACTIONS = Object.freeze(['diagnose', 'explain', 'check', 'repair', 'review', 'needs_clarification', 'completed']);
  const RESULTS = Object.freeze(['correct', 'incorrect', 'partial', 'unknown', 'ungraded']);
  const ERROR_TYPES = Object.freeze(['conceptual', 'procedural', 'computational', 'reading', 'careless', 'none']);
  const QUESTION_TYPES = Object.freeze(['mcq', 'numeric', 'symbolic', 'free_response']);
  const VERIFIED_BY = Object.freeze(['deterministic', 'model', 'none']);
  const STREAM_EVENTS = Object.freeze(['start', 'text_delta', 'tool_call', 'usage', 'done', 'error']);
  const EVIDENCE_SOURCES = Object.freeze(['diagnostic', 'practice', 'review', 'exam']);

  function fail(code, message) {
    const e = new Error(message);
    e.code = code;
    return e;
  }
  function obj(value, name) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw fail('invalid_' + name, name + ' 必须是对象');
    return value;
  }
  function str(value, name) {
    if (typeof value !== 'string' || !value.trim()) throw fail('invalid_' + name, name + ' 必须是非空字符串');
    return value;
  }
  function optStr(value, name) {
    if (value === undefined || value === null || value === '') return '';
    return str(value, name);
  }
  function num(value, name, min, max) {
    if (typeof value !== 'number' || !Number.isFinite(value)) throw fail('invalid_' + name, name + ' 必须是数字');
    if (min !== undefined && value < min) throw fail('invalid_' + name, name + ' 太小');
    if (max !== undefined && value > max) throw fail('invalid_' + name, name + ' 太大');
    return value;
  }
  function bool(value, name) {
    if (typeof value !== 'boolean') throw fail('invalid_' + name, name + ' 必须是布尔值');
    return value;
  }
  function oneOf(value, allowed, name) {
    if (allowed.indexOf(value) < 0) throw fail('invalid_' + name, name + ' 只能是 ' + allowed.join(' / '));
    return value;
  }
  function arrStr(value, name) {
    if (value === undefined) return [];
    if (!Array.isArray(value) || value.some(v => typeof v !== 'string' || !v.trim())) {
      throw fail('invalid_' + name, name + ' 必须是非空字符串数组');
    }
    return value.slice();
  }
  function messages(value) {
    if (!Array.isArray(value) || value.length === 0) throw fail('invalid_messages', 'messages 不能为空');
    return value.map(function (m) {
      obj(m, 'message');
      return Object.freeze({
        role: oneOf(m.role, ['system', 'user', 'assistant', 'tool'], 'role'),
        content: str(m.content, 'content')
      });
    });
  }

  function validateTutorTurnRequest(input) {
    const o = obj(input, 'TutorTurnRequest');
    if (o.protocolVersion !== PROTOCOL_VERSION) {
      throw fail('unsupported_version', '不支持的协议版本：' + o.protocolVersion);
    }
    return Object.freeze({
      protocolVersion: PROTOCOL_VERSION,
      turnId: str(o.turnId, 'turnId'),
      requestId: str(o.requestId, 'requestId'),
      learningSessionId: str(o.learningSessionId, 'learningSessionId'),
      courseKey: str(o.courseKey, 'courseKey'),
      chapterId: str(o.chapterId, 'chapterId'),
      knowledgeNodeId: optStr(o.knowledgeNodeId, 'knowledgeNodeId'),
      action: oneOf(o.action, ACTIONS, 'action'),
      messages: Object.freeze(messages(o.messages)),
      contextRefs: Object.freeze(arrStr(o.contextRefs, 'contextRefs')),
      responseFormat: optStr(o.responseFormat, 'responseFormat')
    });
  }

  function validateQuestionSpec(input) {
    const o = obj(input, 'QuestionSpec');
    const type = oneOf(o.type, QUESTION_TYPES, 'type');
    const options = type === 'mcq' ? arrStr(o.options, 'options') : [];
    if (type === 'mcq' && options.length < 2) throw fail('invalid_options', '选择题至少两个选项');
    return Object.freeze({
      questionId: str(o.questionId, 'questionId'),
      knowledgeNodeId: str(o.knowledgeNodeId, 'knowledgeNodeId'),
      type: type,
      prompt: str(o.prompt, 'prompt'),
      options: Object.freeze(options),
      expectedAnswer: optStr(o.expectedAnswer, 'expectedAnswer'),
      rubric: optStr(o.rubric, 'rubric'),
      difficulty: num(o.difficulty, 'difficulty', 1, 3),
      sourceRefs: Object.freeze(arrStr(o.sourceRefs, 'sourceRefs')),
      verification: oneOf(o.verification, VERIFIED_BY, 'verification')
    });
  }

  function validateEvidenceDraft(input) {
    const o = obj(input, 'EvidenceDraft');
    const hints = o.hintsUsed === undefined ? 0 : o.hintsUsed;
    if (typeof hints !== 'number' && !Array.isArray(hints)) {
      throw fail('invalid_hintsUsed', 'hintsUsed 必须是数字或数组');
    }
    return Object.freeze({
      evidenceId: str(o.evidenceId, 'evidenceId'),
      knowledgeNodeId: str(o.knowledgeNodeId, 'knowledgeNodeId'),
      questionId: optStr(o.questionId, 'questionId'),
      result: oneOf(o.result, RESULTS, 'result'),
      errorType: oneOf(o.errorType === undefined ? 'none' : o.errorType, ERROR_TYPES, 'errorType'),
      hintsUsed: Array.isArray(hints) ? Object.freeze(hints.slice()) : hints,
      independent: o.independent === undefined ? true : bool(o.independent, 'independent'),
      attemptCount: o.attemptCount === undefined ? 1 : num(o.attemptCount, 'attemptCount', 1),
      confidence: o.confidence === undefined || o.confidence === null
        ? null : num(o.confidence, 'confidence', 0, 100),
      responseTimeMs: o.responseTimeMs === undefined || o.responseTimeMs === null
        ? null : num(o.responseTimeMs, 'responseTimeMs', 0),
      source: oneOf(o.source, EVIDENCE_SOURCES, 'source'),
      sessionId: optStr(o.sessionId, 'sessionId'),
      turnId: optStr(o.turnId, 'turnId'),
      verifiedBy: oneOf(o.verifiedBy, VERIFIED_BY, 'verifiedBy'),
      modelAssessment: o.modelAssessment === undefined || o.modelAssessment === null
        ? null : Object.freeze(obj(o.modelAssessment, 'modelAssessment')),
      voided: o.voided === undefined ? false : bool(o.voided, 'voided'),
      createdAt: str(o.createdAt, 'createdAt')
    });
  }

  function validateTutorStreamEvent(input) {
    const o = obj(input, 'TutorStreamEvent');
    const type = oneOf(o.type, STREAM_EVENTS, 'type');
    const out = { type: type };
    if (type === 'text_delta') out.text = str(o.text, 'text');
    if (type === 'tool_call') {
      out.name = str(o.name, 'name');
      out.args = Object.freeze(obj(o.args === undefined ? {} : o.args, 'args'));
    }
    if (type === 'usage') out.usage = Object.freeze(obj(o.usage, 'usage'));
    if (type === 'error') {
      out.code = optStr(o.code, 'code');
      out.message = str(o.message, 'message');
    }
    return Object.freeze(out);
  }

  return Object.freeze({
    PROTOCOL_VERSION: PROTOCOL_VERSION,
    ACTIONS: ACTIONS,
    RESULTS: RESULTS,
    ERROR_TYPES: ERROR_TYPES,
    QUESTION_TYPES: QUESTION_TYPES,
    VERIFIED_BY: VERIFIED_BY,
    STREAM_EVENTS: STREAM_EVENTS,
    EVIDENCE_SOURCES: EVIDENCE_SOURCES,
    validateTutorTurnRequest: validateTutorTurnRequest,
    validateQuestionSpec: validateQuestionSpec,
    validateEvidenceDraft: validateEvidenceDraft,
    validateTutorStreamEvent: validateTutorStreamEvent
  });
});
