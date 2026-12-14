/* Stage 9.2 full restore browser tests using native Chromium storage and download events. */
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright-core');

const project = path.join(__dirname, '..');
const LOCAL_SCRIPTS = [
  'ai-transport.js', 'tutor-protocol.js', 'teaching-turn.js', 'knowledge-model.js',
  'teaching-engine.js', 'vendor/ts-fsrs-5.4.2.umd.js', 'review-scheduler.js',
  'review-model.js', 'book-images.js', 'backup-validator.js', 'restore-runtime.js',
  'full-data-export.js'
];

const IMAGE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aH9QAAAAASUVORK5CYII=';
const AVATAR = 'data:image/jpeg;base64,/9j/2Q==';
const COURSE = '资料 中文/课 一.pdf';
const CHAPTER = COURSE + '#1';
const SALT = '本地凭据保密';

const PROFILE = {
  version: 1, id: 'lp-export', stage: 'university', grade: 'university_1',
  subject: 'math', course: 'calculus_integral', goal: 'sync', curriculum: 'university_math',
  createdAt: '2026-12-09T00:00:00.000Z', updatedAt: '2026-12-09T00:00:00.000Z'
};
const MESSAGES = [
  { r: 'user', c: '怎么求导？', s: 's01', img: IMAGE },
  { r: 'a', c: '你能描述一下切线吗？', s: 's01' }
];
const CHAT = [{ r: 'me', c: '群聊记录' }];
const EVIDENCE = {
  courseId: 'calculus_integral', nodeId: 'CAL-INT-01', answer: '甲',
  question: {
    questionId: 'Q-CAL-01', knowledgeNodeId: 'CAL-INT-01', type: 'mcq',
    prompt: '题干', options: ['甲', '乙'], expectedAnswer: '甲', rubric: '',
    difficulty: 1, sourceRefs: ['self-authored'], verification: 'deterministic'
  },
  evidence: {
    evidenceId: 'ev-export', knowledgeNodeId: 'CAL-INT-01', questionId: 'Q-CAL-01',
    result: 'correct', errorType: 'none', hintsUsed: 0, independent: true, attemptCount: 1,
    confidence: null, responseTimeMs: null, source: 'practice', sessionId: 's01',
    turnId: '', verifiedBy: 'deterministic', modelAssessment: null, voided: false,
    createdAt: '2026-12-09T00:00:00.000Z'
  }
};
const REVIEW = {
  nodeId: 'CAL-INT-01', courseId: 'calculus_integral',
  card: {
    due: '2026-12-10T00:00:00.000Z', stability: 2.3, difficulty: 2.1,
    elapsed_days: 0, scheduled_days: 0, learning_steps: 1,
    reps: 1, lapses: 0, state: 1, last_review: '2026-12-09T00:00:00.000Z'
  },
  lastEvidenceId: 'ev-export', lastSessionId: 's01',
  lastRatedAt: '2026-12-09T00:00:00.000Z',
  createdAt: '2026-12-09T00:00:00.000Z',
  updatedAt: '2026-12-09T00:00:00.000Z'
};

/* Startup-stable fixture: every whitelisted key survives a reload without
   app normalization rewriting it (chat sessions have beg+valid member, no legacy gx.meth). */
const ALLOWED = {
  'gx.course': COURSE, 'gx.bkn': CHAPTER, ['gx.bkn.' + COURSE]: CHAPTER,
  'gx.msgs': [{ r: 'user', c: '旧课堂' }], 'gx.msgs.__free': [{ r: 'user', c: '旧自由问答' }],
  ['gx.msgs.' + COURSE]: MESSAGES,
  'gx.prog': { [CHAPTER]: 1 }, ['gx.prog.' + COURSE]: { [CHAPTER]: 2 },
  'gx.ctx': [CHAPTER], ['gx.ctx.' + COURSE]: [CHAPTER],
  'gx.cards': [{ id: 'w01', c: COURSE, s: 's01', q: '错题', a: 'A', w: 1 },
    { id: 'f01', c: COURSE, s: 's01', q: '闪卡', a: 'B' }],
  'gx.chat': CHAT,
  'gx.chat.sessions': [{ id: 'g01', t: 123, name: '群聊', mem: ['cauchy'], beg: true }],
  'gx.chat.cur': 'g01', 'gx.chat.members': ['cauchy'],
  'gx.chat.migrated': 1, 'gx.chat.log.g01': CHAT,
  'gx.vpos.set': '__v_stm1', 'gx.vpos.lec': '1', 'gx.vpos.ctx': '__v_stm1#1',
  'gx.myps': { custom: { n: '我的导师', p: '请追问', nested: [{ api_key: SALT, detail: '保留' }] } },
  'gx.pm': { custom: '多举例' }, 'gx.who': 'custom', 'gx.me': { name: '林', av: AVATAR },
  'gx.avatars': { custom: AVATAR }, 'gx.pref': '逐步提示', 'gx.meth.v2': '规则说明',
  'gx.mode': 'teach', 'gx.pace': 'mid', 'gx.qden': 'one',
  'gx.act': 'mid', 'gx.sendkey': 'ctrl', 'gx.fsz': '1', 'gx.syma': 1, 'gx.symt': 'base',
  'gx.tts': 0, 'gx.ttsrate': 1.1, 'gx.theme': 'dark', 'gx.stats': { i: 23, o: 14, days: {} },
  'gx.view': 'lesson', 'gx.guide.seen': 1, 'gx.hasbook': 1, 'gx.wfilter': 'all',
  ['gx.csel.' + COURSE]: 's01',
  ['gx.sess.' + COURSE]: [{ id: 's01', t: 123, ch: CHAPTER, title: '导数' }],
  ['gx.cur.' + COURSE]: 's01',
  'gx.cfg': { prov: 'custom', model: 'fixture-model', key: SALT,
    base: 'https://localhost/secret', extra: { connectionKey: 'nested-secret-marker' } },
  'gxv2.profile': PROFILE,
  'gxv2.evidence': { version: 1, items: [EVIDENCE] },
  'gxv2.review': { version: 1, items: [REVIEW] }
};
const BOOKS = [
  { id: CHAPTER, file: COURSE, title: '一', txt: '第一节\n\n教材正文 🌱', level: 1 },
  { id: COURSE + '#2', file: COURSE, title: '二', txt: '第二节\n\n接续。', level: 2 }
];
const BOOK_IMAGES = [{
  id: 'gx-img-fixture-1', file: COURSE, source: 'images/fig-1.png',
  chapterId: CHAPTER, caption: '图 1', mime: 'image/png',
  width: 1, height: 1, data: IMAGE, createdAt: '2026-12-09T00:00:00.000Z'
}];
const VIDEOS = [{ id: '__v_stm1', builtin: true, ver: '1', title: '隐藏网课',
  url: 'https://example.test/learn', items: [{ t: '第二讲', st: 2 }, { t: '第一讲', st: 1, doc: '字幕' }] }];

