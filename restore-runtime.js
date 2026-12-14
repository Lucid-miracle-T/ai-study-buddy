/* AI Study Buddy. V2 full restore runtime helpers.
   Pure restore logic: summary, plan, localStorage application, restore lease
   and post-restore verification. No DOM or IndexedDB access lives here; the
   caller passes the storage object and raw write wrappers when needed. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RestoreRuntime = factory();
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';

  const LEASE_KEY = 'gx.sync.restore';
  const LOG_DB = 'gxrestore';
  const LOG_STORE = 'log';
  const HASH_PATTERN = /^[0-9a-f]{64}$/;
  const SOURCE_NAMES = ['localStorage', 'bookChapters', 'bookImages', 'videoCollections'];
  const STORE_SOURCES = ['bookChapters', 'bookImages', 'videoCollections'];
  const SOURCE_LABELS = {
    localStorage: '本地存储数据',
    bookChapters: '教材章节',
    bookImages: '教材图片',
    videoCollections: '网课合集'
  };
  const SORT_FIELDS = {
    localStorage: 'key',
    bookChapters: 'id',
    bookImages: 'id',
    videoCollections: 'id'
  };
  const COUNT_LABELS = {
    books: '教材', chapters: '章节', studySessions: '学习节', messages: '消息',
    wrongAnswers: '错题', flashcards: '闪卡', groupChats: '群聊', videoCollections: '网课合集',
    attachments: '附件', bookImages: '教材图片', profile: '学习档案',
    learningEvidence: '学习证据', reviewItems: '复习项'
  };
  const PROTECTED_KEYS = new Set(['gx.key', 'gx.proxy']);

  function isPlainObject(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  }

  function setOwn(target, key, value) {
    if (key === '__proto__') {
      Object.defineProperty(target, key, {
        value: value, enumerable: true, writable: true, configurable: true
      });
    } else {
      target[key] = value;
    }
  }

  function cloneValue(value) {
    if (value === null) return null;
    const type = typeof value;
    if (type === 'string' || type === 'boolean' || type === 'number') return value;
    if (Array.isArray(value)) return value.map(item => cloneValue(item));
    if (type === 'object') {
      const proto = Object.getPrototypeOf(value);
      if (proto !== Object.prototype && proto !== null) return value;
      const copy = {};
      Object.keys(value).forEach(key => setOwn(copy, key, cloneValue(value[key])));
      return copy;
    }
    return value;
  }

  function issueFrom(item, fallbackCode) {
    if (!item || typeof item !== 'object') {
      return { code: fallbackCode, message: String(item === undefined ? '' : item) };
    }
    const issue = {
      code: typeof item.code === 'string' && item.code ? item.code : fallbackCode,
      message: typeof item.message === 'string' ? item.message : String(item.message || '')
    };
    if (typeof item.path === 'string' && item.path) issue.path = item.path;
    return issue;
  }

  function restoreError(code, message, cause) {
    const error = new Error(message);
    error.code = code;
    if (cause !== undefined) error.cause = cause;
    return error;
  }

  function isProtectedKey(key) {
    return typeof key !== 'string' || PROTECTED_KEYS.has(key) || key.indexOf('gx.sync.') === 0;
  }

  function readRawBackup(rawDoc) {
    const doc = rawDoc && typeof rawDoc === 'object' && !Array.isArray(rawDoc) ? rawDoc : {};
    const integrity = doc.integrity && typeof doc.integrity === 'object' && !Array.isArray(doc.integrity)
      ? doc.integrity : {};
    return {
      backupId: typeof doc.backupId === 'string' ? doc.backupId : '',
      createdAt: typeof doc.createdAt === 'string' ? doc.createdAt : '',
      dataSchemaVersion: Number.isInteger(doc.dataSchemaVersion) ? doc.dataSchemaVersion : null,
      formatVersion: Number.isInteger(doc.formatVersion) ? doc.formatVersion : null,
      dataHash: typeof integrity.dataHash === 'string' ? integrity.dataHash : '',
      manifestHash: typeof integrity.manifestHash === 'string' ? integrity.manifestHash : '',
      counts: isPlainObject(integrity.counts) ? cloneValue(integrity.counts) : null
    };
  }

  function summarize(validation, rawDoc) {
    const errors = [];
    const warnings = [];
    const v = validation && typeof validation === 'object' ? validation : null;
    const raw = readRawBackup(rawDoc);
    if (!v) {
      errors.push({ code: 'invalidValidation', message: '缺少备份校验结果，无法生成恢复摘要。' });
    } else {
      if (Array.isArray(v.errors)) v.errors.forEach(item => errors.push(issueFrom(item, 'validationError')));
      if (Array.isArray(v.warnings)) v.warnings.forEach(item => warnings.push(issueFrom(item, 'validationWarning')));
    }
    const internal = v && v.internal && typeof v.internal === 'object' ? v.internal : null;
    const backup = {
      backupId: raw.backupId,
      createdAt: raw.createdAt,
      dataSchemaVersion: raw.dataSchemaVersion !== null
        ? raw.dataSchemaVersion
        : (internal && Number.isInteger(internal.dataSchemaVersion) ? internal.dataSchemaVersion : null),
      formatVersion: raw.formatVersion !== null
        ? raw.formatVersion
        : (v && Number.isInteger(v.formatVersion) ? v.formatVersion : null),
      counts: internal && isPlainObject(internal.counts)
        ? cloneValue(internal.counts)
        : (raw.counts ? cloneValue(raw.counts) : null),
      dataHash: raw.dataHash,
      manifestHash: raw.manifestHash
    };
    let canRestore = !!(v && v.ok === true);
    function fail(code, message) {
      canRestore = false;
      errors.push({ code: code, message: message });
    }
    if (!v) {
      canRestore = false;
    } else {
      if (v.ok !== true) {
        canRestore = false;
        if (!errors.length) fail('validationFailed', '备份未通过校验，不能恢复。');
      }
      if (v.sourceFormat === 'v1') {
        fail('unsupportedV1', 'V1 备份仅支持识别校验，不支持整包恢复。');
      } else if (v.sourceFormat !== 'v2') {
        fail('unsupportedFormat', '只支持 V2 备份的整包恢复。');
      }
      if (v.ok === true && v.sourceFormat === 'v2') {
        if (!internal) {
          fail('invalidInternal', '校验结果缺少内部数据，不能恢复。');
        } else {
          if (internal.recoverySupported !== true) {
            fail('recoveryUnsupported', '当前备份格式不支持恢复。');
          }
          if (internal.recoveryScope !== 'all' || internal.fullReplacementEligible !== true) {
            fail('incompleteBackup', '备份不完整或包含未解决的数据，不能整包恢复。');
          }
        }
        if (!HASH_PATTERN.test(raw.dataHash) || !HASH_PATTERN.test(raw.manifestHash)) {
          fail('invalidHash', '备份缺少有效的 dataHash 或 manifestHash，不能恢复。');
        }
      }
    }
    return { ok: canRestore && errors.length === 0, canRestore: canRestore, errors: errors, warnings: warnings, backup: backup };
  }

  function emptyPlan(summary) {
    return {
      ok: false,
      errors: summary.errors,
      warnings: summary.warnings,
      backup: summary.backup,
      local: { replace: false, rows: [], removeKeys: [] },
      stores: {
        bookChapters: { replace: false, rows: [] },
        bookImages: { replace: false, rows: [] },
        videoCollections: { replace: false, rows: [] }
      },
      expected: {
        dataHash: summary.backup.dataHash,
        manifestHash: summary.backup.manifestHash,
        counts: summary.backup.counts ? cloneValue(summary.backup.counts) : null
      },
      notes: []
    };
  }

  function buildPlan(validation, rawDoc, currentKeys, keyAllowed) {
    const summary = summarize(validation, rawDoc);
    const plan = emptyPlan(summary);
    if (!summary.canRestore) return plan;
    const allow = typeof keyAllowed === 'function' ? keyAllowed : null;
    if (!allow) {
      plan.warnings.push({
        code: 'missingKeyAllowed',
        message: '未提供键名白名单函数，无法计算需要清理的旧键。'
      });
    }
    const internal = validation.internal;
    const included = internal.included || {};
    const data = internal.data || {};
    plan.ok = true;
    if (included.localStorage === true) {
      plan.local.replace = true;
      plan.local.rows = Array.isArray(data.localStorage) ? cloneValue(data.localStorage) : [];
      if (allow) {
        const backupKeys = new Set(plan.local.rows.map(row => row && row.key));
        const keys = Array.isArray(currentKeys) ? currentKeys : [];
        const seen = new Set();
        keys.forEach(key => {
          if (typeof key === 'string' && !seen.has(key) && allow(key) && !backupKeys.has(key)) {
            seen.add(key);
            plan.local.removeKeys.push(key);
          }
        });
      }
    } else {
      plan.notes.push('备份未包含本地存储数据，现有数据保留。');
    }
    STORE_SOURCES.forEach(source => {
      if (included[source] === true) {
        plan.stores[source] = {
          replace: true,
          rows: Array.isArray(data[source]) ? cloneValue(data[source]) : []
        };
      } else {
        plan.stores[source] = { replace: false, rows: [] };
        plan.notes.push('备份未包含' + SOURCE_LABELS[source] + '，现有数据保留。');
      }
    });
    plan.expected = {
      dataHash: summary.backup.dataHash,
      manifestHash: summary.backup.manifestHash,
      counts: internal && isPlainObject(internal.counts)
        ? cloneValue(internal.counts)
        : plan.expected.counts
    };
    return plan;
  }

  function exportedKeys(storage, keyAllowed) {
    const allow = typeof keyAllowed === 'function' ? keyAllowed : null;
    if (!allow) return [];
    try {
      if (!storage || typeof storage.length !== 'number' || typeof storage.key !== 'function') return [];
      const keys = [];
      const seen = new Set();
      const total = storage.length;
      for (let index = 0; index < total; index++) {
        const key = storage.key(index);
        if (typeof key !== 'string' || seen.has(key)) continue;
        seen.add(key);
        if (allow(key)) keys.push(key);
      }
      return keys;
    } catch (_) {
      return [];
    }
  }

  function leaseFromRaw(raw) {
    if (raw === null || raw === undefined) return null;
    if (typeof raw !== 'string') return { corrupt: true };
    let parsed;
    try { parsed = JSON.parse(raw); } catch (_) { return { corrupt: true }; }
    if (!isPlainObject(parsed) || parsed.version !== 1
      || typeof parsed.backupId !== 'string' || typeof parsed.dataHash !== 'string'
      || typeof parsed.phase !== 'string' || !parsed.phase
      || typeof parsed.startedAt !== 'string' || !parsed.startedAt
      || typeof parsed.updatedAt !== 'string' || !parsed.updatedAt) {
      return { corrupt: true };
    }
    return {
      version: 1,
      backupId: parsed.backupId,
      dataHash: parsed.dataHash,
      phase: parsed.phase,
      startedAt: parsed.startedAt,
      updatedAt: parsed.updatedAt
    };
  }

  function readLease(storage) {
    try {
      if (!storage || typeof storage.getItem !== 'function') return { corrupt: true };
      return leaseFromRaw(storage.getItem(LEASE_KEY));
    } catch (_) {
      return { corrupt: true };
    }
  }

  function writeLease(storage, info) {
    if (!storage || typeof storage.setItem !== 'function') {
      throw restoreError('lease_write_failed', '无法写入恢复租约：本地存储不可用。');
    }
    const source = info && typeof info === 'object' ? info : {};
    const now = new Date().toISOString();
    const record = {
      version: 1,
      backupId: typeof source.backupId === 'string' ? source.backupId : '',
      dataHash: typeof source.dataHash === 'string' ? source.dataHash : '',
      phase: typeof source.phase === 'string' && source.phase ? source.phase : 'unknown',
      startedAt: typeof source.startedAt === 'string' && source.startedAt ? source.startedAt : now,
      updatedAt: typeof source.updatedAt === 'string' && source.updatedAt ? source.updatedAt : now
    };
    try {
      storage.setItem(LEASE_KEY, JSON.stringify(record));
    } catch (cause) {
      throw restoreError('lease_write_failed',
        '无法写入恢复租约：' + (cause && cause.message ? cause.message : '存储写入失败'), cause);
    }
    return record;
  }

  function clearLease(storage) {
    if (!storage || typeof storage.removeItem !== 'function') {
      throw restoreError('lease_clear_failed', '无法清除恢复租约：本地存储不可用。');
    }
    try {
      storage.removeItem(LEASE_KEY);
    } catch (cause) {
      throw restoreError('lease_clear_failed',
        '无法清除恢复租约：' + (cause && cause.message ? cause.message : '存储写入失败'), cause);
    }
  }

  function leaseActive(storage) {
    return readLease(storage) !== null;
  }

  function applyLocalStorage(storage, plan, options) {
    if (!plan || !plan.local || plan.local.replace !== true) {
      return { skipped: true, written: 0, removed: 0 };
    }
    const opts = options && typeof options === 'object' ? options : {};
    const allow = typeof opts.keyAllowed === 'function' ? opts.keyAllowed : null;
    const rawSet = typeof opts.rawSet === 'function'
      ? opts.rawSet
      : function (key, value) {
          if (!storage || typeof storage.setItem !== 'function') throw new Error('本地存储不可用');
          storage.setItem(key, value);
        };
    const rawRemove = typeof opts.rawRemove === 'function'
      ? opts.rawRemove
      : function (key) {
          if (!storage || typeof storage.removeItem !== 'function') throw new Error('本地存储不可用');
          storage.removeItem(key);
        };
    const rows = Array.isArray(plan.local.rows) ? plan.local.rows : [];
    const removeKeys = Array.isArray(plan.local.removeKeys)
      ? plan.local.removeKeys.filter(key => typeof key === 'string' && key) : [];
    const entries = [];
    for (const row of rows) {
      if (!row || typeof row.key !== 'string' || !row.key
        || !Object.prototype.hasOwnProperty.call(row, 'value')) {
        throw restoreError('local_write_failed', '恢复计划包含无效的本地存储行，未修改任何数据。');
      }
      if (isProtectedKey(row.key) || (allow && !allow(row.key))) {
        throw restoreError('local_write_failed', '恢复计划包含不允许写入的键，未修改任何数据。');
      }
      let raw;
      try { raw = JSON.stringify(row.value); } catch (cause) {
        throw restoreError('local_write_failed',
          '恢复计划包含无法序列化的数据，未修改任何数据：'
          + (cause && cause.message ? cause.message : '未知错误'), cause);
      }
      if (typeof raw !== 'string') {
        throw restoreError('local_write_failed', '恢复计划包含无法序列化的数据，未修改任何数据。');
      }
      entries.push({ key: row.key, raw: raw });
    }
    const rowKeys = new Set(entries.map(entry => entry.key));
    const snapshot = new Map();
    const initialKeys = [];
    const written = [];
    const removed = [];
    let removeTouched = false;
    let writeTouched = false;
    try {
      if (!storage || typeof storage.length !== 'number'
        || typeof storage.key !== 'function' || typeof storage.getItem !== 'function') {
        throw new Error('本地存储不可用');
      }
      const wanted = allow ? null : new Set(removeKeys.concat(Array.from(rowKeys)));
      const total = storage.length;
      const seen = new Set();
      for (let index = 0; index < total; index++) {
        const key = storage.key(index);
        if (typeof key !== 'string' || seen.has(key)) continue;
        seen.add(key);
        const managed = allow ? allow(key) : wanted.has(key);
        if (managed && !isProtectedKey(key)) initialKeys.push(key);
      }
      for (const key of initialKeys) {
        const raw = storage.getItem(key);
        if (raw === null || raw === undefined) continue;
        if (typeof raw !== 'string') throw new Error('无法读取键的原始值');
        snapshot.set(key, raw);
      }
      for (const key of initialKeys) {
        removeTouched = true;
        rawRemove(key);
        removed.push(key);
      }
      for (const entry of entries) {
        writeTouched = true;
        rawSet(entry.key, entry.raw);
        written.push(entry.key);
      }
      return { written: written.length, removed: removed.length };
    } catch (cause) {
      const rollbackErrors = [];
      if (writeTouched) {
        const cleaned = new Set();
        for (const entry of entries) {
          if (cleaned.has(entry.key)) continue;
          cleaned.add(entry.key);
          try { rawRemove(entry.key); } catch (error) {
            rollbackErrors.push({
              key: entry.key, action: 'remove',
              message: error && error.message ? error.message : String(error)
            });
          }
        }
      }
      if (removeTouched || writeTouched) {
        for (const [key, raw] of snapshot) {
          try { rawSet(key, raw); } catch (error) {
            rollbackErrors.push({
              key: key, action: 'restore',
              message: error && error.message ? error.message : String(error)
            });
          }
        }
      }
      const mutated = removeTouched || writeTouched;
      const detail = cause && cause.message ? '：' + cause.message : '';
      const wrapped = restoreError('local_write_failed', mutated
        ? '写入本地数据失败，已回滚到写入前状态' + detail
        : '写入本地数据失败，未修改任何数据' + detail, cause);
      wrapped.rollbackFailed = rollbackErrors.length > 0;
      if (rollbackErrors.length) wrapped.rollbackErrors = rollbackErrors;
      throw wrapped;
    }
  }

  function compareText(a, b) {
    return a < b ? -1 : a > b ? 1 : 0;
  }

  function sortRows(rows, field) {
    const copy = rows.map(row => cloneValue(row));
    copy.sort((left, right) => {
      const a = left && typeof left[field] === 'string' ? left[field] : '';
      const b = right && typeof right[field] === 'string' ? right[field] : '';
      return compareText(a, b);
    });
    return copy;
  }

  function normalizeData(data, included) {
    const result = {};
    if (!data || typeof data !== 'object' || Array.isArray(data)) return result;
    const filter = included && typeof included === 'object' && !Array.isArray(included) ? included : null;
    SOURCE_NAMES.forEach(source => {
      if (filter && filter[source] !== true) return;
      if (!Object.prototype.hasOwnProperty.call(data, source) || data[source] === undefined) return;
      const value = data[source];
      result[source] = Array.isArray(value) ? sortRows(value, SORT_FIELDS[source]) : cloneValue(value);
    });
    return result;
  }

  function countsEqual(a, b) {
    if (!isPlainObject(a) || !isPlainObject(b)) return false;
    const keys = new Set(Object.keys(a).concat(Object.keys(b)));
    for (const key of keys) {
      const hasA = Object.prototype.hasOwnProperty.call(a, key);
      const hasB = Object.prototype.hasOwnProperty.call(b, key);
      if (hasA !== hasB || a[key] !== b[key]) return false;
    }
    return true;
  }

  function formatCountValue(value) {
    if (value === undefined) return '缺失';
    if (value === null) return '未读取';
    return String(value);
  }

  function describeCountMismatch(mismatches) {
    if (!mismatches.length) return '未知差异';
    const parts = mismatches.slice(0, 8).map(item => {
      const label = COUNT_LABELS[item.key] || item.key;
      return label + '（期望 ' + formatCountValue(item.expected) + '，实际 ' + formatCountValue(item.actual) + '）';
    });
    const suffix = mismatches.length > 8 ? ' 等 ' + mismatches.length + ' 项' : '';
    return parts.join('、') + suffix;
  }

  async function verifyRestored(validation, snapshot, options) {
    const opts = options && typeof options === 'object' ? options : {};
    const errors = [];
    const warnings = [];
    const result = {
      ok: false,
      countsOk: false,
      exactHash: null,
      expectedNormalizedHash: null,
      actualNormalizedHash: null,
      exactHashMatch: false,
      errors: errors,
      warnings: warnings
    };
    function fail(code, message) {
      errors.push({ code: code, message: message });
    }
    if (!validation || validation.ok !== true || !validation.internal
      || !isPlainObject(validation.internal.data) || !isPlainObject(validation.internal.included)
      || !isPlainObject(validation.internal.counts)) {
      fail('invalidValidation', '缺少有效的备份校验结果，无法验证恢复结果。');
      return result;
    }
    if (!snapshot || typeof snapshot !== 'object' || !isPlainObject(snapshot.data)) {
      fail('invalidSnapshot', '缺少恢复后的数据快照，无法验证恢复结果。');
      return result;
    }
    if (typeof opts.hashCanonical !== 'function') {
      fail('hashUnavailable', '缺少哈希函数，无法验证恢复结果。');
      return result;
    }
    const included = {};
    SOURCE_NAMES.forEach(source => { included[source] = validation.internal.included[source] === true; });
    const expectedData = normalizeData(validation.internal.data, included);
    const projected = {};
    SOURCE_NAMES.forEach(source => {
      if (!included[source]) {
        if (Object.prototype.hasOwnProperty.call(snapshot.data, source)) {
          warnings.push({
            code: 'sourceIgnored',
            message: '备份未包含' + SOURCE_LABELS[source] + '，恢复后快照中的这类数据不参与比较。'
          });
        }
        return;
      }
      if (Object.prototype.hasOwnProperty.call(snapshot.data, source) && snapshot.data[source] !== undefined) {
        projected[source] = snapshot.data[source];
      }
    });
    const actualData = normalizeData(projected, included);
    let expectedNormalizedHash;
    let actualNormalizedHash;
    try {
      expectedNormalizedHash = await opts.hashCanonical(expectedData);
      actualNormalizedHash = await opts.hashCanonical(actualData);
    } catch (cause) {
      fail('hashFailed', '计算恢复数据哈希失败：' + (cause && cause.message ? cause.message : '未知错误'));
      return result;
    }
    result.expectedNormalizedHash = expectedNormalizedHash;
    result.actualNormalizedHash = actualNormalizedHash;
    const hashOk = typeof expectedNormalizedHash === 'string' && expectedNormalizedHash === actualNormalizedHash;
    if (!hashOk) fail('dataHashMismatch', '恢复后的数据与备份内容不一致。');
    let countsOk = false;
    const expectedCounts = validation.internal.counts;
    if (typeof opts.recomputeCounts === 'function') {
      let actualCounts;
      try {
        actualCounts = opts.recomputeCounts(actualData,
          validation.internal.dataSchemaVersion !== undefined ? validation.internal.dataSchemaVersion : null);
      } catch (cause) {
        fail('countsFailed', '重新计算恢复数据数量失败：' + (cause && cause.message ? cause.message : '未知错误'));
      }
      if (actualCounts !== undefined) {
        const mismatches = [];
        if (isPlainObject(actualCounts)) {
          const keys = new Set(Object.keys(actualCounts).concat(Object.keys(expectedCounts)));
          keys.forEach(key => {
            const hasActual = Object.prototype.hasOwnProperty.call(actualCounts, key);
            const hasExpected = Object.prototype.hasOwnProperty.call(expectedCounts, key);
            if (!hasActual || !hasExpected || actualCounts[key] !== expectedCounts[key]) {
              mismatches.push({
                key: key,
                expected: hasExpected ? expectedCounts[key] : undefined,
                actual: hasActual ? actualCounts[key] : undefined
              });
            }
          });
        } else {
          mismatches.push({ key: 'counts', expected: expectedCounts, actual: actualCounts });
        }
        countsOk = isPlainObject(actualCounts) && mismatches.length === 0;
        if (!countsOk) {
          fail('countsMismatch', '恢复后的数量与备份记录不一致：' + describeCountMismatch(mismatches));
        }
      }
    } else if (!isPlainObject(snapshot.counts) || !isPlainObject(expectedCounts)) {
      fail('countsUnavailable', '缺少数量统计，无法校验恢复结果。');
    } else {
      const shared = Object.keys(expectedCounts)
        .filter(key => Object.prototype.hasOwnProperty.call(snapshot.counts, key));
      if (!shared.length) {
        fail('countsUnavailable', '快照与备份没有可比较的数量统计项。');
      } else {
        const mismatches = [];
        shared.forEach(key => {
          if (snapshot.counts[key] !== expectedCounts[key]) {
            mismatches.push({ key: key, expected: expectedCounts[key], actual: snapshot.counts[key] });
          }
        });
        countsOk = mismatches.length === 0;
        if (!countsOk) {
          fail('countsMismatch', '恢复后的数量与备份记录不一致：' + describeCountMismatch(mismatches));
        }
      }
    }
    result.countsOk = countsOk;
    const allIncluded = SOURCE_NAMES.every(source => included[source] === true);
    if (allIncluded) {
      try {
        const exactHash = await opts.hashCanonical(normalizeData(snapshot.data));
        result.exactHash = exactHash;
        result.exactHashMatch = typeof expectedNormalizedHash === 'string' && exactHash === expectedNormalizedHash;
      } catch (cause) {
        fail('hashFailed', '计算完整恢复数据哈希失败：' + (cause && cause.message ? cause.message : '未知错误'));
      }
    }
    result.ok = countsOk && hashOk && errors.length === 0;
    return result;
  }

  return Object.freeze({
    LEASE_KEY: LEASE_KEY,
    LOG_DB: LOG_DB,
    LOG_STORE: LOG_STORE,
    summarize: summarize,
    buildPlan: buildPlan,
    exportedKeys: exportedKeys,
    readLease: readLease,
    writeLease: writeLease,
    clearLease: clearLease,
    leaseActive: leaseActive,
    applyLocalStorage: applyLocalStorage,
    normalizeData: normalizeData,
    countsEqual: countsEqual,
    verifyRestored: verifyRestored
  });
});
