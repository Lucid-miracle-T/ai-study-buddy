/* AI Study Buddy. See LICENSE for terms. */
(function () {
  'use strict';

  const exactKeys = new Set([
    'gx.course', 'gx.bkn', 'gx.msgs', 'gx.prog', 'gx.ctx', 'gx.cards',
    'gx.chat', 'gx.chat.sessions', 'gx.chat.cur', 'gx.chat.members', 'gx.chat.migrated',
    'gx.vpos.set', 'gx.vpos.lec', 'gx.vpos.ctx', 'gx.myps', 'gx.pm', 'gx.who', 'gx.me',
    'gx.avatars', 'gx.pref', 'gx.meth.v2', 'gx.meth', 'gx.mode', 'gx.pace',
    'gx.meth.archive',
    'gx.qden', 'gx.act', 'gx.sendkey', 'gx.fsz', 'gx.syma', 'gx.symt', 'gx.tts',
    'gx.ttsrate', 'gx.theme', 'gx.stats', 'gx.view', 'gx.guide.seen', 'gx.hasbook',
    'gx.wfilter', 'gx.cfg',
    'gxv2.profile', 'gxv2.evidence', 'gxv2.review'
  ]);
  const prefixes = ['gx.bkn.', 'gx.msgs.', 'gx.prog.', 'gx.ctx.', 'gx.csel.',
    'gx.sess.', 'gx.cur.', 'gx.chat.log.'];
  const legacySecrets = new Set(['gx.key', 'gx.proxy']);
  const sensitiveFields = new Set([
    'key', 'apikey', 'xapikey', 'invite', 'invitecode', 'invitationcode', 'proxyinvite',
    'proxyinvitecode', 'proxy', 'proxyurl', 'proxybaseurl', 'proxykey', 'proxycredential',
    'proxycredentials', 'proxytoken', 'proxyauth', 'proxyauthorization', 'password',
    'passwd', 'authorization', 'token', 'accesstoken', 'refreshtoken', 'authtoken',
    'idtoken', 'sessiontoken', 'bearertoken', 'credential', 'credentials', 'secret',
    'secretkey', 'clientsecret', 'connectionkey', 'connectionstring', 'connectiontoken',
    'privatekey', 'accesskey', 'accesskeyid', 'accesskeysecret', 'accountkey', 'cookie', 'setcookie'
  ]);
  const isSensitive = name => sensitiveFields.has(name.toLowerCase().replace(/[^a-z0-9]/g, ''));
  const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const hasId = value => isRecord(value) && typeof value.id === 'string' && !!value.id;
  const isImage = value => typeof value === 'string'
    && /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[a-z0-9+/]+={0,2}$/i.test(value);
  const MAX_BOOK_IMAGE_BYTES = 2 * 1024 * 1024;
  const MAX_BOOK_IMAGE_TOTAL_BYTES = 20 * 1024 * 1024;
  function bookImageInfo(value) {
    if (typeof value !== 'string') return null;
    const match = /^data:(image\/(?:png|jpeg|jpg|webp|gif|svg\+xml));base64,([A-Za-z0-9+/]*={0,2})$/i.exec(value);
    if (!match || match[2].length % 4 === 1) return null;
    const padding = (match[2].match(/=+$/) || [''])[0].length;
    return {
      mime: match[1].toLowerCase().replace('image/jpg', 'image/jpeg'),
      bytes: Math.max(0, Math.floor(match[2].length * 3 / 4) - padding)
    };
  }
  function validBookImage(row) {
    if (!hasId(row) || typeof row.file !== 'string' || !row.file) return false;
    if (typeof row.source !== 'string' || !row.source) return false;
    if (typeof row.chapterId !== 'string' || typeof row.caption !== 'string') return false;
    if (typeof row.mime !== 'string' || typeof row.data !== 'string') return false;
    const info = bookImageInfo(row.data);
    if (!info) return false;
    const mime = row.mime.toLowerCase().replace('image/jpg', 'image/jpeg');
    if (info.mime !== mime || info.bytes > MAX_BOOK_IMAGE_BYTES) return false;
    if (row.width !== null && row.width !== undefined && (!Number.isInteger(row.width) || row.width <= 0)) return false;
    if (row.height !== null && row.height !== undefined && (!Number.isInteger(row.height) || row.height <= 0)) return false;
    if (typeof row.createdAt !== 'string' || Number.isNaN(Date.parse(row.createdAt))) return false;
    if (row.chapterId && row.chapterId.indexOf(row.file + '#') !== 0) return false;
    return true;
  }
  const looksLikeCredential = /(?:\b(?:sk-(?:proj-)?[\w-]{12,}|gh[pousr]_[\w-]{15,}|AKIA[A-Z0-9]{16})\b|\bBearer\s+[\w.+/=-]{8,}|https?:\/\/[^\s/@]+:[^\s/@]+@|[?&](?:api[_-]?key|access[_-]?token|token|invite(?:[_-]?code)?|sig(?:nature)?|x-amz-signature)=[^&\s#]+|\b(?:api[_ -]?key|invite[_ -]?code|client[_ -]?secret)\s*[:=]\s*[\w.-]{6,}|-----BEGIN [A-Z ]*PRIVATE KEY-----)/i;

  function rememberSecret(value, secrets) {
    const pending = [value];
    const seen = new Set();
    while (pending.length) {
      const entry = pending.pop();
      if (typeof entry === 'string' && entry.trim()) {
        secrets.add(entry.trim());
      } else if (entry && typeof entry === 'object' && !seen.has(entry)) {
        seen.add(entry);
        for (const nested of Object.values(entry)) pending.push(nested);
      }
    }
  }

  // Configuration can have nested fields even when only prov/model can be exported.
  function rememberNamedSecrets(value, secrets) {
    const pending = [value];
    while (pending.length) {
      const entry = pending.pop();
      if (!entry || typeof entry !== 'object') continue;
      for (const [name, nested] of Object.entries(entry)) {
        if (isSensitive(name)) rememberSecret(nested, secrets);
        else pending.push(nested);
      }
    }
  }

  // Copy into JSON-compatible records. Removing credential fields never mutates the source.
  function copyValue(value, report, ancestors = new Set()) {
    if (value === null || ['string', 'boolean'].includes(typeof value)) return value;
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value !== 'object' || ancestors.has(value) || ancestors.size >= 128) {
      throw new Error('Unsupported JSON value');
    }
    const prototype = Object.getPrototypeOf(value);
    if (!Array.isArray(value) && prototype !== Object.prototype && prototype !== null) {
      throw new Error('Unsupported JSON record');
    }
    ancestors.add(value);
    try {
      if (Array.isArray(value)) return Array.from(value, entry => copyValue(entry, report, ancestors));
      const copy = Object.create(null);
      for (const [name, entry] of Object.entries(value)) {
        if (isSensitive(name)) {
          report.removedFields++;
          rememberSecret(entry, report.secrets);
        } else {
          copy[name] = copyValue(entry, report, ancestors);
        }
      }
      return copy;
    } finally {
      ancestors.delete(value);
    }
  }

  function storageKeyAllowed(key) {
    if (key.startsWith('gx.sync.')) return false;
    return exactKeys.has(key) || prefixes.some(prefix => key.startsWith(prefix) && key.length > prefix.length);
  }

  function validStorageValue(key, value) {
    if (key === 'gx.chat.sessions' || key.startsWith('gx.sess.')) {
      return Array.isArray(value) && value.every(hasId);
    }
    if (key === 'gx.msgs' || key.startsWith('gx.msgs.') || key === 'gx.chat'
        || key.startsWith('gx.chat.log.') || key === 'gx.cards') {
      return Array.isArray(value) && value.every(isRecord);
    }
    if (key === 'gx.ctx' || key.startsWith('gx.ctx.') || key === 'gx.chat.members') {
      return Array.isArray(value) && value.every(item => typeof item === 'string');
    }
    if (key === 'gx.prog' || key.startsWith('gx.prog.')
        || ['gx.cfg', 'gx.myps', 'gx.pm', 'gx.me', 'gx.avatars', 'gx.stats', 'gxv2.profile'].includes(key)) {
      return value === null || isRecord(value);
    }
    if (key === 'gxv2.evidence') {
      return value === null
        || (isRecord(value) && value.version === 1 && Array.isArray(value.items)
          && value.items.length <= 500);
    }
    if (key === 'gxv2.review') {
      return value === null
        || (isRecord(value) && value.version === 1 && Array.isArray(value.items)
          && value.items.length <= 200);
    }
    return true;
  }

  function errorCode(error) {
    if (error && error.name === 'ExportConsistencyError') return 'changed';
    if (error && error.name === 'QuotaExceededError') return 'quotaExceeded';
    if (error && error.name === 'SecurityError') return 'accessDenied';
    return 'readFailed';
  }

  function redactKeyName(key) {
    const safe=String(key).replace(/[^a-zA-Z0-9_.-]/g,'_');
    return safe.length<=7?safe.slice(0,2)+'…'+safe.slice(-2):safe.slice(0,3)+'…'+safe.slice(-4);
  }

  // Canonical JSON used by both hashes. Object keys are sorted recursively,
  // while array order remains the order stored by the application.
  function canonicalJson(value, ancestors=new Set()) {
    if (value===null) return 'null';
    if (typeof value==='string') return JSON.stringify(value);
    if (typeof value==='boolean') return value?'true':'false';
    if (typeof value==='number') {
      if (!Number.isFinite(value)) throw new TypeError('Unsupported JSON number');
      return Object.is(value,-0)?'0':JSON.stringify(value);
    }
    if (typeof value!=='object' || ancestors.has(value)) throw new TypeError('Unsupported JSON value');
    const proto=Object.getPrototypeOf(value);
    if (!Array.isArray(value) && proto!==Object.prototype && proto!==null) {
      throw new TypeError('Unsupported JSON object');
    }
    ancestors.add(value);
    try {
      if (Array.isArray(value)) return '['+value.map(item=>canonicalJson(item,ancestors)).join(',')+']';
      return '{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+canonicalJson(value[key],ancestors)).join(',')+'}';
    } finally { ancestors.delete(value); }
  }

  async function sha256Canonical(value) {
    const bytes=new TextEncoder().encode(canonicalJson(value));
    const digest=await crypto.subtle.digest('SHA-256',bytes);
    return Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
  }

  function coordinationSnapshot() {
    if (window.GX_SYNC && typeof window.GX_SYNC.snapshot === 'function') return window.GX_SYNC.snapshot();
    let revision=''; const pending=[];
    try {
      revision=localStorage.getItem('gx.sync.rev')||'';
      for (let i=0;i<localStorage.length;i++) {
        const key=localStorage.key(i);
        if (key && key.indexOf('gx.sync.pending.')===0) pending.push(key);
      }
    } catch (_) { revision='storage-error'; pending.push('storage-error'); }
    return {revision,pending,stalePending:[],failure:''};
  }

  function coordinationChanged(before, after) {
    return before.revision!==after.revision
      || before.pending.length!==after.pending.length
      || before.pending.some(key => after.pending.indexOf(key)<0)
      || after.pending.length>0
      || (before.stalePending&&before.stalePending.length>0)
      || (after.stalePending&&after.stalePending.length>0)
      || before.failure||after.failure;
  }

  function consistencyError(reason='changed') {
    const error=new Error('本地数据在导出期间发生变化');
    error.name='ExportConsistencyError';
    error.reason=reason;
    return error;
  }

  function readStorage(report) {
    const rows = [];
    let skippedKeys = 0;
    const unknownKeys = [];
    let credentialKeys = 0;
    let damagedRecords = 0;
    let reason;
    try {
      const storage = window.localStorage;
      for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i);
        if (!key) continue;
        if (key.startsWith('gx.sync.')) continue;
        if (legacySecrets.has(key)) {
          credentialKeys++;
          const raw = storage.getItem(key);
          let value;
          try { value = JSON.parse(raw); } catch (_) { value = raw; }
          if (key === 'gx.key' || typeof value === 'string') {
            rememberSecret(value, report.secrets);
          } else {
            rememberNamedSecrets(value, report.secrets);
          }
          continue;
        }
        if (!storageKeyAllowed(key)) {
          if (key.startsWith('gx.') || key.startsWith('gxv2.')) { skippedKeys++; unknownKeys.push(redactKeyName(key)); }
          continue;
        }
        const raw = storage.getItem(key);
        try {
          if (raw === null) throw new Error('Storage changed');
          const value = JSON.parse(raw);
          if (!validStorageValue(key, value)) throw new Error('Invalid record');
          if (key === 'gx.cfg' && value !== null) {
            rememberNamedSecrets(value, report.secrets);
            const preferences = Object.create(null);
            for (const [name, entry] of Object.entries(value)) {
              if ((name === 'prov' || name === 'model') && typeof entry === 'string') {
                preferences[name] = entry;
              } else {
                report.removedConfigFields++;
              }
            }
            rows.push({ key, value: preferences });
          } else {
            rows.push({ key, value: copyValue(value, report) });
          }
        } catch (_) {
          damagedRecords++;
        }
      }
    } catch (error) {
      reason = errorCode(error);
    }
    const status = reason && !rows.length ? 'unreadable' : reason || damagedRecords ? 'partial' : 'complete';
    const coverage = { status, skippedKeys, unknownKeys, credentialKeys, damagedRecords };
    if (reason) coverage.reason = reason;
    return { coverage, rows: status === 'complete' || rows.length ? rows : undefined };
  }

  function readStore(database, store) {
    return new Promise(resolve => {
      let connection;
      let settled = false;
      let missing = false;
      const timer = setTimeout(() => finish('unreadable', 'timeout'), 6000);
      function finish(status, reason, rows) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (connection) connection.close();
        const coverage = { status };
        if (reason) coverage.reason = reason;
        resolve({ coverage, rows });
      }
      try {
        const request = window.indexedDB.open(database);
        request.onupgradeneeded = () => {
          missing = true;
          request.transaction.abort(); // Opening an absent database must not create it.
        };
        request.onerror = () => finish(missing ? 'missing' : 'unreadable',
          missing ? 'databaseMissing' : errorCode(request.error));
        request.onblocked = () => finish('unreadable', 'blocked');
        request.onsuccess = () => {
          connection = request.result;
          if (settled) {
            connection.close();
            return;
          }
          if (!connection.objectStoreNames.contains(store)) {
            finish('missing', 'storeMissing');
            return;
          }
          try {
            const transaction = connection.transaction(store, 'readonly');
            const read = transaction.objectStore(store).getAll();
            transaction.oncomplete = () => finish('complete', undefined, read.result);
            transaction.onabort = () => finish('unreadable', errorCode(transaction.error));
            transaction.onerror = event => finish('unreadable', errorCode(event.target.error));
          } catch (error) {
            finish('unreadable', errorCode(error));
          }
        };
      } catch (error) {
        finish('unreadable', errorCode(error));
      }
    });
  }

  function checkedRows(source, valid, report) {
    if (!source.rows) return source;
    const rows = [];
    let damagedRecords = 0;
    for (const row of source.rows) {
      try {
        if (!valid(row)) throw new Error('Invalid record');
        rows.push(copyValue(row, report));
      } catch (_) {
        damagedRecords++;
      }
    }
    return damagedRecords ? {
      coverage: { status: 'partial', damagedRecords },
      rows: rows.length ? rows : undefined
    } : { ...source, rows };
  }

  function countData(data) {
    const counts = {
      books: data.bookChapters && new Set(data.bookChapters.map(row => row.file)).size,
      chapters: data.bookChapters?.length,
      studySessions: undefined,
      messages: undefined,
      wrongAnswers: undefined,
      flashcards: undefined,
      groupChats: undefined,
      videoCollections: data.videoCollections?.length,
      attachments: undefined,
      bookImages: data.bookImages ? data.bookImages.length : null,
      profile: undefined,
      learningEvidence: undefined,
      reviewItems: undefined
    };
    if (data.localStorage) {
      const local = new Map(data.localStorage.map(row => [row.key, row.value]));
      const cards = local.get('gx.cards') || [];
      const wrongAnswers = cards.filter(card => card.w).length;
      const groups = local.get('gx.chat.sessions') || [];
      const groupIds = new Set(groups.map(group => group.id));
      const images = new Set(Object.values(local.get('gx.avatars') || {}).filter(isImage));
      const avatar = local.get('gx.me')?.av;
      if (isImage(avatar)) images.add(avatar);
      let messages = 0;
      let studySessions = 0;
      for (const [key, value] of local) {
        if (key.startsWith('gx.sess.')) studySessions += value.length;
        if (key === 'gx.msgs' || key.startsWith('gx.msgs.') || key.startsWith('gx.chat.log.')) {
          messages += value.length;
          if (key.startsWith('gx.chat.log.')) {
            const id = key.slice('gx.chat.log.'.length);
            groupIds.add(id);
          }
          for (const message of value) if (isImage(message.img)) images.add(message.img);
        }
      }
      const legacyChat = local.get('gx.chat') || [];
      const currentChat = local.get('gx.chat.cur') || groups[0]?.id;
      // Count the legacy mirror separately only if it contains different saved messages.
      const currentLog = local.get('gx.chat.log.' + currentChat);
      if (legacyChat.length && JSON.stringify(legacyChat) !== JSON.stringify(currentLog)) {
        messages += legacyChat.length;
      }
      for (const message of legacyChat) if (isImage(message.img)) images.add(message.img);
      const profile = local.get('gxv2.profile');
      const evidence = local.get('gxv2.evidence');
      const review = local.get('gxv2.review');
      Object.assign(counts, {
        studySessions, messages, wrongAnswers, flashcards: cards.length - wrongAnswers,
        groupChats: groupIds.size || (legacyChat.length ? 1 : 0), attachments: images.size,
        profile: profile ? 1 : 0,
        learningEvidence: evidence && Array.isArray(evidence.items) ? evidence.items.length : 0,
        reviewItems: review && Array.isArray(review.items) ? review.items.length : 0
      });
    }
    return Object.fromEntries(Object.entries(counts).map(([name, count]) => [name, count ?? null]));
  }

  function hasSuspiciousContent(data, secrets) {
    const pending = [data];
    while (pending.length) {
      const value = pending.pop();
      if (typeof value === 'string' && !isImage(value)) {
        if (looksLikeCredential.test(value)) return true;
        for (const secret of secrets) {
          if (value === secret || (secret.length >= 6 && value.includes(secret))) return true;
        }
      } else if (value && typeof value === 'object') {
        for (const [key, entry] of Object.entries(value)) {
          pending.push(entry);
          if (!Array.isArray(value)) pending.push(key);
        }
      }
    }
    return false;
  }

  async function collect() {
    const before=coordinationSnapshot();
    if (before.pending.length||before.stalePending?.length||before.failure) throw consistencyError('syncUnavailable');
    const report = { secrets: new Set(), removedFields: 0, removedConfigFields: 0 };
    const local = readStorage(report);
    const [bookSource, imageSource, videoSource] = await Promise.all([
      readStore('gxbook', 'ch'), readStore('gxbook', 'img'), readStore('gxvid', 'vid')
    ]);
    const books = checkedRows(bookSource, row => hasId(row) && typeof row.file === 'string'
      && !!row.file && typeof row.txt === 'string', report);
    const images = checkedRows(imageSource, validBookImage, report);
    if (images.rows) {
      const bytes = images.rows.reduce((sum, row) => sum + (bookImageInfo(row.data)?.bytes || 0), 0);
      if (bytes > MAX_BOOK_IMAGE_TOTAL_BYTES) {
        images.coverage = { status: 'partial', reason: 'sizeLimit', damagedRecords: images.coverage.damagedRecords || 0 };
      }
    }
    const videos = checkedRows(videoSource, row => hasId(row) && Array.isArray(row.items)
      && row.items.every(isRecord), report);
    const coverage = {
      localStorage: local.coverage, bookChapters: books.coverage, bookImages: images.coverage,
      videoCollections: videos.coverage,
      excluded: {
        originalDocuments: 'notPersisted',
        videoFiles: 'notPersisted',
        credentialFields: report.removedFields,
        otherServiceConfigFields: report.removedConfigFields
      }
    };
    const data = {};
    if (local.rows) data.localStorage = local.rows;
    if (books.rows) data.bookChapters = books.rows;
    if (images.rows) data.bookImages = images.rows;
    if (videos.rows) data.videoCollections = videos.rows;
    const after=coordinationSnapshot();
    if (coordinationChanged(before,after)) throw consistencyError(
      after.stalePending?.length||after.failure?'syncUnavailable':'changed');
    return { coverage, data, counts: countData(data), suspicious: hasSuspiciousContent(data, report.secrets), coordination: after };
  }

  async function prepareFile(snapshot) {
    const dataJson = canonicalJson(snapshot.data);
    const dataHash = await sha256Canonical(snapshot.data);
    const metadata = {
      app: 'ai-study-buddy', formatVersion: 2, dataSchemaVersion: 3,
      backupId: crypto.randomUUID(), createdAt: new Date().toISOString(), coverage: snapshot.coverage
    };
    const manifest = { ...metadata, counts: snapshot.counts, dataHash,
      canonicalization: 'recursive-key-sorted-json-v1' };
    const manifestHash = await sha256Canonical(manifest);
    const integrity = { algorithm: 'SHA-256', canonicalization: manifest.canonicalization,
      dataHash, manifestHash, counts: snapshot.counts };
    const blob = new Blob([JSON.stringify(metadata).slice(0, -1), ',"data":', dataJson,
      ',"integrity":', JSON.stringify(integrity), '}\n'], { type: 'application/json;charset=utf-8' });
    return { blob, filename: 'ai-study-buddy-' + metadata.backupId + '.json' };
  }

  /* 阶段 9.2：暴露给恢复运行时做预览、写前快照与写后复算；不改变导出行为。 */
  if (typeof window !== 'undefined') {
    window.GXFullExport = {
      collect,
      prepareFile,
      canonicalJson,
      sha256Canonical,
      countData,
      storageKeyAllowed,
      exactKeys: Array.from(exactKeys),
      prefixes: prefixes.slice()
    };
  }

  const labels = {
    books: '教材', chapters: '章节', studySessions: '学习节', messages: '消息',
    wrongAnswers: '错题', flashcards: '闪卡', groupChats: '群聊',
    videoCollections: '网课合集', attachments: '附件', bookImages: '教材图片',
    profile: '学习档案', learningEvidence: '学习证据', reviewItems: '复习项'
  };
  const reasons = {
    databaseMissing: '原数据库不存在', storeMissing: '原数据表不存在',
    quotaExceeded: '存储配额异常', accessDenied: '浏览器禁止读取',
    timeout: '读取超时', blocked: '读取被其他页面阻塞', readFailed: '读取失败',
    sizeLimit: '图片总量超过上限',
    changed: '读取期间本地数据发生变化', syncUnavailable: '同步状态无法确认'
  };
  const sourceLabels = { localStorage: '学习记录与设置', bookChapters: '教材章节',
    bookImages: '教材图片', videoCollections: '网课合集' };
  const panel = document.getElementById('full-export-panel');
  if (!panel) return;
  const status = document.getElementById('full-export-status');
  const counts = document.getElementById('full-export-counts');
  const omissions = document.getElementById('full-export-omissions');
  const download = document.getElementById('full-export-download');
  const cancel = document.getElementById('full-export-cancel');
  let current;

  function list(element, lines) {
    element.replaceChildren();
    for (const line of lines) {
      const item = document.createElement('li');
      item.textContent = line;
      element.append(item);
    }
    element.hidden = !lines.length;
  }

  function describe(snapshot) {
    const { coverage } = snapshot;
    list(counts, Object.entries(snapshot.counts)
      .map(([key, value]) => labels[key] + '：' + (value === null ? '未读取' : value)));
    const notes = [
      '原始 PDF/EPUB 未持久化，无法恢复。文件只含已保存的解析正文，亦不含视频源文件。',
      '排除 API Key、邀请码、代理和连接凭证。只能检查已知字段和部分可疑内容，无法识别自由文本或图片里的所有凭证。',
      '完整恢复请使用「恢复完整备份」：只接受 V2 完整导出文件，恢复前会要求先下载当前数据备份；API Key 与代理凭证不进入备份、也不会被覆盖。'
    ];
    for (const [source, label] of Object.entries(sourceLabels)) {
      const item = coverage[source];
      if (item.reason) notes.push(label + '：' + reasons[item.reason] + '。');
      if (item.damagedRecords) notes.push(label + '：跳过 ' + item.damagedRecords + ' 条损坏或非 JSON 数据。');
    }
    if (coverage.localStorage.skippedKeys) {
      notes.push('跳过 ' + coverage.localStorage.skippedKeys + ' 个不在导出白名单中的本地数据项。');
    }
    if (coverage.localStorage.unknownKeys?.length) {
      notes.push('未纳入白名单的键（已脱敏）：' + coverage.localStorage.unknownKeys.join('、') + '。');
    }
    if (coverage.excluded.credentialFields || coverage.excluded.otherServiceConfigFields || coverage.localStorage.credentialKeys) {
      notes.push('已排除凭证字段和连接配置，仅保留服务商与模型偏好。');
    }
    list(omissions, notes);
  }

  document.getElementById('full-export-start').onclick = async () => {
    const run = {};
    current = run;
    panel.hidden = false;
    cancel.textContent = '取消';
    download.hidden = true;
    download.disabled = false;
    list(counts, []);
    list(omissions, []);
    status.textContent = '正在读取已保存的本地数据…';
    try {
      const snapshot = await collect();
      if (current !== run) return;
      run.snapshot = snapshot;
      describe(snapshot);
      const incomplete = Object.keys(sourceLabels).some(key => snapshot.coverage[key].status !== 'complete');
      if (snapshot.suspicious) {
        status.textContent = '发现疑似凭证。已暂停下载。你可以取消，检查记录后再导出。';
      } else if (!Object.keys(snapshot.data).length) {
        status.textContent = '未能读取可导出的数据。请查看原因后重试。';
      } else {
        status.textContent = incomplete ? '导出预览。部分数据未能读取，数量仅包含已读取的记录。'
          : '导出预览。请核对数量和未包含的内容。';
        download.textContent = incomplete ? '下载可读取的数据' : '下载 JSON';
        download.hidden = false;
      }
    } catch (error) {
      if (current === run) status.textContent = error.reason==='syncUnavailable'
        ? '同步状态无法确认，未生成预览。请关闭其他标签页后刷新。'
        : errorCode(error)==='changed'
        ? '数据在读取期间发生变化，未生成预览。请重新开始导出。'
        : '导出读取失败：' + reasons[errorCode(error)] + '。请重试。';
    }
  };

  cancel.onclick = () => {
    current = undefined;
    panel.hidden = true;
  };

  download.onclick = async () => {
    const run = current;
    if (!run?.snapshot || run.snapshot.suspicious || download.disabled) return;
    if (!window.crypto?.subtle || !window.crypto.randomUUID) {
      status.textContent = '未发起下载：此页面无法使用 Web Crypto。请在支持该功能的 HTTPS 页面重试。';
      return;
    }
    download.disabled = true;
    status.textContent = '正在校验数据并生成 JSON…';
    let url;
    try {
      const beforeDownload=coordinationSnapshot();
      if (coordinationChanged(run.snapshot.coordination, beforeDownload)) {
        status.textContent = beforeDownload.stalePending?.length||beforeDownload.failure
          ? '同步状态无法确认，未生成备份。请关闭其他标签页后刷新。'
          : '预览已经过期，未生成备份。请重新开始导出。';
        download.hidden = true;
        current = undefined;
        return;
      }
      const file = await prepareFile(run.snapshot);
      if (current !== run) return;
      const afterHash=coordinationSnapshot();
      if (coordinationChanged(run.snapshot.coordination, afterHash)) {
        status.textContent = afterHash.stalePending?.length||afterHash.failure
          ? '同步状态无法确认，未生成备份。请关闭其他标签页后刷新。'
          : '数据在生成文件期间发生变化，未生成备份。请重新开始导出。';
        download.hidden = true;
        current = undefined;
        return;
      }
      url = URL.createObjectURL(file.blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = file.filename;
      document.body.append(anchor);
      try { anchor.click(); } finally { anchor.remove(); }
      status.textContent = '已发起 JSON 下载。请在浏览器下载记录中确认文件。';
      cancel.textContent = '关闭';
      download.hidden = true;
      current = undefined;
    } catch (error) {
      if (current === run) {
        status.textContent = errorCode(error) === 'quotaExceeded'
          ? '未发起下载：存储配额异常。请释放空间后重试。'
          : '未发起下载：无法生成或下载带 SHA-256 校验的文件。请重试。';
        download.disabled = false;
      }
    } finally {
      if (url) setTimeout(() => URL.revokeObjectURL(url), 30000);
    }
  };
})();