const CURRENT_STORAGE = {
  'gx.course': 'cur.md',
  'gx.pref': '当前偏好',
  'gx.msgs.cur.md': [{ r: 'user', c: '当前课程消息', s: 's1' }],
  'gx.sess.cur.md': [{ id: 's1', t: 1, ch: 'cur.md#1', title: '当前节' }],
  'gx.cur.cur.md': 's1',
  'gx.chat': [{ r: 'user', c: '当前群聊' }],
  'gx.chat.sessions': [{ id: 'cx', t: 1, name: '当前群', mem: ['cauchy'], beg: true }],
  'gx.chat.cur': 'cx', 'gx.chat.members': ['cauchy'], 'gx.chat.migrated': 1,
  'gx.chat.log.cx': [{ r: 'user', c: '当前群聊' }],
  'gx.chat.log.old': [{ r: 'user', c: '仅当前存在的旧群聊' }],
  'gx.cfg': { prov: 'custom', model: 'before-model', key: 'current-secret-key',
    base: 'https://localhost/current', extra: { connectionKey: 'current-nested-secret' } },
  'gxv2.profile': { ...PROFILE, id: 'lp-current' },
  'gxv2.evidence': { version: 1, items: [] },
  'gxv2.review': { version: 1, items: [] }
};
const CURRENT_LOCAL = {
  'gx.key': 'local-key-secret',
  'gx.proxy': { url: 'https://proxy.local', invite: 'proxy-invite-secret' },
  'gx.unknown': 'keep-me',
  'gx.sync.rev': { token: 'fixture-rev', at: 123456 }
};
const CURRENT_BOOKS = [{ id: 'cur.md#1', file: 'cur.md', title: '当前章', txt: '当前正文', level: 1 }];
const CURRENT_IMAGES = [{
  id: 'cur-img-1', file: 'cur.md', source: 'images/cur.png', chapterId: 'cur.md#1',
  caption: '当前图', mime: 'image/png', width: 1, height: 1, data: IMAGE,
  createdAt: '2026-12-09T00:00:00.000Z'
}];
const CURRENT_VIDEOS = [{
  id: '__v_cur', builtin: true, ver: '1', title: '当前网课',
  url: 'https://example.test/cur', items: [{ t: '一', st: 0 }]
}];

function canonicalJson(value, ancestors = new Set()) {
  if (value === null) return 'null';
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError('unsupported number');
    return Object.is(value, -0) ? '0' : JSON.stringify(value);
  }
  if (!value || typeof value !== 'object' || ancestors.has(value)) throw new TypeError('unsupported value');
  ancestors.add(value);
  try {
    if (Array.isArray(value)) return '[' + value.map(item => canonicalJson(item, ancestors)).join(',') + ']';
    return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':'
      + canonicalJson(value[key], ancestors)).join(',') + '}';
  } finally { ancestors.delete(value); }
}

function hashCanonical(value) {
  return createHash('sha256').update(canonicalJson(value), 'utf8').digest('hex');
}

function manifestOf(output) {
  return {
    app: output.app,
    formatVersion: output.formatVersion,
    dataSchemaVersion: output.dataSchemaVersion,
    backupId: output.backupId,
    createdAt: output.createdAt,
    coverage: output.coverage,
    counts: output.integrity.counts,
    dataHash: output.integrity.dataHash,
    canonicalization: output.integrity.canonicalization
  };
}

function validateExportFile(output, filename, raw) {
  assert.equal(output.app, 'ai-study-buddy');
  assert.equal(output.formatVersion, 2);
  assert.equal(output.dataSchemaVersion, 3);
  assert.match(output.backupId, /^[\da-f-]{36}$/);
  assert.equal(new Date(output.createdAt).toISOString(), output.createdAt);
  assert.equal(output.integrity.algorithm, 'SHA-256');
  assert.equal(output.integrity.canonicalization, 'recursive-key-sorted-json-v1');
  assert.equal(output.integrity.dataHash, hashCanonical(output.data));
  assert.equal(output.integrity.manifestHash, hashCanonical(manifestOf(output)));
  if (filename) assert.equal(filename, 'ai-study-buddy-' + output.backupId + '.json');
  if (raw !== undefined) assert.ok(typeof raw === 'string' && raw.length > 0);
}

async function loadAssets() {
  const html = await fs.readFile(path.join(project, 'index.html'), 'utf8');
  const scripts = new Map();
  for (const name of LOCAL_SCRIPTS) {
    scripts.set(name, await fs.readFile(path.join(project, name), 'utf8'));
  }
  return { html, scripts };
}

