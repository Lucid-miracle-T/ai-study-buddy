/* Pure backup parser and validator. It never accesses browser storage. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AIStudyBackupValidator = factory();
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';

  const EXACT_KEYS = new Set([
    'gx.course', 'gx.bkn', 'gx.msgs', 'gx.prog', 'gx.ctx', 'gx.cards',
    'gx.chat', 'gx.chat.sessions', 'gx.chat.cur', 'gx.chat.members', 'gx.chat.migrated',
    'gx.vpos.set', 'gx.vpos.lec', 'gx.vpos.ctx', 'gx.myps', 'gx.pm', 'gx.who', 'gx.me',
    'gx.avatars', 'gx.pref', 'gx.meth.v2', 'gx.meth', 'gx.meth.archive', 'gx.mode',
    'gx.pace', 'gx.qden', 'gx.act', 'gx.sendkey', 'gx.fsz', 'gx.syma', 'gx.symt',
    'gx.tts', 'gx.ttsrate', 'gx.theme', 'gx.stats', 'gx.view', 'gx.guide.seen',
    'gx.hasbook', 'gx.wfilter', 'gx.cfg',
    'gxv2.profile', 'gxv2.evidence', 'gxv2.review'
  ]);
  const PREFIXES = [
    'gx.bkn.', 'gx.msgs.', 'gx.prog.', 'gx.ctx.', 'gx.csel.',
    'gx.sess.', 'gx.cur.', 'gx.chat.log.'
  ];
  const SENSITIVE_FIELDS = new Set([
    'key', 'apikey', 'xapikey', 'invite', 'invitecode', 'invitationcode',
    'proxyinvite', 'proxyinvitecode', 'proxy', 'proxyurl', 'proxybaseurl',
    'proxykey', 'proxycredential', 'proxycredentials', 'proxytoken',
    'proxyauth', 'proxyauthorization', 'password', 'passwd', 'authorization',
    'token', 'accesstoken', 'refreshtoken', 'authtoken', 'idtoken',
    'sessiontoken', 'bearertoken', 'credential', 'credentials', 'secret',
    'secretkey', 'clientsecret', 'connectionkey', 'connectionstring',
    'connectiontoken', 'privatekey', 'accesskey', 'accesskeyid',
    'accesskeysecret', 'accountkey', 'cookie', 'setcookie'
  ]);
  const EVIDENCE_RESULTS = new Set(['correct', 'incorrect', 'partial', 'unknown', 'ungraded']);
  const EVIDENCE_ERROR_TYPES = new Set(['conceptual', 'procedural', 'computational', 'reading', 'careless', 'none']);
  const EVIDENCE_SOURCES = new Set(['diagnostic', 'practice', 'review', 'exam']);
  const EVIDENCE_VERIFIED_BY = new Set(['deterministic', 'model', 'none']);
  const QUESTION_TYPES = new Set(['mcq', 'numeric', 'symbolic', 'free_response']);
  const EVIDENCE_LIMIT = 500;
  const REVIEW_LIMIT = 200;
  const DEFAULT_LIMITS = {
    maxJsonBytes: 50 * 1024 * 1024,
    maxAttachmentBytes: 8 * 1024 * 1024,
    maxAttachmentTotalBytes: 32 * 1024 * 1024,
    maxBookImageBytes: 2 * 1024 * 1024,
    maxBookImageTotalBytes: 20 * 1024 * 1024,
    maxBookImages: 2000,
    maxChapters: 100000,
    maxVideoItems: 100000
  };
  const IMAGE_DATA = /^data:(image\/(?:png|jpeg|jpg|webp|gif|svg\+xml));base64,([A-Za-z0-9+/]*={0,2})$/i;
  function isImageData(value) {
    if (typeof value !== 'string' || value === '') return false;
    const match = IMAGE_DATA.exec(value);
    return !!match && match[2].length % 4 !== 1;
  }
  function imageMime(value) {
    return String(value || '').toLowerCase().replace('image/jpg', 'image/jpeg');
  }
  function imageBytes(base64) {
    const padding = (String(base64).match(/=+$/) || [''])[0].length;
    return Math.max(0, Math.floor(String(base64).length * 3 / 4) - padding);
  }

  function error(code, path, message) {
    return { code, path, message };
  }

  function warning(code, path, message) {
    return { code, path, message };
  }

  function isPlainObject(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  }

  function cloneJson(value, path = '$', ancestors = new Set()) {
    if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
    if (typeof value === 'number') {
      if (!Number.isFinite(value)) throw new TypeError(path + ': non-finite number');
      return value;
    }
    if (typeof value !== 'object' || ancestors.has(value)) {
      throw new TypeError(path + ': unsupported or cyclic value');
    }
    if (!Array.isArray(value) && !isPlainObject(value)) {
      throw new TypeError(path + ': unsupported object type');
    }
    ancestors.add(value);
    try {
      if (Array.isArray(value)) return value.map((item, index) => cloneJson(item, path + '[' + index + ']', ancestors));
      const result = Object.create(null);
      for (const key of Object.keys(value)) result[key] = cloneJson(value[key], path + '.' + key, ancestors);
      return result;
    } finally {
      ancestors.delete(value);
    }
  }

  function canonicalJson(value, ancestors = new Set()) {
    if (value === null) return 'null';
    if (typeof value === 'string') return JSON.stringify(value);
    if (typeof value === 'boolean') return value ? 'true' : 'false';
    if (typeof value === 'number') {
      if (!Number.isFinite(value)) throw new TypeError('non-finite number');
      return Object.is(value, -0) ? '0' : JSON.stringify(value);
    }
    if (!value || typeof value !== 'object' || ancestors.has(value)) {
      throw new TypeError('unsupported or cyclic value');
    }
    if (!Array.isArray(value) && !isPlainObject(value)) throw new TypeError('unsupported object type');
    ancestors.add(value);
    try {
      if (Array.isArray(value)) return '[' + value.map(item => canonicalJson(item, ancestors)).join(',') + ']';
      return '{' + Object.keys(value).sort()
        .map(key => JSON.stringify(key) + ':' + canonicalJson(value[key], ancestors)).join(',') + '}';
    } finally {
      ancestors.delete(value);
    }
  }

  async function sha256Utf8(text) {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
      return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
    }
    if (typeof require === 'function') {
      const nodeCrypto = require('node:crypto');
      return nodeCrypto.createHash('sha256').update(text, 'utf8').digest('hex');
    }
    throw new Error('SHA-256 is unavailable');
  }

  async function hashCanonical(value) {
    return sha256Utf8(canonicalJson(value));
  }

  function keyAllowed(key) {
    if (typeof key !== 'string') return false;
    const isV1 = key.indexOf('gx.') === 0;
    const isV2 = key.indexOf('gxv2.') === 0;
    if (!isV1 && !isV2) return false;
    if (key === 'gx.key' || key === 'gx.proxy' || key.indexOf('gx.sync.') === 0) return false;
    return EXACT_KEYS.has(key) || PREFIXES.some(prefix => key.startsWith(prefix) && key.length > prefix.length);
  }

  function sensitiveName(name) {
    return SENSITIVE_FIELDS.has(String(name).toLowerCase().replace(/[^a-z0-9]/g, ''));
  }

  function redactKey(key) {
    const safe = String(key).replace(/[^a-zA-Z0-9_.-]/g, '_');
    return safe.length <= 7 ? safe.slice(0, 2) + '…' + safe.slice(-2) : safe.slice(0, 3) + '…' + safe.slice(-4);
  }

  function jsonObject(value) {
    return isPlainObject(value);
  }

  function record(value) {
    return jsonObject(value);
  }

  function hasStringId(value) {
    return record(value) && typeof value.id === 'string' && value.id.length > 0;
  }

  function sanitizeValue(value, path, result, stripCredentials) {
    if (value === null || typeof value === 'string' || typeof value === 'boolean' || typeof value === 'number') return value;
    if (Array.isArray(value)) return value.map((item, index) => sanitizeValue(item, path + '[' + index + ']', result, stripCredentials));
    const output = Object.create(null);
    for (const key of Object.keys(value)) {
      const itemPath = path + '.' + key;
      if (sensitiveName(key)) {
        result.credentialExclusions.push(itemPath);
        if (!stripCredentials) result.errors.push(error('credentialFieldPresent', itemPath, '备份包含凭证字段'));
        continue;
      }
      output[key] = sanitizeValue(value[key], itemPath, result, stripCredentials);
    }
    return output;
  }

  function validateQuestionShape(question, path, result) {
    if (!isPlainObject(question)) {
      result.errors.push(error('invalidEvidenceQuestion', path, '题目必须是对象'));
      return;
    }
    for (const field of ['questionId', 'knowledgeNodeId', 'prompt']) {
      if (typeof question[field] !== 'string' || !question[field].trim()) {
        result.errors.push(error('invalidEvidenceQuestion', path + '.' + field, '题目缺少 ' + field));
      }
    }
    if (!QUESTION_TYPES.has(question.type)) {
      result.errors.push(error('invalidEvidenceQuestion', path + '.type', '题目类型非法'));
    }
    if (!Array.isArray(question.options) || question.options.some(option => typeof option !== 'string')) {
      result.errors.push(error('invalidEvidenceQuestion', path + '.options', '选项必须是字符串数组'));
    }
    for (const field of ['expectedAnswer', 'rubric']) {
      if (typeof question[field] !== 'string') {
        result.errors.push(error('invalidEvidenceQuestion', path + '.' + field, field + ' 必须是字符串'));
      }
    }
    if (!Number.isFinite(question.difficulty) || question.difficulty < 1 || question.difficulty > 3) {
      result.errors.push(error('invalidEvidenceQuestion', path + '.difficulty', '难度必须是 1–3'));
    }
    if (!Array.isArray(question.sourceRefs) || question.sourceRefs.some(ref => typeof ref !== 'string')) {
      result.errors.push(error('invalidEvidenceQuestion', path + '.sourceRefs', '来源必须是字符串数组'));
    }
    if (!EVIDENCE_VERIFIED_BY.has(question.verification)) {
      result.errors.push(error('invalidEvidenceQuestion', path + '.verification', '判分方式非法'));
    }
  }

  function validateEvidenceShape(draft, path, result) {
    if (!isPlainObject(draft)) {
      result.errors.push(error('invalidEvidenceRecord', path, '证据必须是对象'));
      return;
    }
    for (const field of ['evidenceId', 'knowledgeNodeId']) {
      if (typeof draft[field] !== 'string' || !draft[field].trim()) {
        result.errors.push(error('invalidEvidenceRecord', path + '.' + field, '证据缺少 ' + field));
      }
    }
    if (!EVIDENCE_RESULTS.has(draft.result)) {
      result.errors.push(error('invalidEvidenceRecord', path + '.result', '判分结果非法'));
    }
    if (!EVIDENCE_ERROR_TYPES.has(draft.errorType)) {
      result.errors.push(error('invalidEvidenceRecord', path + '.errorType', '错误类型非法'));
    }
    const hints = draft.hintsUsed;
    const validHints = (typeof hints === 'number' && Number.isFinite(hints) && hints >= 0)
      || (Array.isArray(hints) && hints.every(item => typeof item === 'string'));
    if (!validHints) result.errors.push(error('invalidEvidenceRecord', path + '.hintsUsed', '提示次数必须是数字或字符串数组'));
    if (typeof draft.independent !== 'boolean') {
      result.errors.push(error('invalidEvidenceRecord', path + '.independent', 'independent 必须是布尔值'));
    }
    if (!Number.isInteger(draft.attemptCount) || draft.attemptCount < 1) {
      result.errors.push(error('invalidEvidenceRecord', path + '.attemptCount', 'attemptCount 必须是正整数'));
    }
    if (!EVIDENCE_SOURCES.has(draft.source)) {
      result.errors.push(error('invalidEvidenceRecord', path + '.source', '证据来源非法'));
    }
    if (!EVIDENCE_VERIFIED_BY.has(draft.verifiedBy)) {
      result.errors.push(error('invalidEvidenceRecord', path + '.verifiedBy', '判分来源非法'));
    }
    if (typeof draft.voided !== 'boolean') {
      result.errors.push(error('invalidEvidenceRecord', path + '.voided', 'voided 必须是布尔值'));
    }
    if (typeof draft.createdAt !== 'string' || !draft.createdAt.trim()) {
      result.errors.push(error('invalidEvidenceRecord', path + '.createdAt', '证据缺少创建时间'));
    }
    for (const field of ['questionId', 'sessionId', 'turnId']) {
      if (draft[field] !== undefined && typeof draft[field] !== 'string') {
        result.errors.push(error('invalidEvidenceRecord', path + '.' + field, field + ' 必须是字符串'));
      }
    }
    for (const field of ['confidence', 'responseTimeMs']) {
      if (draft[field] !== undefined && draft[field] !== null && !Number.isFinite(draft[field])) {
        result.errors.push(error('invalidEvidenceRecord', path + '.' + field, field + ' 必须是有限数字或 null'));
      }
    }
    if (draft.modelAssessment !== undefined && draft.modelAssessment !== null && !isPlainObject(draft.modelAssessment)) {
      result.errors.push(error('invalidEvidenceRecord', path + '.modelAssessment', '模型评价必须是对象或 null'));
    }
  }

  function validateEvidenceStore(value, path, result) {
    if (!isPlainObject(value)) {
      result.errors.push(error('invalidEvidenceStore', path, '学习证据必须是 JSON 对象'));
      return;
    }
    if (value.version !== 1) {
      result.errors.push(error('invalidEvidenceVersion', path + '.version', '学习证据只支持 version 1'));
    }
    if (!Array.isArray(value.items)) {
      result.errors.push(error('invalidEvidenceItems', path + '.items', '学习证据 items 必须是数组'));
      return;
    }
    if (value.items.length > EVIDENCE_LIMIT) {
      result.errors.push(error('sizeLimit', path + '.items', '学习证据超过 ' + EVIDENCE_LIMIT + ' 条'));
    }
    value.items.forEach((item, index) => {
      const itemPath = path + '.items[' + index + ']';
      if (!isPlainObject(item)) {
        result.errors.push(error('invalidEvidenceRecord', itemPath, '证据记录必须是对象'));
        return;
      }
      if (typeof item.courseId !== 'string' || !item.courseId.trim()) {
        result.errors.push(error('invalidEvidenceRecord', itemPath + '.courseId', '证据记录缺少 courseId'));
      }
      if (typeof item.nodeId !== 'string' || !item.nodeId.trim()) {
        result.errors.push(error('invalidEvidenceRecord', itemPath + '.nodeId', '证据记录缺少 nodeId'));
      }
      if (typeof item.answer !== 'string' || item.answer.length > 500) {
        result.errors.push(error('invalidEvidenceRecord', itemPath + '.answer', '作答必须是 500 字以内的字符串'));
      }
      if (!Object.prototype.hasOwnProperty.call(item, 'question')) {
        result.errors.push(error('invalidEvidenceRecord', itemPath + '.question', '证据记录缺少 question'));
      } else if (item.question !== null) {
        validateQuestionShape(item.question, itemPath + '.question', result);
      }
      validateEvidenceShape(item.evidence, itemPath + '.evidence', result);
      if (isPlainObject(item.evidence) && item.evidence.knowledgeNodeId !== item.nodeId) {
        result.errors.push(error('invalidEvidenceRecord', itemPath, '证据节点与记录节点不一致'));
      }
    });
  }

  function validateReviewStore(value, path, result) {
    if (!isPlainObject(value)) {
      result.errors.push(error('invalidReviewStore', path, '复习计划必须是 JSON 对象'));
      return;
    }
    if (value.version !== 1) {
      result.errors.push(error('invalidReviewVersion', path + '.version', '复习计划只支持 version 1'));
    }
    if (!Array.isArray(value.items)) {
      result.errors.push(error('invalidReviewItems', path + '.items', '复习计划 items 必须是数组'));
      return;
    }
    if (value.items.length > REVIEW_LIMIT) {
      result.errors.push(error('sizeLimit', path + '.items', '复习项超过 ' + REVIEW_LIMIT + ' 条'));
    }
    function isoField(source, itemPath, name) {
      if (typeof source[name] !== 'string' || !source[name].trim()
        || Number.isNaN(Date.parse(source[name]))) {
        result.errors.push(error('invalidReviewItem', itemPath + '.' + name, name + ' 必须是 ISO 日期字符串'));
      }
    }
    function numberField(source, itemPath, name, min, max) {
      if (!Number.isFinite(source[name]) || source[name] < min
        || (max !== undefined && source[name] > max)) {
        result.errors.push(error('invalidReviewItem', itemPath + '.' + name, name + ' 数值非法'));
      }
    }
    value.items.forEach((item, index) => {
      const itemPath = path + '.items[' + index + ']';
      if (!isPlainObject(item)) {
        result.errors.push(error('invalidReviewItem', itemPath, '复习项必须是对象'));
        return;
      }
      if (typeof item.nodeId !== 'string' || !item.nodeId.trim()) {
        result.errors.push(error('invalidReviewItem', itemPath + '.nodeId', '复习项缺少 nodeId'));
      }
      if (typeof item.courseId !== 'string' || !item.courseId.trim()) {
        result.errors.push(error('invalidReviewItem', itemPath + '.courseId', '复习项缺少 courseId'));
      }
      if (!isPlainObject(item.card)) {
        result.errors.push(error('invalidReviewItem', itemPath + '.card', '复习项缺少 FSRS card'));
        return;
      }
      isoField(item.card, itemPath + '.card', 'due');
      ['stability', 'difficulty', 'elapsed_days', 'scheduled_days', 'learning_steps']
        .forEach(name => numberField(item.card, itemPath + '.card', name, 0));
      ['reps', 'lapses'].forEach(name => numberField(item.card, itemPath + '.card', name, 0));
      if (!Number.isInteger(item.card.state) || item.card.state < 0 || item.card.state > 3) {
        result.errors.push(error('invalidReviewItem', itemPath + '.card.state', 'FSRS state 必须是 0–3'));
      }
      if (item.card.last_review !== null && item.card.last_review !== undefined) {
        isoField(item.card, itemPath + '.card', 'last_review');
      }
      if (typeof item.lastEvidenceId !== 'string') {
        result.errors.push(error('invalidReviewItem', itemPath + '.lastEvidenceId', 'lastEvidenceId 必须是字符串'));
      }
      if (typeof item.lastSessionId !== 'string') {
        result.errors.push(error('invalidReviewItem', itemPath + '.lastSessionId', 'lastSessionId 必须是字符串'));
      }
      isoField(item, itemPath, 'lastRatedAt');
      isoField(item, itemPath, 'createdAt');
      isoField(item, itemPath, 'updatedAt');
    });
  }

  function validateValueShape(key, value, path, result, strictConfig) {
    if ((key === 'gx.msgs' || key.startsWith('gx.msgs.') || key === 'gx.chat'
      || key.startsWith('gx.chat.log.') || key === 'gx.cards') &&
      (!Array.isArray(value) || !value.every(record))) {
      result.errors.push(error('invalidValueType', path, '消息、群聊和闪卡必须是对象数组'));
    }
    if ((key === 'gx.ctx' || key.startsWith('gx.ctx.') || key === 'gx.chat.members') &&
      (!Array.isArray(value) || !value.every(item => typeof item === 'string'))) {
      result.errors.push(error('invalidValueType', path, '章节勾选和成员必须是字符串数组'));
    }
    if ((key === 'gx.chat.sessions' || key.startsWith('gx.sess.')) &&
      (!Array.isArray(value) || !value.every(hasStringId))) {
      result.errors.push(error('invalidValueType', path, '学习节和群聊会话必须包含稳定 ID'));
    }
    if ((key === 'gx.prog' || key.startsWith('gx.prog.') ||
      ['gx.cfg', 'gx.myps', 'gx.pm', 'gx.me', 'gx.avatars', 'gx.stats'].includes(key)) &&
      value !== null && !jsonObject(value)) {
      result.errors.push(error('invalidValueType', path, '进度、偏好和配置必须是 JSON 对象'));
    }
    /* V2 完整导出只保留 gx.cfg 的 prov/model；其他字段会在重收集时被剥离，
       必须在校验阶段拒绝，避免“校验通过→写入→写后复算失败”。 */
    if (strictConfig && key === 'gx.cfg' && value !== null && jsonObject(value)) {
      Object.keys(value).forEach(function (name) {
        if (name !== 'prov' && name !== 'model') {
          result.errors.push(error('invalidConfigField', path + '.' + name, 'gx.cfg 只允许 prov 和 model'));
        } else if (typeof value[name] !== 'string') {
          result.errors.push(error('invalidConfigField', path + '.' + name, 'gx.cfg 的 prov/model 必须是字符串'));
        }
      });
    }
    if (key === 'gxv2.profile' && value !== null) {
      if (!jsonObject(value)) {
        result.errors.push(error('invalidValueType', path, '学习档案必须是 JSON 对象'));
      } else {
        if (value.version !== 1) {
          result.errors.push(error('invalidProfileVersion', path + '.version', '学习档案只支持 version 1'));
        }
        ['id', 'stage', 'grade', 'subject', 'course', 'goal', 'createdAt', 'updatedAt'].forEach(function (field) {
          if (typeof value[field] !== 'string' || !value[field].trim()) {
            result.errors.push(error('invalidProfileField', path + '.' + field, '学习档案缺少 ' + field));
          }
        });
      }
    }
    if (key === 'gxv2.evidence' && value !== null) {
      validateEvidenceStore(value, path, result);
    }
    if (key === 'gxv2.review' && value !== null) {
      validateReviewStore(value, path, result);
    }
  }

  function normalizeRows(rows, source, result, stripCredentials) {
    if (!Array.isArray(rows)) {
      result.errors.push(error('invalidLocalStorage', 'data.localStorage', 'localStorage 必须是数组'));
      return [];
    }
    const seen = new Set();
    const output = [];
    for (let index = 0; index < rows.length; index++) {
      const row = rows[index];
      const path = 'data.localStorage[' + index + ']';
      if (!record(row) || Object.keys(row).some(key => key !== 'key' && key !== 'value')
        || typeof row.key !== 'string' || !Object.prototype.hasOwnProperty.call(row, 'value')) {
        result.errors.push(error('invalidLocalStorageRow', path, 'localStorage 行必须只有 key 和 value'));
        continue;
      }
      if (seen.has(row.key)) {
        result.errors.push(error('duplicateLocalStorageKey', path + '.key', 'localStorage 键重复'));
        continue;
      }
      seen.add(row.key);
      if (!keyAllowed(row.key)) {
        if (row.key.indexOf('gx.') === 0 || row.key.indexOf('gxv2.') === 0) {
          result.unresolved.push('未知或内部键 ' + redactKey(row.key));
          result.warnings.push(warning('unknownKey', path + '.key', '键未进入恢复白名单'));
        } else {
          result.errors.push(error('invalidKey', path + '.key', '只允许 gx.* 或 gxv2.* 键'));
        }
        continue;
      }
      const value = sanitizeValue(row.value, path + '.value', result, stripCredentials);
      validateValueShape(row.key, value, path + '.value', result, source === 'v2');
      output.push({ key: row.key, value });
    }
    if (source === 'v2' && result.unresolved.length) {
      result.warnings.push(warning('unresolvedUserData', 'data.localStorage', '存在未进入恢复候选的用户键'));
    }
    return output;
  }

  function validateChapters(rows, result, limits) {
    if (!Array.isArray(rows)) {
      result.errors.push(error('invalidChapters', 'data.bookChapters', '教材章节必须是数组'));
      return [];
    }
    if (rows.length > limits.maxChapters) result.errors.push(error('sizeLimit', 'data.bookChapters', '章节数量超过上限'));
    const ids = new Set();
    const output = [];
    rows.forEach((row, index) => {
      const path = 'data.bookChapters[' + index + ']';
      if (!record(row) || typeof row.id !== 'string' || typeof row.file !== 'string'
        || typeof row.title !== 'string' || typeof row.txt !== 'string') {
        result.errors.push(error('invalidChapter', path, '章节字段类型不正确'));
        return;
      }
      if (!row.id || !row.file) {
        result.errors.push(error('invalidChapter', path, '章节 id 和 file 不能为空'));
        return;
      }
      if (ids.has(row.id)) {
        result.errors.push(error('duplicateChapterId', path + '.id', '章节 ID 重复'));
        return;
      }
      ids.add(row.id);
      if (!row.id.startsWith(row.file + '#')) {
        result.errors.push(error('chapterIdMismatch', path + '.id', '章节 ID 与文件名不匹配'));
      }
      output.push(sanitizeValue(row, path, result, false));
    });
    return output;
  }

  function validateVideos(rows, result, limits) {
    if (!Array.isArray(rows)) {
      result.errors.push(error('invalidVideos', 'data.videoCollections', '网课合集必须是数组'));
      return [];
    }
    const ids = new Set();
    const output = [];
    let itemCount = 0;
    rows.forEach((row, index) => {
      const path = 'data.videoCollections[' + index + ']';
      if (!record(row) || typeof row.id !== 'string' || !Array.isArray(row.items)
        || !row.items.every(record)) {
        result.errors.push(error('invalidVideoCollection', path, '网课合集结构不正确'));
        return;
      }
      if (!row.id) {
        result.errors.push(error('invalidVideoCollection', path + '.id', '网课合集 ID 不能为空'));
        return;
      }
      if (ids.has(row.id)) {
        result.errors.push(error('duplicateVideoId', path + '.id', '网课合集 ID 重复'));
        return;
      }
      ids.add(row.id);
      itemCount += row.items.length;
      row.items.forEach((item, itemIndex) => {
        if (typeof item.t !== 'string' || (item.u !== undefined && typeof item.u !== 'string')
          || (item.st !== undefined && (!Number.isInteger(item.st) || item.st < 0 || item.st > 2))) {
          result.errors.push(error('invalidVideoItem', path + '.items[' + itemIndex + ']', '课时字段类型不正确'));
        }
      });
      output.push(sanitizeValue(row, path, result, false));
    });
    if (itemCount > limits.maxVideoItems) result.errors.push(error('sizeLimit', 'data.videoCollections', '课时数量超过上限'));
    return output;
  }

  function validateBookImages(rows, result, limits) {
    if (!Array.isArray(rows)) {
      result.errors.push(error('invalidBookImages', 'data.bookImages', '教材图片必须是数组'));
      return [];
    }
    if (rows.length > limits.maxBookImages) {
      result.errors.push(error('sizeLimit', 'data.bookImages', '教材图片数量超过上限'));
    }
    const ids = new Set();
    const keys = new Set();
    const output = [];
    let total = 0;
    rows.forEach((row, index) => {
      const path = 'data.bookImages[' + index + ']';
      if (!record(row)) {
        result.errors.push(error('invalidBookImage', path, '教材图片记录必须是对象'));
        return;
      }
      const required = ['id', 'file', 'source', 'chapterId', 'caption', 'mime', 'data', 'createdAt'];
      const missing = required.filter(field => typeof row[field] !== 'string');
      if (missing.length) {
        result.errors.push(error('invalidBookImageField', path, '教材图片字段类型不正确：' + missing.join('、')));
        return;
      }
      if (!row.id || !row.file || !row.source) {
        result.errors.push(error('invalidBookImageField', path, '教材图片缺少 id/file/source'));
        return;
      }
      if (ids.has(row.id)) {
        result.errors.push(error('duplicateBookImageId', path + '.id', '教材图片 ID 重复'));
        return;
      }
      ids.add(row.id);
      const key = row.file + '\n' + row.source;
      if (keys.has(key)) {
        result.errors.push(error('duplicateBookImageSource', path + '.source', '同一教材的图片路径重复'));
        return;
      }
      keys.add(key);
      const match = IMAGE_DATA.exec(row.data);
      if (!match || match[2].length % 4 === 1) {
        result.errors.push(error('invalidBookImageData', path + '.data', '教材图片 MIME 或 base64 无效'));
        return;
      }
      const mime = imageMime(row.mime);
      if (imageMime(match[1]) !== mime) {
        result.errors.push(error('bookImageMimeMismatch', path + '.mime', '图片 MIME 与 data URI 不一致'));
      }
      const bytes = imageBytes(match[2]);
      if (bytes > limits.maxBookImageBytes) {
        result.errors.push(error('bookImageTooLarge', path + '.data', '单张教材图片超过大小上限'));
      }
      total += bytes;
      if (row.chapterId && row.chapterId.indexOf(row.file + '#') !== 0) {
        result.errors.push(error('bookImageChapterMismatch', path + '.chapterId', '教材图片章节 ID 与文件名不匹配'));
      }
      if (row.width !== null && row.width !== undefined && (!Number.isInteger(row.width) || row.width <= 0)) {
        result.errors.push(error('invalidBookImageSize', path + '.width', '图片宽度无效'));
      }
      if (row.height !== null && row.height !== undefined && (!Number.isInteger(row.height) || row.height <= 0)) {
        result.errors.push(error('invalidBookImageSize', path + '.height', '图片高度无效'));
      }
      if (Number.isNaN(Date.parse(row.createdAt))) {
        result.errors.push(error('invalidBookImageDate', path + '.createdAt', '图片创建时间无效'));
      }
      output.push(sanitizeValue(row, path, result, false));
    });
    if (total > limits.maxBookImageTotalBytes) {
      result.errors.push(error('bookImageTotalTooLarge', 'data.bookImages', '教材图片总量超过大小上限'));
    }
    return output;
  }

  function parseImage(value, path, result, attachments, limits) {
    if (value === '' || value === undefined || value === null) return;
    if (typeof value !== 'string') {
      result.errors.push(error('invalidAttachment', path, '题图和头像必须是 data URI 字符串'));
      return;
    }
    const match = IMAGE_DATA.exec(value);
    if (!match || match[2].length % 4 === 1) {
      result.errors.push(error('invalidAttachment', path, '图片 MIME 或 base64 无效'));
      return;
    }
    const padding = (match[2].match(/=+$/) || [''])[0].length;
    const bytes = Math.max(0, Math.floor(match[2].length * 3 / 4) - padding);
    if (bytes > limits.maxAttachmentBytes) result.errors.push(error('attachmentTooLarge', path, '单个附件超过大小上限'));
    attachments.total += bytes;
    attachments.values.add(value);
  }

  function rejectExternalAttachmentRefs(value, path, result, ancestors = new Set()) {
    if (!value || typeof value !== 'object' || ancestors.has(value)) return;
    ancestors.add(value);
    try {
      if (record(value)) {
        for (const [key, item] of Object.entries(value)) {
          if (key === 'attachmentId' || key === 'attachmentIds' || key === 'attachmentRef') {
            result.errors.push(error('missingAttachment', path + '.' + key, '当前格式没有可验证的外部附件表'));
          }
          rejectExternalAttachmentRefs(item, path + '.' + key, result, ancestors);
        }
      } else if (Array.isArray(value)) {
        value.forEach((item, index) => rejectExternalAttachmentRefs(item, path + '[' + index + ']', result, ancestors));
      }
    } finally { ancestors.delete(value); }
  }

  function localMap(rows) {
    return new Map(rows.map(row => [row.key, row.value]));
  }

  function recomputeCounts(data, schemaVersion) {
    const local = data.localStorage ? localMap(data.localStorage) : null;
    const cards = local?.get('gx.cards') || [];
    const groups = local?.get('gx.chat.sessions') || [];
    const groupIds = new Set(groups.map(group => group.id));
    const images = new Set();
    let messages = 0;
    let studySessions = 0;
    if (local) {
      for (const [key, value] of local) {
        if (key.startsWith('gx.sess.') && Array.isArray(value)) studySessions += value.length;
        if ((key === 'gx.msgs' || key.startsWith('gx.msgs.') || key.startsWith('gx.chat.log.'))
          && Array.isArray(value)) {
          messages += value.length;
          if (key.startsWith('gx.chat.log.')) groupIds.add(key.slice('gx.chat.log.'.length));
          value.forEach(message => { if (message && isImageData(message.img)) images.add(message.img); });
        }
      }
      const legacyChat = local.get('gx.chat') || [];
      const currentChat = local.get('gx.chat.cur') || groups[0]?.id;
      const currentLog = local.get('gx.chat.log.' + currentChat);
      if (legacyChat.length && JSON.stringify(legacyChat) !== JSON.stringify(currentLog)) messages += legacyChat.length;
      legacyChat.forEach(message => { if (message && isImageData(message.img)) images.add(message.img); });
      const me = local.get('gx.me');
      if (me && isImageData(me.av)) images.add(me.av);
      const avatars = local.get('gx.avatars') || {};
      Object.values(avatars).forEach(value => { if (isImageData(value)) images.add(value); });
    }
    const counts = {
      books: data.bookChapters ? new Set(data.bookChapters.map(row => row.file)).size : null,
      chapters: data.bookChapters ? data.bookChapters.length : null,
      studySessions: local ? studySessions : null,
      messages: local ? messages : null,
      wrongAnswers: local ? cards.filter(card => card && card.w).length : null,
      flashcards: local ? cards.filter(card => card && !card.w).length : null,
      groupChats: local ? (groupIds.size || ((local.get('gx.chat') || []).length ? 1 : 0)) : null,
      videoCollections: data.videoCollections ? data.videoCollections.length : null,
      attachments: local ? images.size : null
    };
    if (schemaVersion === 2 || schemaVersion === 3) {
      const profile = local ? local.get('gxv2.profile') : null;
      const evidence = local ? local.get('gxv2.evidence') : null;
      const review = local ? local.get('gxv2.review') : null;
      counts.profile = local ? (profile ? 1 : 0) : null;
      counts.learningEvidence = local
        ? (evidence && Array.isArray(evidence.items) ? evidence.items.length : 0)
        : null;
      counts.reviewItems = local
        ? (review && Array.isArray(review.items) ? review.items.length : 0)
        : null;
    }
    if (schemaVersion === 3) {
      counts.bookImages = data.bookImages ? data.bookImages.length : null;
    }
    return counts;
  }

  function validateReferences(data, coverage, result, attachments, limits) {
    const chapterIds = new Set((data.bookChapters || []).map(row => row.id));
    const videoMap = new Map((data.videoCollections || []).map(row => [row.id, row]));
    const sessions = new Map();
    const local = data.localStorage ? localMap(data.localStorage) : new Map();
    const booksComplete = coverage.bookChapters?.status === 'complete';
    const videosComplete = coverage.videoCollections?.status === 'complete';
    const dangling = (path, message, complete) => {
      if (complete) result.errors.push(error('danglingReference', path, message));
      else {
        result.unresolved.push(path);
        result.warnings.push(warning('danglingReference', path, message));
      }
    };
    (data.bookImages || []).forEach((image, index) => {
      if (image.chapterId && !chapterIds.has(image.chapterId)) {
        dangling('data.bookImages[' + index + '].chapterId', '教材图片引用不存在的章节', booksComplete);
      }
    });
    rejectExternalAttachmentRefs(data, 'data', result);
    for (const [key, value] of local) {
      if (key.startsWith('gx.sess.') && Array.isArray(value)) {
        const course = key.slice('gx.sess.'.length);
        const ids = new Set();
        value.forEach((session, index) => {
          if (ids.has(session.id)) result.errors.push(error('duplicateSessionId', key + '[' + index + '].id', '学习节 ID 重复'));
          ids.add(session.id);
          if (Array.isArray(session.ch)) session.ch.forEach((id, i) => {
            if (!chapterIds.has(id)) dangling(key + '[' + index + '].ch[' + i + ']', '学习节引用不存在的章节', booksComplete);
          });
        });
        sessions.set(course, ids);
      }
    }
    for (const [key, value] of local) {
      if ((key === 'gx.prog' || key.startsWith('gx.prog.') || key === 'gx.ctx' || key.startsWith('gx.ctx.'))
        && value && typeof value === 'object') {
        const ids = Array.isArray(value) ? value : Object.keys(value);
        ids.forEach((id, index) => {
          if (!chapterIds.has(id)) dangling(key + '[' + index + ']', '进度或课堂勾选引用不存在的章节', booksComplete);
        });
      }
      if (key.startsWith('gx.msgs.') && Array.isArray(value)) {
        const course = key.slice('gx.msgs.'.length);
        value.forEach((message, index) => {
          if (message && message.s && sessions.has(course) && !sessions.get(course).has(message.s)) {
            dangling(key + '[' + index + '].s', '消息引用不存在的学习节', true);
          }
          if (message && Object.prototype.hasOwnProperty.call(message, 'img')) {
            parseImage(message.img, key + '[' + index + '].img', result, attachments, limits);
          }
        });
      }
      if (key === 'gx.chat' || key.startsWith('gx.chat.log.')) {
        if (Array.isArray(value)) value.forEach((message, index) => {
          if (message && Object.prototype.hasOwnProperty.call(message, 'img')) {
            parseImage(message.img, key + '[' + index + '].img', result, attachments, limits);
          }
        });
      }
      if (key === 'gx.cards' && Array.isArray(value)) {
        const cardIds = new Set();
        value.forEach((card, index) => {
        if (!card || typeof card.id !== 'string') return;
        if (cardIds.has(card.id)) result.errors.push(error('duplicateCardId', key + '[' + index + '].id', '闪卡 ID 重复'));
        cardIds.add(card.id);
        if (card.c && card.s && sessions.has(card.c) && !sessions.get(card.c).has(card.s)) {
          dangling(key + '[' + index + '].s', '闪卡引用不存在的学习节', true);
        }
        });
      }
      if (key === 'gx.vpos.set' && value && !videoMap.has(value)) {
        dangling(key, '网课位置引用不存在的合集', videosComplete);
      }
      if (key === 'gx.vpos.ctx' && typeof value === 'string' && value) {
        const split = value.split('#');
        const collection = videoMap.get(split[0]);
        const index = Number(split[1]);
        if (!collection || !Number.isInteger(index) || index < 0 || index >= collection.items.length) {
          dangling(key, '网课上下文引用不存在的课时', videosComplete);
        }
      }
      if (key === 'gx.me' && value) parseImage(value.av, key + '.av', result, attachments, limits);
      if (key === 'gx.avatars' && value) Object.entries(value).forEach(([name, image]) => {
        parseImage(image, key + '.' + name, result, attachments, limits);
      });
    }
    if (attachments.total > limits.maxAttachmentTotalBytes) {
      result.errors.push(error('attachmentTotalTooLarge', 'data', '附件总大小超过上限'));
    }
  }

  function baseResult() {
    return {
      ok: false,
      formatVersion: null,
      sourceFormat: null,
      internal: null,
      errors: [],
      warnings: [],
      integrity: { dataHash: 'notChecked', manifestHash: 'notChecked' },
      credentialExclusions: [],
      unresolved: []
    };
  }

  function checkTopKeys(value, allowed, result) {
    Object.keys(value).forEach(key => {
      if (!allowed.has(key)) result.errors.push(error('unknownField', '$.' + key, '未知字段'));
    });
  }

  function buildInternal(sourceFormat, version, data, coverage, result, counts, included, omitted, schemaVersion) {
    const attachments = { values: new Set(), total: 0 };
    validateReferences(data, coverage, result, attachments, result.limits);
    const recalculated = recomputeCounts(data, schemaVersion);
    if (counts) {
      for (const key of Object.keys(recalculated)) {
        if (counts[key] !== recalculated[key]) {
          result.errors.push(error('countsMismatch', 'integrity.counts.' + key, '数量与数据重新计算结果不一致'));
        }
      }
    }
    const full = sourceFormat === 'v2'
      && coverage.localStorage?.status === 'complete'
      && coverage.bookChapters?.status === 'complete'
      && coverage.videoCollections?.status === 'complete'
      && (schemaVersion !== 3 || coverage.bookImages?.status === 'complete')
      && result.unresolved.length === 0
      && result.errors.length === 0;
    result.internal = {
      sourceFormat,
      sourceFormatVersion: version,
      dataSchemaVersion: sourceFormat === 'v2' ? schemaVersion : null,
      coverage,
      included,
      omitted,
      data,
      counts: recalculated,
      credentialExclusions: result.credentialExclusions,
      warnings: result.warnings.slice(),
      errors: result.errors.slice(),
      fullReplacementEligible: full,
      recoveryScope: full ? 'all' : sourceFormat === 'v1' ? 'unsupported-v1' : 'none',
      recoverySupported: sourceFormat === 'v2'
    };
    result.counts = recalculated;
    result.fullReplacementEligible = full;
    return result;
  }

  async function parseV1(doc, result) {
    checkTopKeys(doc, new Set(['app', 'ver', 'at', 'data']), result);
    if (doc.app !== 'ai-study-buddy') result.errors.push(error('invalidApp', '$.app', '应用标识不匹配'));
    if (doc.ver !== 1) result.errors.push(error('unsupportedVersion', '$.ver', '只支持 V1 ver 1'));
    if (typeof doc.at !== 'string') result.errors.push(error('invalidTimestamp', '$.at', 'V1 时间字段无效'));
    if (!record(doc.data)) result.errors.push(error('invalidData', '$.data', 'V1 data 必须是对象'));
    const conversion = { credentialExclusions: [], errors: result.errors, warnings: result.warnings, unresolved: [] };
    const rows = [];
    if (record(doc.data)) {
      for (const [key, raw] of Object.entries(doc.data)) {
        if (key === 'gx.key' || key === 'gx.proxy' || key.startsWith('gx.sync.')) {
          conversion.credentialExclusions.push(key);
          continue;
        }
        if (typeof raw !== 'string') {
          result.errors.push(error('invalidV1Value', '$.data.' + key, 'V1 value 必须是 JSON 字符串'));
          continue;
        }
        if (!keyAllowed(key)) {
          if (key.startsWith('gx.')) {
            conversion.unresolved.push(redactKey(key));
            result.warnings.push(warning('unknownKey', '$.data.' + key, '未知 V1 键未进入候选'));
          } else {
            result.errors.push(error('invalidKey', '$.data.' + key, 'V1 键必须是 gx.*'));
          }
          continue;
        }
        let value;
        try { value = JSON.parse(raw); } catch (_) {
          result.errors.push(error('invalidV1Json', '$.data.' + key, 'V1 localStorage JSON 无法解析'));
          continue;
        }
        rows.push({ key, value });
      }
    }
    result.credentialExclusions = conversion.credentialExclusions;
    result.unresolved.push(...conversion.unresolved);
    const localStorage = normalizeRows(rows, 'v1', result, true);
    const coverage = {
      localStorage: { status: result.errors.length ? 'partial' : 'complete', unknownKeys: conversion.unresolved, damagedRecords: 0 },
      bookChapters: { status: 'notIncluded', reason: 'v1Format' },
      bookImages: { status: 'notIncluded', reason: 'v1Format' },
      videoCollections: { status: 'notIncluded', reason: 'v1Format' },
      excluded: { originalDocuments: 'notPersisted', videoFiles: 'notPersisted' }
    };
    result.warnings.push(warning('v1RecoveryUnsupported', 'formatVersion', 'V1 备份仅可识别，当前版本不支持恢复'));
    result.credentialExclusions = conversion.credentialExclusions;
    return buildInternal('v1', 1, { localStorage }, coverage, result, null,
      { localStorage: true, bookChapters: false, bookImages: false, videoCollections: false },
      { bookChapters: 'v1Format', bookImages: 'v1Format', videoCollections: 'v1Format',
        originalDocuments: 'notPersisted', videoFiles: 'notPersisted' }, null);
  }

  async function parseV2(doc, result) {
    checkTopKeys(doc, new Set(['app', 'formatVersion', 'dataSchemaVersion', 'backupId', 'createdAt', 'coverage', 'data', 'integrity']), result);
    if (doc.app !== 'ai-study-buddy') result.errors.push(error('invalidApp', '$.app', '应用标识不匹配'));
    if (doc.formatVersion !== 2) result.errors.push(error('unsupportedVersion', '$.formatVersion', '只支持 V2 formatVersion 2'));
    if (doc.dataSchemaVersion !== 1 && doc.dataSchemaVersion !== 2 && doc.dataSchemaVersion !== 3) {
      result.errors.push(error('unsupportedDataSchemaVersion', '$.dataSchemaVersion', '只支持 dataSchemaVersion 1、2 或 3'));
    }
    if (typeof doc.backupId !== 'string' || !doc.backupId) result.errors.push(error('invalidBackupId', '$.backupId', 'backupId 无效'));
    if (typeof doc.createdAt !== 'string' || Number.isNaN(Date.parse(doc.createdAt))) {
      result.errors.push(error('invalidTimestamp', '$.createdAt', 'createdAt 无效'));
    }
    if (!record(doc.coverage) || !record(doc.data) || !record(doc.integrity)) {
      result.errors.push(error('missingRequiredField', '$', 'coverage、data、integrity 必须是对象'));
      return result;
    }
    checkTopKeys(doc.coverage, new Set(['localStorage', 'bookChapters', 'bookImages', 'videoCollections', 'excluded']), result);
    checkTopKeys(doc.data, new Set(['localStorage', 'bookChapters', 'bookImages', 'videoCollections']), result);
    checkTopKeys(doc.integrity, new Set(['algorithm', 'canonicalization', 'dataHash', 'manifestHash', 'counts']), result);
    if (doc.integrity.algorithm !== 'SHA-256') result.errors.push(error('unsupportedAlgorithm', '$.integrity.algorithm', '只支持 SHA-256'));
    if (doc.integrity.canonicalization !== 'recursive-key-sorted-json-v1') {
      result.errors.push(error('unsupportedCanonicalization', '$.integrity.canonicalization', '规范化算法不受支持'));
    }
    if (typeof doc.integrity.dataHash !== 'string' || !/^[0-9a-f]{64}$/.test(doc.integrity.dataHash)) {
      result.errors.push(error('invalidHash', '$.integrity.dataHash', 'dataHash 格式无效'));
    }
    if (typeof doc.integrity.manifestHash !== 'string' || !/^[0-9a-f]{64}$/.test(doc.integrity.manifestHash)) {
      result.errors.push(error('invalidHash', '$.integrity.manifestHash', 'manifestHash 格式无效'));
    }
    const coverage = doc.coverage;
    const coverageSources = ['localStorage', 'bookChapters', 'videoCollections'];
    if (doc.dataSchemaVersion === 3 || coverage.bookImages !== undefined) coverageSources.push('bookImages');
    for (const source of coverageSources) {
      if (!record(coverage[source]) || !['complete', 'partial', 'missing', 'unreadable'].includes(coverage[source].status)) {
        result.errors.push(error('invalidCoverage', '$.coverage.' + source, 'coverage 状态无效'));
      }
      if (record(coverage[source])) {
        checkTopKeys(coverage[source], new Set(['status', 'reason', 'skippedKeys', 'unknownKeys', 'credentialKeys', 'damagedRecords']), result);
        if (coverage[source].unknownKeys !== undefined && (!Array.isArray(coverage[source].unknownKeys)
          || !coverage[source].unknownKeys.every(item => typeof item === 'string'))) {
          result.errors.push(error('invalidCoverage', '$.coverage.' + source + '.unknownKeys', 'unknownKeys 必须是字符串数组'));
        }
        if (coverage[source].damagedRecords !== undefined
          && (!Number.isInteger(coverage[source].damagedRecords) || coverage[source].damagedRecords < 0)) {
          result.errors.push(error('invalidCoverage', '$.coverage.' + source + '.damagedRecords', 'damagedRecords 无效'));
        }
      }
      const status = coverage[source]?.status;
      const hasData = Object.prototype.hasOwnProperty.call(doc.data, source);
      if (status && status !== 'complete') result.unresolved.push(source + ':' + status);
      if (coverage[source]?.unknownKeys?.length) {
        result.unresolved.push(source + ':unknownKeys');
        result.warnings.push(warning('unknownKey', '$.coverage.' + source + '.unknownKeys', '备份声明存在未进入恢复候选的键'));
      }
      if (coverage[source]?.damagedRecords > 0) result.unresolved.push(source + ':damagedRecords');
      if (status === 'complete' && !hasData) result.errors.push(error('coverageDataMismatch', '$.data.' + source, 'complete 数据必须存在'));
      if ((status === 'missing' || status === 'unreadable') && hasData) {
        result.errors.push(error('coverageDataMismatch', '$.data.' + source, '缺失或不可读数据不能同时提供数据'));
      }
    }
    if (!record(coverage.excluded)) result.errors.push(error('invalidCoverage', '$.coverage.excluded', 'excluded 缺失'));
    result.credentialExclusions = [];
    const data = {};
    if (Object.prototype.hasOwnProperty.call(doc.data, 'localStorage')) {
      data.localStorage = normalizeRows(doc.data.localStorage, 'v2', result, false);
    }
    if (Object.prototype.hasOwnProperty.call(doc.data, 'bookChapters')) {
      data.bookChapters = validateChapters(doc.data.bookChapters, result, result.limits);
    }
    if (Object.prototype.hasOwnProperty.call(doc.data, 'bookImages')) {
      data.bookImages = validateBookImages(doc.data.bookImages, result, result.limits);
    }
    if (Object.prototype.hasOwnProperty.call(doc.data, 'videoCollections')) {
      data.videoCollections = validateVideos(doc.data.videoCollections, result, result.limits);
    }
    const counts = doc.integrity.counts;
    if (!jsonObject(counts)) result.errors.push(error('invalidCounts', '$.integrity.counts', 'counts 必须是对象'));
    else {
      const countNames = ['books', 'chapters', 'studySessions', 'messages', 'wrongAnswers',
        'flashcards', 'groupChats', 'videoCollections', 'attachments'];
      if (doc.dataSchemaVersion === 2 || doc.dataSchemaVersion === 3) {
        countNames.push('profile', 'learningEvidence', 'reviewItems');
      }
      if (doc.dataSchemaVersion === 3) {
        countNames.push('bookImages');
      }
      for (const name of countNames) {
        const value = counts[name];
        if (!(value === null || (Number.isInteger(value) && value >= 0))) {
          result.errors.push(error('invalidCounts', '$.integrity.counts.' + name, '数量必须是非负整数或 null'));
        }
      }
    }
    const manifest = {
      app: doc.app,
      formatVersion: doc.formatVersion,
      dataSchemaVersion: doc.dataSchemaVersion,
      backupId: doc.backupId,
      createdAt: doc.createdAt,
      coverage: cloneJson(doc.coverage),
      counts: cloneJson(jsonObject(counts) ? counts : Object.create(null)),
      dataHash: doc.integrity.dataHash,
      canonicalization: doc.integrity.canonicalization
    };
    try {
      const dataHash = await hashCanonical(data);
      result.integrity.dataHash = dataHash === doc.integrity.dataHash ? 'verified' : 'failed';
      if (result.integrity.dataHash === 'failed') result.errors.push(error('dataHashMismatch', '$.integrity.dataHash', 'dataHash 校验失败'));
      const manifestHash = await hashCanonical(manifest);
      result.integrity.manifestHash = manifestHash === doc.integrity.manifestHash ? 'verified' : 'failed';
      if (result.integrity.manifestHash === 'failed') result.errors.push(error('manifestHashMismatch', '$.integrity.manifestHash', 'manifestHash 校验失败'));
    } catch (e) {
      result.errors.push(error('cryptoUnavailable', '$.integrity', e.message));
    }
    const included = {
      localStorage: Object.prototype.hasOwnProperty.call(data, 'localStorage'),
      bookChapters: Object.prototype.hasOwnProperty.call(data, 'bookChapters'),
      bookImages: Object.prototype.hasOwnProperty.call(data, 'bookImages'),
      videoCollections: Object.prototype.hasOwnProperty.call(data, 'videoCollections')
    };
    const omitted = {
      originalDocuments: 'notPersisted',
      videoFiles: 'notPersisted'
    };
    return buildInternal('v2', 2, data, coverage, result, counts, included, omitted, doc.dataSchemaVersion);
  }

  async function validateBackup(input, options = {}) {
    const result = baseResult();
    result.limits = { ...DEFAULT_LIMITS, ...(options.limits || {}) };
    let doc;
    try {
      if (typeof input === 'string') {
        if (new TextEncoder().encode(input).length > result.limits.maxJsonBytes) {
          result.errors.push(error('sizeLimit', '$', '备份 JSON 超过大小上限'));
          return result;
        }
        doc = JSON.parse(input);
      } else {
        doc = cloneJson(input);
      }
    try {
      if (new TextEncoder().encode(canonicalJson(doc)).length > result.limits.maxJsonBytes) {
        result.errors.push(error('sizeLimit', '$', '备份 JSON 超过大小上限'));
        return result;
      }
    } catch (e) {
      result.errors.push(error('unsupportedType', '$', e.message));
      return result;
    }
    } catch (e) {
      result.errors.push(error('invalidJson', '$', e.message));
      return result;
    }
    if (!record(doc)) {
      result.errors.push(error('invalidRoot', '$', '备份根对象无效'));
      return result;
    }
    if (doc.formatVersion === 2) {
      result.formatVersion = 2;
      result.sourceFormat = 'v2';
      await parseV2(doc, result);
    } else if (doc.ver === 1 && doc.formatVersion === undefined) {
      result.formatVersion = 1;
      result.sourceFormat = 'v1';
      await parseV1(doc, result);
    } else {
      result.errors.push(error('unsupportedVersion', '$', '未知或不支持的备份格式版本'));
    }
    delete result.limits;
    result.ok = result.errors.length === 0;
    return result;
  }

  return {
    validateBackup,
    parseBackup: validateBackup,
    canonicalJson,
    hashCanonical,
    recomputeCounts,
    keyAllowed,
    exactKeys: Array.from(EXACT_KEYS),
    prefixes: PREFIXES.slice()
  };
});