function attachPageEvents(page, errors, dialogs) {
  page.on('pageerror', error => errors.push(error.message));
  page.on('dialog', async dialog => {
    dialogs.push(dialog.message());
    try { await dialog.dismiss(); } catch (_) {}
  });
}

async function openContext(browser, base, assets) {
  const context = await browser.newContext({ acceptDownloads: true });
  const errors = [];
  const dialogs = [];
  const baseUrl = new URL(base);
  await context.route('**/*', route => {
    const url = route.request().url();
    if (url === base) {
      return route.fulfill({ contentType: 'text/html;charset=utf-8', body: assets.html });
    }
    let parsed;
    try { parsed = new URL(url); } catch (_) { return route.abort(); }
    if (parsed.origin === baseUrl.origin && parsed.pathname.indexOf(baseUrl.pathname) === 0) {
      const rel = decodeURIComponent(parsed.pathname.slice(baseUrl.pathname.length));
      if (rel === 'site-config.json') {
        return route.fulfill({
          contentType: 'application/json;charset=utf-8',
          body: JSON.stringify({ edition: 'lite', enabledPacks: [], proxyBaseUrl: '' })
        });
      }
      const body = assets.scripts.get(rel);
      if (body !== undefined) {
        return route.fulfill({ contentType: 'text/javascript;charset=utf-8', body });
      }
    }
    return route.abort();
  });
  await context.addInitScript(() => {
    try {
      if (!localStorage.getItem('fixture.profileReady')) {
        localStorage.setItem('fixture.profileReady', '1');
        if (!localStorage.getItem('gxv2.profile')) {
          localStorage.setItem('gxv2.profile', JSON.stringify({
            version: 1, id: 'lp-fixture', stage: 'university', grade: 'university_1',
            subject: 'math', course: 'calculus_integral', goal: 'sync', curriculum: 'university_math',
            createdAt: '2026-12-09T00:00:00.000Z', updatedAt: '2026-12-09T00:00:00.000Z'
          }));
        }
      }
    } catch (_) {}
  });
  const page = await context.newPage();
  attachPageEvents(page, errors, dialogs);
  await page.goto(base);
  await page.evaluate('siteReady');
  await page.evaluate("goView('set')");
  return { context, page, errors, dialogs, base };
}

async function waitText(page, selector, pattern, timeout = 15000) {
  await page.waitForFunction(({ selector, source, flags }) => {
    const el = document.querySelector(selector);
    return !!el && new RegExp(source, flags).test(el.textContent || '');
  }, { selector, source: pattern.source, flags: pattern.flags }, { timeout });
}

async function replaceSeed(page, { storage, chapters, images, collections }) {
  await page.evaluate(async ({ storage, chapters, images, collections }) => {
    const keep = new Set(['fixture.profileReady']);
    const keys = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && !keep.has(key)) keys.push(key);
    }
    for (const key of keys) GX_SYNC.rawRemove(key);
    for (const [key, value] of Object.entries(storage || {})) {
      GX_SYNC.rawSet(key, JSON.stringify(value));
    }
    const putStore = (dbName, version, storeNames, rowsByStore) => new Promise((resolve, reject) => {
      const request = indexedDB.open(dbName, version);
      request.onupgradeneeded = () => {
        const db = request.result;
        for (const store of storeNames) {
          if (!db.objectStoreNames.contains(store)) db.createObjectStore(store, { keyPath: 'id' });
        }
      };
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('blocked opening ' + dbName));
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction(storeNames, 'readwrite');
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onabort = () => { db.close(); reject(tx.error); };
        tx.onerror = () => { db.close(); reject(tx.error); };
        for (const store of storeNames) {
          const objectStore = tx.objectStore(store);
          objectStore.clear();
          for (const row of (rowsByStore[store] || [])) objectStore.put(row);
        }
      };
    });
    if (chapters !== undefined || images !== undefined) {
      await putStore('gxbook', 2, ['ch', 'img'], { ch: chapters || [], img: images || [] });
    }
    if (collections !== undefined) {
      await putStore('gxvid', 1, ['vid'], { vid: collections || [] });
    }
  }, { storage, chapters, images, collections });
}

async function clearAllData(page) {
  await page.evaluate(async () => {
    const keep = new Set(['fixture.profileReady']);
    const keys = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && !keep.has(key)) keys.push(key);
    }
    for (const key of keys) GX_SYNC.rawRemove(key);
    const clearStore = (dbName, version, stores) => new Promise((resolve, reject) => {
      const request = indexedDB.open(dbName, version);
      request.onupgradeneeded = () => {
        const db = request.result;
        for (const store of stores) {
          if (!db.objectStoreNames.contains(store)) db.createObjectStore(store, { keyPath: 'id' });
        }
      };
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('blocked opening ' + dbName));
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction(stores, 'readwrite');
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onabort = () => { db.close(); reject(tx.error); };
        tx.onerror = () => { db.close(); reject(tx.error); };
        for (const store of stores) tx.objectStore(store).clear();
      };
    });
    await clearStore('gxbook', 2, ['ch', 'img']);
    await clearStore('gxvid', 1, ['vid']);
  });
}

async function rawSnapshot(page) {
  return page.evaluate(async () => {
    const databases = (await indexedDB.databases()).map(db => db.name).filter(Boolean).sort();
    const read = (name, store) => new Promise((resolve, reject) => {
      const request = indexedDB.open(name);
      request.onerror = () => reject(request.error);
      request.onupgradeneeded = () => { try { request.transaction.abort(); } catch (_) {} };
      request.onsuccess = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(store)) { db.close(); resolve(null); return; }
        const tx = db.transaction(store, 'readonly');
        const record = tx.objectStore(store).getAll();
        tx.oncomplete = () => { db.close(); resolve(record.result); };
        tx.onabort = () => { db.close(); reject(tx.error); };
      };
    });
    const has = name => databases.includes(name);
    const storage = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key !== null) storage.push([key, localStorage.getItem(key)]);
    }
    return {
      storage,
      databases,
      book: has('gxbook') ? await read('gxbook', 'ch') : null,
      bookImages: has('gxbook') ? await read('gxbook', 'img') : null,
      video: has('gxvid') ? await read('gxvid', 'vid') : null
    };
  });
}

async function readRestoreLog(page) {
  return page.evaluate(async () => {
    const dbs = await indexedDB.databases();
    if (!dbs.some(db => db.name === 'gxrestore')) return { exists: false, hasStore: false, rows: null };
    return await new Promise((resolve, reject) => {
      const request = indexedDB.open('gxrestore');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains('log')) {
          db.close();
          resolve({ exists: true, hasStore: false, rows: null });
          return;
        }
        const tx = db.transaction('log', 'readonly');
        const rows = tx.objectStore('log').getAll();
        tx.oncomplete = () => { db.close(); resolve({ exists: true, hasStore: true, rows: rows.result }); };
        tx.onabort = () => { db.close(); reject(tx.error); };
      };
    });
  });
}

async function exportAndDownload(page) {
  await page.locator('#full-export-start').click();
  await waitText(page, '#full-export-status', /请核对数量/);
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 15000 }),
    page.locator('#full-export-download').click()
  ]);
  assert.equal(await download.failure(), null);
  const raw = await fs.readFile(await download.path(), 'utf8');
  const output = JSON.parse(raw);
  validateExportFile(output, download.suggestedFilename(), raw);
  await waitText(page, '#full-export-status', /已发起 JSON 下载/);
  return { output, raw };
}

async function downloadPreRestoreBackup(page) {
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 15000 }),
    page.locator('#full-restore-download').click()
  ]);
  assert.equal(await download.failure(), null);
  const raw = await fs.readFile(await download.path(), 'utf8');
  const output = JSON.parse(raw);
  validateExportFile(output, download.suggestedFilename(), raw);
  await waitText(page, '#full-restore-status', /已发起当前数据备份下载/);
  return { output, raw };
}

async function confirmAndReload(page, buttonSelector, statusSelector) {
  const loaded = page.waitForEvent('load', { timeout: 20000 });
  await page.locator(buttonSelector).click();
  try {
    await loaded;
  } catch (error) {
    const text = await page.locator(statusSelector).textContent().catch(() => '');
    throw new Error('等待恢复后重新加载超时：' + text);
  }
  await page.evaluate('siteReady');
}

const sortById = rows => (rows || []).slice().sort((a, b) => String(a.id).localeCompare(String(b.id)));

function normalizeExportData(data) {
  const out = {
    localStorage: (data.localStorage || []).slice().sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
  };
  if (data.bookChapters !== undefined) out.bookChapters = sortById(data.bookChapters);
  if (data.bookImages !== undefined) out.bookImages = sortById(data.bookImages);
  if (data.videoCollections !== undefined) out.videoCollections = sortById(data.videoCollections);
  return out;
}

async function assertRestoredMatches(page, backup, label) {
  const snap = await rawSnapshot(page);
  const rawMap = new Map(snap.storage);
  const expectedRows = (backup.data && backup.data.localStorage) || [];
  const expectedKeys = new Set(expectedRows.map(row => row.key));
  for (const row of expectedRows) {
    assert.ok(rawMap.has(row.key), label + ': missing restored key ' + row.key);
    const actual = JSON.parse(rawMap.get(row.key));
    if (row.key === 'gx.cfg') {
      /* 导出的 gx.cfg 只含 prov/model；恢复后保留本机 key/base 等未导出字段。 */
      const pick = value => ({ prov: value && value.prov, model: value && value.model });
      assert.deepEqual(pick(actual), pick(row.value), label + ': value mismatch for gx.cfg');
    } else {
      assert.deepEqual(actual, row.value, label + ': value mismatch for ' + row.key);
    }
  }
  const allKeys = [...rawMap.keys()];
  const managed = await page.evaluate(
    keys => keys.filter(key => window.AIStudyBackupValidator.keyAllowed(key)), allKeys);
  assert.deepEqual(managed.slice().sort(), [...expectedKeys].sort(),
    label + ': unexpected exported-whitelist keys remain');
  assert.equal(rawMap.has('gx.sync.restore'), false, label + ': restore lease remains');
  assert.deepEqual(allKeys.filter(key => key.startsWith('gx.sync.pending.')), [],
    label + ': pending sync markers remain');
  if (backup.data.bookChapters !== undefined) {
    assert.deepEqual(sortById(snap.book), sortById(backup.data.bookChapters), label + ': book chapters mismatch');
  }
  if (backup.data.bookImages !== undefined) {
    assert.deepEqual(sortById(snap.bookImages), sortById(backup.data.bookImages), label + ': book images mismatch');
  }
  if (backup.data.videoCollections !== undefined) {
    assert.deepEqual(sortById(snap.video), sortById(backup.data.videoCollections), label + ': video collections mismatch');
  }
  return snap;
}

async function assertEmptyRestoreLog(page, label) {
  const log = await readRestoreLog(page);
  assert.equal(log.exists, true, label + ': gxrestore database missing');
  assert.equal(log.hasStore, true, label + ': gxrestore log store missing');
  assert.deepEqual(log.rows, [], label + ': gxrestore log should be empty');
}

/* Scenario 1: full round trip via export UI -> restore UI -> pre-backup download -> confirm. */
async function roundTrip(browser, assets) {
  const base = 'https://restore-roundtrip.study.test/';
  const { context, page, errors, dialogs } = await openContext(browser, base, assets);
  try {
    await replaceSeed(page, { storage: ALLOWED, chapters: BOOKS, images: BOOK_IMAGES, collections: VIDEOS });
    const backup = await exportAndDownload(page);
    assert.equal(backup.raw.includes(SALT), false, 'backup must not contain the API key marker');
    assert.equal(backup.raw.includes('nested-secret-marker'), false, 'backup must not contain nested credential fields');

    await replaceSeed(page, {
      storage: { ...CURRENT_STORAGE, ...CURRENT_LOCAL },
      chapters: CURRENT_BOOKS, images: CURRENT_IMAGES, collections: CURRENT_VIDEOS
    });

    await page.locator('#full-restore-start').click();
    await page.locator('#full-restore-file').setInputFiles({
      name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(backup.raw)
    });
    await waitText(page, '#full-restore-status', /校验通过/);
    const summaryText = await page.locator('#full-restore-summary').innerText();
    assert.match(summaryText, /数据版本：v3/);

    const pre = await downloadPreRestoreBackup(page);
    const preLocal = new Map(pre.output.data.localStorage.map(row => [row.key, row.value]));
    assert.deepEqual(preLocal.get('gx.pref'), '当前偏好');
    assert.equal(preLocal.has('gx.key'), false);
    assert.deepEqual(preLocal.get('gx.msgs.cur.md'), CURRENT_STORAGE['gx.msgs.cur.md']);
    assert.deepEqual(sortById(pre.output.data.bookChapters), sortById(CURRENT_BOOKS));
    assert.deepEqual(sortById(pre.output.data.bookImages), sortById(CURRENT_IMAGES));
    assert.deepEqual(sortById(pre.output.data.videoCollections), sortById(CURRENT_VIDEOS));

    assert.equal(await page.locator('#full-restore-confirm').isDisabled(), true,
      'confirm should be disabled before acknowledgement');
    await page.locator('#full-restore-ack').check();
    assert.equal(await page.locator('#full-restore-confirm').isDisabled(), false,
      'confirm should be enabled after acknowledgement and pre-backup');

    await confirmAndReload(page, '#full-restore-confirm', '#full-restore-status');
    await assertRestoredMatches(page, backup.output, 'roundtrip');

    const extras = await page.evaluate(() => ({
      key: localStorage.getItem('gx.key'),
      proxy: localStorage.getItem('gx.proxy'),
      unknown: localStorage.getItem('gx.unknown'),
      cfg: localStorage.getItem('gx.cfg'),
      rev: localStorage.getItem('gx.sync.rev'),
      restore: localStorage.getItem('gx.sync.restore'),
      oldLog: localStorage.getItem('gx.chat.log.old'),
      curMsgs: localStorage.getItem('gx.msgs.cur.md'),
      curSess: localStorage.getItem('gx.sess.cur.md')
    }));
    assert.equal(extras.key, JSON.stringify(CURRENT_LOCAL['gx.key']));
    assert.deepEqual(JSON.parse(extras.proxy), CURRENT_LOCAL['gx.proxy']);
    assert.equal(extras.unknown, JSON.stringify(CURRENT_LOCAL['gx.unknown']));
    const restoredCfg = JSON.parse(extras.cfg);
    assert.equal(restoredCfg.prov, 'custom', 'gx.cfg prov should come from backup');
    assert.equal(restoredCfg.model, 'fixture-model', 'gx.cfg model should come from backup');
    assert.equal(restoredCfg.key, 'current-secret-key', 'gx.cfg local API key should be preserved');
    assert.equal(restoredCfg.base, 'https://localhost/current', 'gx.cfg local base should be preserved');
    assert.deepEqual(restoredCfg.extra, { connectionKey: 'current-nested-secret' },
      'gx.cfg local non-exported fields should be preserved');
    assert.ok(extras.rev, 'gx.sync.rev should remain present');
    assert.equal(extras.restore, null, 'restore lease should be cleared');
    assert.equal(extras.oldLog, null, 'old whitelisted key gx.chat.log.old should be deleted');
    assert.equal(extras.curMsgs, null, 'old whitelisted key gx.msgs.cur.md should be deleted');
    assert.equal(extras.curSess, null, 'old whitelisted key gx.sess.cur.md should be deleted');

    await assertEmptyRestoreLog(page, 'roundtrip');

    await page.evaluate("goView('set')");
    const fresh = await exportAndDownload(page);
    assert.equal(fresh.output.formatVersion, 2);
    assert.equal(fresh.output.dataSchemaVersion, 3, 'restored data should still export as dataSchemaVersion 3');
    assert.deepEqual(normalizeExportData(fresh.output.data), normalizeExportData(backup.output.data),
      'fresh export after restore should match the restored backup data');

    assert.deepEqual(errors, []);
    assert.deepEqual(dialogs, []);
  } finally {
    await context.close();
  }
}

/* Scenario 2: bad backups are rejected without touching storage. */
async function rejectBadBackups(browser, assets) {
  const base = 'https://restore-reject.study.test/';
  const { context, page, errors, dialogs } = await openContext(browser, base, assets);
  try {
    await replaceSeed(page, { storage: ALLOWED, chapters: BOOKS, images: BOOK_IMAGES, collections: VIDEOS });
    const good = await exportAndDownload(page);
    const schema4 = JSON.parse(good.raw);
    schema4.dataSchemaVersion = 4;
    const cases = [
      { name: 'random.txt', buffer: Buffer.from('这不是备份，只是一些随机文本。\n'),
        pattern: /文件不是有效的 JSON 备份/ },
      { name: 'foreign.json', buffer: Buffer.from(JSON.stringify({ app: 'other-app', hello: 'world' })),
        pattern: /只支持本站 V2 完整导出文件/ },
      { name: 'v1.json', buffer: Buffer.from(JSON.stringify({ app: 'ai-study-buddy', ver: 1, at: '2026-12-09T00:00:00.000Z', data: {} })),
        pattern: /V1 备份只支持识别，不支持恢复/ },
      { name: 'schema4.json', buffer: Buffer.from(JSON.stringify(schema4)),
        pattern: /只支持 dataSchemaVersion 1、2 或 3/ }
    ];
    const before = await rawSnapshot(page);
    for (const item of cases) {
      await page.locator('#full-restore-start').click();
      await page.locator('#full-restore-file').setInputFiles({
        name: item.name, mimeType: 'application/json', buffer: item.buffer
      });
      await waitText(page, '#full-restore-status', item.pattern);
      const statusText = await page.locator('#full-restore-status').textContent();
      assert.equal(/校验通过/.test(statusText), false, item.name + ': must not report validation pass');
      assert.equal(await page.locator('#full-restore-confirm').isDisabled(), true,
        item.name + ': confirm should be disabled');
      await page.locator('#full-restore-ack').check();
      assert.equal(await page.locator('#full-restore-confirm').isDisabled(), true,
        item.name + ': confirm should stay disabled after ack');
      assert.deepEqual(await rawSnapshot(page), before, item.name + ': storage must stay unchanged');
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(dialogs, []);
  } finally {
    await context.close();
  }
}

/* Scenario 3: another open tab blocks restore until it is closed. */
async function crossTabBlock(browser, assets) {
  const base = 'https://restore-cross-tab.study.test/';
  const { context, page, errors, dialogs } = await openContext(browser, base, assets);
  let second = null;
  try {
    await replaceSeed(page, { storage: ALLOWED, chapters: BOOKS, images: BOOK_IMAGES, collections: VIDEOS });
    const backup = await exportAndDownload(page);

    const secondErrors = [];
    const secondDialogs = [];
    second = await context.newPage();
    attachPageEvents(second, secondErrors, secondDialogs);
    await second.goto(base);
    await second.evaluate('siteReady');

    await replaceSeed(page, {
      storage: { ...CURRENT_STORAGE, ...CURRENT_LOCAL },
      chapters: CURRENT_BOOKS, images: CURRENT_IMAGES, collections: CURRENT_VIDEOS
    });
    await page.locator('#full-restore-start').click();
    await page.locator('#full-restore-file').setInputFiles({
      name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(backup.raw)
    });
    await waitText(page, '#full-restore-status', /校验通过/);
    await downloadPreRestoreBackup(page);
    await page.locator('#full-restore-ack').check();
    assert.equal(await page.locator('#full-restore-confirm').isDisabled(), false);

    const before = await rawSnapshot(page);
    await page.locator('#full-restore-confirm').click();
    await waitText(page, '#full-restore-status', /检测到其他.*标签页/, 10000);
    const blockedText = await page.locator('#full-restore-status').textContent();
    assert.match(blockedText, /恢复已中止/);
    assert.deepEqual(await rawSnapshot(page), before, 'storage must stay unchanged when another tab is open');
    assert.equal(await page.locator('#full-restore-confirm').isDisabled(), false,
      'confirm should become available again after closing the other tab');

    await second.close();
    second = null;

    await confirmAndReload(page, '#full-restore-confirm', '#full-restore-status');
    await assertRestoredMatches(page, backup.output, 'cross-tab');
    await assertEmptyRestoreLog(page, 'cross-tab');
    assert.deepEqual(errors, []);
    assert.deepEqual(dialogs, []);
    assert.deepEqual(secondErrors, []);
    assert.deepEqual(secondDialogs, []);
  } finally {
    if (second) await second.close().catch(() => {});
    await context.close();
  }
}

/* Scenario 4: interrupted restore lease gates the app; gate can finish restore; corrupt lease warns. */
async function interruptedGate(browser, assets) {
  const base = 'https://restore-gate.study.test/';
  const { context, page, errors, dialogs } = await openContext(browser, base, assets);
  try {
    await replaceSeed(page, { storage: ALLOWED, chapters: BOOKS, images: BOOK_IMAGES, collections: VIDEOS });
    const backup = await exportAndDownload(page);

    await page.evaluate(({ backupId, dataHash }) => {
      const iso = new Date().toISOString();
      localStorage.setItem('gx.sync.restore', JSON.stringify({
        version: 1, backupId: backupId, dataHash: dataHash, phase: 'writing',
        startedAt: iso, updatedAt: iso
      }));
    }, { backupId: backup.output.backupId, dataHash: backup.output.integrity.dataHash });

    await page.reload();
    await page.waitForSelector('#restore-gate', { state: 'visible', timeout: 10000 });
    assert.equal(await page.evaluate('window.__GX_RESTORE_BLOCKED__ === true'), true);
    const gateText = await page.locator('#restore-gate').innerText();
    assert.match(gateText, /检测到未完成的备份恢复/);
    const infoText = await page.locator('#restore-gate-info').innerText();
    assert.match(infoText, new RegExp('备份 ID：' + backup.output.backupId));

    const probe = await page.evaluate(() => {
      const before = localStorage.getItem('gx.msgs.__free');
      let directError = null;
      try { localStorage.setItem('gx.msgs.__free', '[]'); } catch (error) { directError = error && error.name; }
      const afterDirect = localStorage.getItem('gx.msgs.__free');
      const lsResult = LS.s('pref', '闸门中不应写入');
      const afterLs = localStorage.getItem('gx.pref');
      const ls2Result = LS2.s('profile', { version: 1 });
      return { before, directError, afterDirect, lsResult, afterLs, ls2Result };
    });
    assert.equal(probe.directError, 'GXRestoreBlocked');
    assert.equal(probe.afterDirect, probe.before);
    assert.equal(probe.lsResult, 0);
    assert.equal(probe.afterLs, JSON.stringify(ALLOWED['gx.pref']));
    assert.equal(probe.ls2Result, 0);

    await page.locator('#restore-gate-file').setInputFiles({
      name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(backup.raw)
    });
    await waitText(page, '#restore-gate-status', /校验通过/);
    assert.equal(await page.locator('#restore-gate-confirm').isDisabled(), false);

    await confirmAndReload(page, '#restore-gate-confirm', '#restore-gate-status');
    assert.equal(await page.locator('#restore-gate').count(), 0);
    assert.equal(await page.evaluate('window.__GX_RESTORE_BLOCKED__ === false'), true);
    assert.equal(await page.evaluate(() => localStorage.getItem('gx.sync.restore')), null);
    await assertRestoredMatches(page, backup.output, 'gate');
    await assertEmptyRestoreLog(page, 'gate');
    assert.deepEqual(errors, []);
    assert.deepEqual(dialogs, []);

    // Corrupt lease still opens the gate with an explicit warning and keeps writes blocked.
    await page.evaluate(() => localStorage.setItem('gx.sync.restore', 'bad-json'));
    await page.reload();
    await page.waitForSelector('#restore-gate', { state: 'visible', timeout: 10000 });
    assert.equal(await page.evaluate('window.__GX_RESTORE_BLOCKED__ === true'), true);
    assert.match(await page.locator('#restore-gate').innerText(), /检测到未完成的备份恢复/);
    assert.match(await page.locator('#restore-gate-info').innerText(), /恢复标记损坏或信息不完整/);
    const corruptProbe = await page.evaluate(() => {
      let directError = null;
      try { localStorage.setItem('gx.msgs.__free', '[]'); } catch (error) { directError = error && error.name; }
      return { directError, lsResult: LS.s('pref', 'x') };
    });
    assert.equal(corruptProbe.directError, 'GXRestoreBlocked');
    assert.equal(corruptProbe.lsResult, 0);
    assert.deepEqual(errors, []);
    assert.deepEqual(dialogs, []);
  } finally {
    await context.close();
  }
}

/* Scenario 5: empty current data should skip the pre-restore backup download. */
async function emptyPreBackup(browser, assets) {
  const base = 'https://restore-empty.study.test/';
  const { context, page, errors, dialogs } = await openContext(browser, base, assets);
  try {
    await replaceSeed(page, { storage: ALLOWED, chapters: BOOKS, images: BOOK_IMAGES, collections: VIDEOS });
    const backup = await exportAndDownload(page);
    await clearAllData(page);

    await page.locator('#full-restore-start').click();
    await page.locator('#full-restore-file').setInputFiles({
      name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(backup.raw)
    });
    await waitText(page, '#full-restore-status', /校验通过/);

    let emptyDownload = null;
    const downloadPromise = page.waitForEvent('download', { timeout: 2500 })
      .then(download => { emptyDownload = download; return download; })
      .catch(() => null);
    await page.locator('#full-restore-download').click();
    await page.waitForFunction(() => {
      const el = document.querySelector('#full-restore-status');
      const text = el ? el.textContent : '';
      return /无需下载|已发起当前数据备份下载|生成当前数据备份失败|疑似包含凭证/.test(text);
    }, null, { timeout: 10000 });
    const emptyDownloadResult = await downloadPromise;
    const statusText = await page.locator('#full-restore-status').textContent();
    assert.equal(/失败|错误|疑似包含凭证/.test(statusText), false,
      'empty pre-restore backup step must not report an error: ' + statusText);

    let skippedPreBackup = false;
    if (emptyDownloadResult) {
      assert.equal(await emptyDownloadResult.failure(), null);
      const raw = await fs.readFile(await emptyDownloadResult.path(), 'utf8');
      const output = JSON.parse(raw);
      validateExportFile(output, emptyDownloadResult.suggestedFilename(), raw);
      assert.deepEqual(output.data.localStorage || [], []);
      assert.deepEqual(output.data.bookChapters || [], []);
      assert.deepEqual(output.data.bookImages || [], []);
      assert.deepEqual(output.data.videoCollections || [], []);
    } else {
      assert.equal(emptyDownload, null);
      assert.match(statusText, /无需下载/);
      skippedPreBackup = true;
    }

    await page.locator('#full-restore-ack').check();
    assert.equal(await page.locator('#full-restore-confirm').isDisabled(), false,
      'confirm should be enabled after ack: ' + statusText);
    await confirmAndReload(page, '#full-restore-confirm', '#full-restore-status');
    await assertRestoredMatches(page, backup.output, 'empty');
    assert.equal(await page.evaluate(() => localStorage.getItem('gx.sync.restore')), null);
    await assertEmptyRestoreLog(page, 'empty');
    assert.deepEqual(errors, []);
    assert.deepEqual(dialogs, []);

    if (!skippedPreBackup) {
      assert.fail('空数据恢复没有跳过写前备份：状态为「' + statusText + '」，并下载了空备份；'
        + 'GXFullExport.collect() 在空库时仍返回 data.localStorage=[] 等空数组，'
        + 'Object.keys(snapshot.data).length 不为 0，导致 downloadPreRestoreBackup 的“无需下载”分支不可达');
    }
  } finally {
    await context.close();
  }
}

/* Scenario 6: data changes after pre-restore backup download -> confirm must be rejected until re-download. */
async function preBackupStale(browser, assets) {
  const base = 'https://restore-stale.study.test/';
  const { context, page, errors, dialogs } = await openContext(browser, base, assets);
  try {
    await replaceSeed(page, { storage: ALLOWED, chapters: BOOKS, images: BOOK_IMAGES, collections: VIDEOS });
    const backup = await exportAndDownload(page);
    await replaceSeed(page, {
      storage: { ...CURRENT_STORAGE, ...CURRENT_LOCAL },
      chapters: CURRENT_BOOKS, images: CURRENT_IMAGES, collections: CURRENT_VIDEOS
    });

    await page.locator('#full-restore-start').click();
    await page.locator('#full-restore-file').setInputFiles({
      name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(backup.raw)
    });
    await waitText(page, '#full-restore-status', /校验通过/);
    await downloadPreRestoreBackup(page);
    await page.locator('#full-restore-ack').check();
    assert.equal(await page.locator('#full-restore-confirm').isDisabled(), false);

    /* 下载写前备份后继续使用页面，改变一项白名单数据 */
    await page.evaluate(() => { localStorage.setItem('gx.pref', JSON.stringify('改动后的偏好')); });
    await page.locator('#full-restore-confirm').click();
    await waitText(page, '#full-restore-status', /发生了变化/);
    const afterStale = await page.evaluate(() => ({
      pref: localStorage.getItem('gx.pref'),
      curMsgs: localStorage.getItem('gx.msgs.cur.md'),
      ack: document.getElementById('full-restore-ack').checked,
      confirmDisabled: document.getElementById('full-restore-confirm').disabled
    }));
    assert.equal(JSON.parse(afterStale.pref), '改动后的偏好', 'stale confirm must not write backup');
    assert.ok(afterStale.curMsgs, 'stale confirm must leave current data untouched');
    assert.equal(afterStale.ack, false, 'ack should reset after stale pre-backup');
    assert.equal(afterStale.confirmDisabled, true, 'confirm should be disabled until re-download');

    /* 重新下载写前备份（包含改动后的偏好）后恢复成功 */
    const redownload = await downloadPreRestoreBackup(page);
    const preLocal = new Map(redownload.output.data.localStorage.map(row => [row.key, row.value]));
    assert.equal(preLocal.get('gx.pref'), '改动后的偏好', 're-downloaded pre-backup should include latest change');
    await page.locator('#full-restore-ack').check();
    await confirmAndReload(page, '#full-restore-confirm', '#full-restore-status');
    await assertRestoredMatches(page, backup.output, 'stale-redownload');
    assert.equal(await page.evaluate(() => localStorage.getItem('gx.sync.restore')), null);
    await assertEmptyRestoreLog(page, 'stale-redownload');
    assert.deepEqual(errors, []);
    assert.deepEqual(dialogs, []);
  } finally {
    await context.close();
  }
}

/* Scenario 7: backup without gx.cfg keeps the device's local config (including API key). */
async function backupWithoutCfg(browser, assets) {
  const base = 'https://restore-nocfg.study.test/';
  const { context, page, errors, dialogs } = await openContext(browser, base, assets);
  try {
    const noCfg = { ...ALLOWED };
    delete noCfg['gx.cfg'];
    await replaceSeed(page, { storage: noCfg, chapters: BOOKS, images: BOOK_IMAGES, collections: VIDEOS });
    const backup = await exportAndDownload(page);
    assert.equal(backup.output.data.localStorage.some(row => row.key === 'gx.cfg'), false,
      'fixture backup should not contain gx.cfg');

    await replaceSeed(page, {
      storage: { ...CURRENT_STORAGE, ...CURRENT_LOCAL },
      chapters: CURRENT_BOOKS, images: CURRENT_IMAGES, collections: CURRENT_VIDEOS
    });
    await page.locator('#full-restore-start').click();
    await page.locator('#full-restore-file').setInputFiles({
      name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(backup.raw)
    });
    await waitText(page, '#full-restore-status', /校验通过/);
    await downloadPreRestoreBackup(page);
    await page.locator('#full-restore-ack').check();
    await confirmAndReload(page, '#full-restore-confirm', '#full-restore-status');

    const snap = await rawSnapshot(page);
    const rawMap = new Map(snap.storage);
    const expectedRows = backup.output.data.localStorage;
    for (const row of expectedRows) {
      assert.ok(rawMap.has(row.key), 'nocfg: missing restored key ' + row.key);
      assert.deepEqual(JSON.parse(rawMap.get(row.key)), row.value, 'nocfg: value mismatch for ' + row.key);
    }
    const managed = await page.evaluate(
      keys => keys.filter(key => window.AIStudyBackupValidator.keyAllowed(key)), [...rawMap.keys()]);
    assert.deepEqual(managed.filter(key => key !== 'gx.cfg').sort(), expectedRows.map(row => row.key).filter(key => key !== 'gx.cfg').sort(),
      'nocfg: unexpected exported-whitelist keys remain');
    const cfg = JSON.parse(rawMap.get('gx.cfg'));
    assert.equal(cfg.prov, 'custom', 'nocfg: local cfg prov should be kept');
    assert.equal(cfg.model, 'before-model', 'nocfg: local cfg model should be kept');
    assert.equal(cfg.key, 'current-secret-key', 'nocfg: local API key should be kept');
    assert.equal(cfg.base, 'https://localhost/current', 'nocfg: local base should be kept');
    assert.deepEqual(cfg.extra, { connectionKey: 'current-nested-secret' });
    assert.equal(await page.evaluate(() => localStorage.getItem('gx.sync.restore')), null);
    await assertEmptyRestoreLog(page, 'nocfg');
    assert.deepEqual(errors, []);
    assert.deepEqual(dialogs, []);
  } finally {
    await context.close();
  }
}

(async () => {
  const assets = await loadAssets();
  const browser = await chromium.launch({ headless: true });
  try {
    const scenarios = [
      ['完整往返', roundTrip],
      ['拒绝坏备份', rejectBadBackups],
      ['跨标签页阻断', crossTabBlock],
      ['中断闸门与恢复模式', interruptedGate],
      ['无当前数据时跳过写前备份', emptyPreBackup],
      ['写前备份后数据变化需重新下载', preBackupStale],
      ['备份无 gx.cfg 时保留本机配置', backupWithoutCfg]
    ];
    let failed = 0;
    for (const [name, run] of scenarios) {
      try {
        await run(browser, assets);
        console.log('PASS ' + name);
      } catch (error) {
        failed++;
        console.error('FAIL ' + name);
        console.error(error);
      }
    }
    if (failed) process.exitCode = 1;
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
