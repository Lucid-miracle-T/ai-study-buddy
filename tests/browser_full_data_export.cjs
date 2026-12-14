/* These tests use native Chromium storage and download events. */
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright-core');

const project = path.join(__dirname, '..');
const controls = {
  start: '#full-export-start',
  download: '#full-export-download',
  cancel: '#full-export-cancel',
  status: '#full-export-status',
  omissions: '#full-export-omissions',
  counts: '#full-export-counts'
};
const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aH9QAAAAASUVORK5CYII=';
const avatar = 'data:image/jpeg;base64,/9j/2Q==';
const course = '资料 中文/课 一.pdf';
const chapter = course + '#1';
const salt = '本地凭据保密';
const messages = [{ r: 'user', c: '怎么求导？', s: 's01', img: image },
  { r: 'a', c: '你能描述一下切线吗？', s: 's01' }];
const chat = [{ r: 'me', c: '群聊记录' }];
const evidenceFixture = {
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
const reviewFixture = {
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
const allowed = {
  'gx.course': course, 'gx.bkn': chapter, ['gx.bkn.' + course]: chapter,
  'gx.msgs': [{ r: 'user', c: '旧课堂' }], 'gx.msgs.__free': [{ r: 'user', c: '旧自由问答' }],
  ['gx.msgs.' + course]: messages,
  'gx.prog': { [chapter]: 1 }, ['gx.prog.' + course]: { [chapter]: 2 },
  'gx.ctx': [chapter], ['gx.ctx.' + course]: [chapter],
  'gx.cards': [{ id: 'w01', c: course, s: 's01', q: '错题', a: 'A', w: 1 },
    { id: 'f01', c: course, s: 's01', q: '闪卡', a: 'B' }],
  'gx.chat': chat, 'gx.chat.sessions': [{ id: 'g01', mem: ['cauchy', 'hidden'] }],
  'gx.chat.cur': 'g01', 'gx.chat.members': ['cauchy', 'hidden'],
  'gx.chat.migrated': 1, 'gx.chat.log.g01': chat,
  'gx.vpos.set': '__v_stm1', 'gx.vpos.lec': '1', 'gx.vpos.ctx': '__v_stm1#1',
  'gx.myps': { custom: { n: '我的导师', p: '请追问', nested: [{ api_key: salt, detail: '保留' }] } },
  'gx.pm': { custom: '多举例' }, 'gx.who': 'custom', 'gx.me': { name: '林', av: avatar },
  'gx.avatars': { custom: avatar }, 'gx.pref': '逐步提示', 'gx.meth.v2': '规则说明',
  'gx.meth': '旧规则', 'gx.mode': 'teach', 'gx.pace': 'mid', 'gx.qden': 'one',
  'gx.act': 'mid', 'gx.sendkey': 'ctrl', 'gx.fsz': '1', 'gx.syma': 1, 'gx.symt': 'base',
  'gx.tts': 0, 'gx.ttsrate': 1.1, 'gx.theme': 'dark', 'gx.stats': { i: 23, o: 14, days: {} },
  'gx.view': 'lesson', 'gx.guide.seen': 1, 'gx.hasbook': 1, 'gx.wfilter': 'all',
  ['gx.csel.' + course]: 's01', ['gx.sess.' + course]: [{ id: 's01', t: 123, ch: chapter, title: '导数' }],
  ['gx.cur.' + course]: 's01', 'gx.cfg': { prov: 'custom', model: 'fixture-model', key: salt,
    base: 'https://localhost/secret', extra: { connectionKey: 'nested-secret-marker' } },
  'gxv2.profile': { version: 1, id: 'lp-export', stage: 'university', grade: 'university_1',
    subject: 'math', course: 'calculus_integral', goal: 'sync', curriculum: 'university_math',
    createdAt: '2026-12-09T00:00:00.000Z', updatedAt: '2026-12-09T00:00:00.000Z' },
  'gxv2.evidence': { version: 1, items: [evidenceFixture] },
  'gxv2.review': { version: 1, items: [reviewFixture] }
};
const books = [
  { id: chapter, file: course, title: '一', txt: '第一节\n\n教材正文 🌱', level: 1 },
  { id: course + '#2', file: course, title: '二', txt: '第二节\n\n接续。', level: 2 }
];
const bookImages = [{
  id: 'gx-img-fixture-1', file: course, source: 'images/fig-1.png',
  chapterId: chapter, caption: '图 1', mime: 'image/png',
  width: 1, height: 1, data: image, createdAt: '2026-12-09T00:00:00.000Z'
}];
const inaccessibleBook = { id: '第1章 行列式.md#1', file: '第1章 行列式.md', title: '行列式',
  txt: '之前保存的教材包正文', level: 1 };
const videos = [{ id: '__v_stm1', builtin: true, ver: '1', title: '隐藏网课',
  url: 'https://example.test/learn', items: [{ t: '第二讲', st: 2 }, { t: '第一讲', st: 1, doc: '字幕' }] }];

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

async function setup(browser, base, withApp = true, initScript, autoDismissDialogs = false) {
  const [html, script] = await Promise.all([
    fs.readFile(path.join(project, 'index.html'), 'utf8'),
    fs.readFile(path.join(project, 'full-data-export.js'))
  ]);
  // Missing-store tests isolate the exporter from the app's own startup DB creation.
  const exportPage = withApp ? html : html.replace(/<script>\s*const P='gx\.';[\s\S]*?<\/script>/, '');
  const context = await browser.newContext({ acceptDownloads: true });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const dialogs = [];
  page.on('dialog', async dialog => {
    dialogs.push(dialog.message());
    if (autoDismissDialogs) await dialog.dismiss();
  });
  await context.route('**/*', route => {
    const url = route.request().url();
    if (url === base) return route.fulfill({ contentType: 'text/html;charset=utf-8', body: exportPage });
    if (url === new URL('full-data-export.js', base).href) {
      return route.fulfill({ contentType: 'text/javascript;charset=utf-8', body: script });
    }
    if (url === new URL('site-config.json', base).href) {
      return route.fulfill({ json: { edition: 'lite', enabledPacks: [], proxyBaseUrl: '' } });
    }
    return route.abort();
  });
  if (initScript) await page.addInitScript(initScript);
  await page.addInitScript(() => {
    if (!localStorage.getItem('gxv2.profile')) {
      localStorage.setItem('gxv2.profile', JSON.stringify({
        version: 1, id: 'lp-fixture', stage: 'university', grade: 'university_1',
        subject: 'math', course: 'calculus_integral', goal: 'sync', curriculum: 'university_math',
        createdAt: '2026-12-09T00:00:00.000Z', updatedAt: '2026-12-09T00:00:00.000Z'
      }));
    }
  });
  await page.goto(base);
  if (withApp) {
    await page.evaluate('siteReady');
    await page.evaluate("goView('set')");
  } else {
    await page.evaluate(selector => {
      // Show the production Settings markup without running unrelated app startup.
      let element = document.querySelector(selector);
      for (; element; element = element.parentElement) {
        if (getComputedStyle(element).display === 'none') element.style.display = 'block';
      }
    }, controls.start);
  }
  return { page, context, errors, dialogs };
}

async function seed(page, storage, chapters, collections, images) {
  await page.evaluate(async ({ storage, chapters, collections, images }) => {
    localStorage.clear();
    for (const [key, value] of Object.entries(storage)) {
      localStorage.setItem(key, JSON.stringify(value));
    }
    if (chapters !== undefined) {
      await new Promise((resolve, reject) => {
        const request = indexedDB.open('gxbook', 2);
        request.onupgradeneeded = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains('ch')) db.createObjectStore('ch', { keyPath: 'id' });
          if (!db.objectStoreNames.contains('img')) db.createObjectStore('img', { keyPath: 'id' });
        };
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction(['ch', 'img'], 'readwrite');
          tx.oncomplete = () => { db.close(); resolve(); };
          tx.onabort = () => { db.close(); reject(tx.error); };
          for (const row of chapters) tx.objectStore('ch').put(row);
          for (const row of (images || [])) tx.objectStore('img').put(row);
        };
      });
    }
    if (collections !== undefined) {
      await new Promise((resolve, reject) => {
        const request = indexedDB.open('gxvid');
        request.onupgradeneeded = () => request.result.createObjectStore('vid', { keyPath: 'id' });
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction('vid', 'readwrite');
          tx.oncomplete = () => { db.close(); resolve(); };
          tx.onabort = () => { db.close(); reject(tx.error); };
          for (const row of collections) tx.objectStore('vid').put(row);
        };
      });
    }
  }, { storage, chapters, collections, images });
}

async function rawSnapshot(page) {
  return page.evaluate(async () => {
    const databases = await indexedDB.databases();
    const read = (name, store) => new Promise((resolve, reject) => {
      const request = indexedDB.open(name);
      request.onsuccess = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(store)) { db.close(); resolve(null); return; }
        const tx = db.transaction(store, 'readonly');
        const record = tx.objectStore(store).getAll();
        tx.oncomplete = () => { db.close(); resolve(record.result); };
        tx.onabort = () => { db.close(); reject(tx.error); };
      };
      request.onerror = () => reject(request.error);
    });
    return {
      storage: Object.keys(localStorage).map(key => [key, localStorage.getItem(key)]),
      databases,
      book: databases.some(db => db.name === 'gxbook') ? await read('gxbook', 'ch') : null,
      bookImages: databases.some(db => db.name === 'gxbook') ? await read('gxbook', 'img') : null,
      video: databases.some(db => db.name === 'gxvid') ? await read('gxvid', 'vid') : null
    };
  });
}

async function expectStatus(page, expression) {
  await page.waitForFunction(({ selector, source }) => new RegExp(source).test(document.querySelector(selector).textContent),
    { selector: controls.status, source: expression.source });
}

async function downloaded(page) {
  const [event] = await Promise.all([page.waitForEvent('download'), page.locator(controls.download).click()]);
  assert.equal(await event.failure(), null);
  const raw = await fs.readFile(await event.path(), 'utf8');
  const output = JSON.parse(raw);
  assert.equal(output.app, 'ai-study-buddy');
  assert.equal(output.formatVersion, 2);
  assert.equal(output.dataSchemaVersion, 3);
  assert.match(output.backupId, /^[\da-f-]{36}$/);
  assert.equal(event.suggestedFilename(), 'ai-study-buddy-' + output.backupId + '.json');
  assert.equal(new Date(output.createdAt).toISOString(), output.createdAt);
  assert.equal(output.integrity.algorithm, 'SHA-256');
  assert.equal(output.integrity.canonicalization, 'recursive-key-sorted-json-v1');
  assert.equal(output.integrity.dataHash, hashCanonical(output.data));
  assert.equal(output.integrity.manifestHash, hashCanonical(manifestOf(output)));
  await expectStatus(page, /已发起 JSON 下载/);
  return { output, raw };
}

async function pathCase(browser, base) {
  const { page, context, errors } = await setup(browser, base);
  try {
    await seed(page, { ...allowed, 'gx.key': 'legacy-secret-marker',
      'gx.proxy': { url: 'https://proxy.test', invite: 'proxy-secret-marker' },
      'gx.unknown': 'unregistered-marker', 'gx.msgs.': 'invalid-prefix-marker', 'other.app': 42 },
    [...books, inaccessibleBook], videos, bookImages);
    assert.equal(await page.evaluate('LITE'), true);
    await page.evaluate('vLoad()');
    assert.equal(await page.evaluate("VS.some(set => set.id === '__v_stm1')"), false);
    assert.equal(await page.evaluate("storeCards().some(book => book.k === '__local2')"), false);
    const before = await rawSnapshot(page);
    await page.locator(controls.start).click();
    await expectStatus(page, /请核对数量/);
    assert.match(await page.locator(controls.counts).innerText(), /教材：2[\s\S]*附件：2[\s\S]*教材图片：1/);
    assert.match(await page.locator(controls.omissions).innerText(), /PDF\/EPUB 未持久化/);
    const { output, raw } = await downloaded(page);
    const local = Object.fromEntries(output.data.localStorage.map(({ key, value }) => [key, value]));
    assert.deepEqual(Object.keys(local).sort(), Object.keys(allowed).sort());
    assert.deepEqual(output.data.localStorage.map(row => row.key),
      before.storage.map(([key]) => key).filter(key => Object.hasOwn(allowed, key)));
    assert.deepEqual(local, { ...allowed, 'gx.cfg': { prov: 'custom', model: 'fixture-model' },
      'gx.myps': { custom: { n: '我的导师', p: '请追问', nested: [{ detail: '保留' }] } } });
    assert.deepEqual(output.data.bookChapters, before.book);
    assert.ok(output.data.bookChapters.some(row => row.id === inaccessibleBook.id));
    assert.deepEqual(output.data.bookImages, before.bookImages);
    assert.deepEqual(before.bookImages, bookImages);
    assert.deepEqual(output.data.videoCollections, videos);
    assert.deepEqual(Buffer.from(local['gx.msgs.' + course][0].img.split(',')[1], 'base64'),
      Buffer.from(image.split(',')[1], 'base64'));
    assert.deepEqual(output.integrity.counts, {
      books: 2, chapters: 3, studySessions: 1, messages: 5, wrongAnswers: 1, flashcards: 1,
      groupChats: 1, videoCollections: 1, attachments: 2, bookImages: 1,
      profile: 1, learningEvidence: 1, reviewItems: 1
    });
    assert.deepEqual(output.coverage.bookImages, { status: 'complete' });
    assert.deepEqual(output.coverage.localStorage,
      { status: 'complete', skippedKeys: 2, unknownKeys: ['gx.…sgs.', 'gx.…nown'], credentialKeys: 2, damagedRecords: 0 });
    for (const secret of [salt, 'legacy-secret-marker', 'proxy-secret-marker', 'nested-secret-marker',
      'unregistered-marker', 'invalid-prefix-marker', 'https://localhost/secret', 'https://proxy.test']) {
      assert.equal(raw.includes(secret), false);
    }
    const rejected = page.waitForEvent('dialog').then(async dialog => {
      const { type, message } = { type: dialog.type(), message: dialog.message() };
      await dialog.dismiss();
      assert.equal(type, 'alert');
      assert.match(message, /旧版恢复入口无法打开/);
    });
    await page.locator('#impf').setInputFiles({
      name: 'full-export.json', mimeType: 'application/json', buffer: Buffer.from(raw)
    });
    await rejected;
    assert.deepEqual(await rawSnapshot(page), before);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}

async function missingAndEmpty(browser) {
  const { page, context, errors } = await setup(browser, 'https://empty.study.test/', false);
  try {
    await seed(page, {}, [], undefined);
    const before = await rawSnapshot(page);
    await page.locator(controls.start).click();
    await expectStatus(page, /部分数据未能读取/);
    assert.match(await page.locator(controls.omissions).innerText(), /网课合集：原数据库不存在/);
    const { output } = await downloaded(page);
    assert.deepEqual(output.data, { localStorage: [], bookChapters: [], bookImages: [] });
    assert.deepEqual(output.coverage.videoCollections, { status: 'missing', reason: 'databaseMissing' });
    assert.deepEqual(output.coverage.bookImages, { status: 'complete' });
    assert.equal(output.integrity.counts.chapters, 0);
    assert.equal(output.integrity.counts.bookImages, 0);
    assert.equal(output.integrity.counts.videoCollections, null);
    assert.deepEqual(await rawSnapshot(page), before);
    await page.evaluate(() => new Promise((resolve, reject) => {
      const request = indexedDB.open('gxvid');
      request.onsuccess = () => { request.result.close(); resolve(); };
      request.onerror = () => reject(request.error);
    }));
    await page.locator(controls.start).click();
    await expectStatus(page, /部分数据未能读取/);
    const { output: noStore } = await downloaded(page);
    assert.deepEqual(noStore.coverage.videoCollections, { status: 'missing', reason: 'storeMissing' });
    assert.equal(Object.hasOwn(noStore.data, 'videoCollections'), false);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}

async function damagedAndLarge(browser) {
  const { page, context, errors } = await setup(browser, 'https://large.study.test/', false);
  try {
    const large = '自用讲义 🌱\n'.repeat(18000);
    const records = Array.from({ length: 12 }, (_, i) => ({
      id: 'large#' + String(i).padStart(2, '0'), file: 'large', txt: large + i
    }));
    await seed(page, { 'gx.msgs.__free': messages },
      [...records, { id: 'broken', file: 42 }, { id: 'bigint', file: 'large', txt: '不支持的数字', bad: 1n }],
      videos, [{ id: 'bad-img', file: 'large' }]);
    await page.evaluate(() => {
      localStorage.setItem('gx.stats', '{损坏');
      localStorage.setItem('gx.cards', '{"invalid":true}');
      localStorage.setItem('gxv2.evidence', JSON.stringify({ version: 2, items: [] }));
      localStorage.setItem('gxv2.review', JSON.stringify({ version: 1, items: Array.from({ length: 201 }, () => ({})) }));
    });
    const before = await rawSnapshot(page);
    await page.locator(controls.start).click();
    await expectStatus(page, /部分数据未能读取/);
    assert.match(await page.locator(controls.omissions).innerText(), /跳过 4 条损坏/);
    const { output, raw } = await downloaded(page);
    assert.ok(Buffer.byteLength(raw) > 2 * 1024 * 1024);
    assert.deepEqual(output.data.bookChapters, records);
    assert.equal(Object.hasOwn(output.data, 'bookImages'), false);
    assert.deepEqual(output.data.localStorage, [{ key: 'gx.msgs.__free', value: messages }]);
    assert.equal(output.coverage.bookChapters.damagedRecords, 2);
    assert.equal(output.coverage.bookImages.damagedRecords, 1);
    assert.equal(output.coverage.localStorage.damagedRecords, 4);
    assert.deepEqual(await rawSnapshot(page), before);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}

async function credentialAndQuota(browser) {
  const { page, context, errors } = await setup(browser, 'https://quota.study.test/', false);
  try {
    for (const storage of [
      { 'gx.cfg': { key: salt, extra: { connectionKey: 'nested-secret-marker' } },
        'gx.pref': '连接资料中附有 ' + salt },
      { 'gx.cfg': { extra: [{ connectionKey: 'nested-secret-marker' }] },
        'gx.pref': '课堂文本带有 nested-secret-marker' },
      { 'gx.pref': 'Bearer DEMO_TEST_TOKEN_ONLY' }
    ]) {
      await seed(page, storage, books, videos);
      const before = await rawSnapshot(page);
      await page.locator(controls.start).click();
      await expectStatus(page, /发现疑似凭证/);
      assert.equal(await page.locator(controls.download).isVisible(), false);
      await page.locator(controls.cancel).click();
      assert.equal(await page.locator(controls.status).isVisible(), false);
      assert.deepEqual(await rawSnapshot(page), before);
    }
    await seed(page, {}, [], []);
    const before = await rawSnapshot(page);
    await page.evaluate(() => {
      const transaction = IDBDatabase.prototype.transaction;
      IDBDatabase.prototype.transaction = function (...args) {
        if (this.name === 'gxvid' && args[1] === 'readonly') {
          throw new DOMException('Test read failure', 'QuotaExceededError');
        }
        return transaction.apply(this, args);
      };
      window.restoreTransaction = () => { IDBDatabase.prototype.transaction = transaction; };
    });
    await page.locator(controls.start).click();
    await expectStatus(page, /部分数据未能读取/);
    await page.evaluate('restoreTransaction()');
    assert.match(await page.locator(controls.omissions).innerText(), /网课合集：存储配额异常/);
    const { output } = await downloaded(page);
    assert.equal(Object.hasOwn(output.data, 'videoCollections'), false);
    assert.equal(output.coverage.videoCollections.reason, 'quotaExceeded');
    assert.deepEqual(await rawSnapshot(page), before);
    let downloads = 0;
    page.on('download', () => { downloads++; });
    await page.locator(controls.start).click();
    await expectStatus(page, /请核对数量/);
    await page.evaluate(() => {
      const OriginalBlob = window.Blob;
      window.Blob = function () { throw new DOMException('Fixture quota', 'QuotaExceededError'); };
      window.restoreBlob = () => { window.Blob = OriginalBlob; };
    });
    await page.locator(controls.download).click();
    await expectStatus(page, /未发起下载：存储配额异常/);
    assert.equal(downloads, 0);
    assert.deepEqual(await rawSnapshot(page), before);
    await page.evaluate('restoreBlob()');
    await downloaded(page);
    assert.equal(downloads, 1);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}

async function canonicalIntegrity(browser) {
  const { page, context, errors } = await setup(browser, 'https://canonical.study.test/');
  try {
    await seed(page, { 'gx.stats': { i: 1, o: 2, days: { '2026-11-29': 3 } } }, [], []);
    await page.locator(controls.start).click();
    await expectStatus(page, /请核对数量/);
    const first = (await downloaded(page)).output;
    const changedData = structuredClone(first);
    changedData.data.localStorage[0].value.i = 99;
    assert.notEqual(hashCanonical(changedData.data), first.integrity.dataHash);
    const changedCoverage = structuredClone(first);
    changedCoverage.coverage.localStorage.status = 'partial';
    assert.notEqual(hashCanonical(manifestOf(changedCoverage)), first.integrity.manifestHash);
    const changedCounts = structuredClone(first);
    changedCounts.integrity.counts.chapters = 99;
    assert.notEqual(hashCanonical(manifestOf(changedCounts)), first.integrity.manifestHash);
    const changedFormat = structuredClone(first);
    changedFormat.formatVersion = 999;
    assert.notEqual(hashCanonical(manifestOf(changedFormat)), first.integrity.manifestHash);

    await page.evaluate(() => LS.s('stats', { days: { '2026-11-29': 3 }, o: 2, i: 1 }));
    await page.locator(controls.start).click();
    await expectStatus(page, /请核对数量/);
    const reorderedObject = (await downloaded(page)).output;
    assert.equal(reorderedObject.integrity.dataHash, first.integrity.dataHash);

    await page.evaluate(() => LS.s('msgs.__free', [{ r: 'user', c: '一' }, { r: 'a', c: '二' }]));
    await page.locator(controls.start).click();
    await expectStatus(page, /请核对数量/);
    const orderedArray = (await downloaded(page)).output;
    await page.evaluate(() => LS.s('msgs.__free', [{ r: 'a', c: '二' }, { r: 'user', c: '一' }]));
    await page.locator(controls.start).click();
    await expectStatus(page, /请核对数量/);
    const reversedArray = (await downloaded(page)).output;
    assert.notEqual(orderedArray.integrity.dataHash, reversedArray.integrity.dataHash);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}

async function consistencyExpiry(browser) {
  const { page, context, errors } = await setup(browser, 'https://consistency.study.test/');
  try {
    const second = await context.newPage();
    await second.goto('https://consistency.study.test/');
    await second.evaluate('siteReady');
    await second.evaluate("goView('set')");
    const directRevision = await second.evaluate(() => {
      const before = GX_SYNC.snapshot().revision;
      localStorage.setItem('gx.audit.direct', JSON.stringify('direct write'));
      const afterSet = GX_SYNC.snapshot().revision;
      localStorage.removeItem('gx.audit.direct');
      const afterRemove = GX_SYNC.snapshot().revision;
      return { before, afterSet, afterRemove };
    });
    assert.notEqual(directRevision.before, directRevision.afterSet);
    assert.notEqual(directRevision.afterSet, directRevision.afterRemove);
    await seed(page, { 'gx.pref': 'before preview' }, [], []);
    await page.locator(controls.start).click();
    await expectStatus(page, /请核对数量/);
    const v2Sync = await second.evaluate(() => {
      const before = GX_SYNC.snapshot().revision;
      LS2.s('review', { version: 1, items: [] });
      return { before: before, after: GX_SYNC.snapshot().revision };
    });
    assert.notEqual(v2Sync.before, v2Sync.after);
    await second.evaluate(async () => {
      LS.s('pref', 'changed in another tab');
      await IDB.addMissingFiles([{ file: '并发教材.md', chapters: [{
        id: '并发教材.md#1', file: '并发教材.md', title: '新章节', txt: '另一标签页写入', level: 1
      }] }]);
    });
    let downloadedFile = false;
    const onDownload = () => { downloadedFile = true; };
    page.on('download', onDownload);
    await page.locator(controls.download).click();
    await expectStatus(page, /预览已经过期/);
    await page.waitForTimeout(100);
    page.off('download', onDownload);
    assert.equal(downloadedFile, false);
    assert.equal(await page.locator(controls.download).isVisible(), false);
    assert.deepEqual(errors, []);
    await second.close();
  } finally {
    await context.close();
  }
}

async function syncFailureModes(browser) {
  const blockPending = () => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.indexOf('gx.sync.pending.') === 0) throw new DOMException('fixture quota', 'QuotaExceededError');
      return original.call(this, key, value);
    };
  };
  const pending = await setup(browser, 'https://pending-failure.study.test/', true, blockPending, true);
  try {
    assert.equal(await pending.page.evaluate(() => LS.s('pref', 'must not be written')), 0);
    assert.equal(await pending.page.evaluate(() => localStorage.getItem('gx.pref')), null);
  } finally {
    await pending.context.close();
  }

  const idbPending = await setup(browser, 'https://idb-pending-failure.study.test/', true, blockPending, true);
  try {
    await assert.rejects(() => idbPending.page.evaluate(() => IDB.addMissingFiles([{ file: 'blocked.md', chapters: [{
      id: 'blocked.md#1', file: 'blocked.md', title: '阻止', txt: '不应写入', level: 1
    }] }])), /同步状态无法确认/);
    assert.deepEqual(await idbPending.page.evaluate(() => IDB.all()), []);
  } finally {
    await idbPending.context.close();
  }

  const blockRevision = () => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'gx.sync.rev') throw new DOMException('fixture quota', 'QuotaExceededError');
      return original.call(this, key, value);
    };
  };
  const revision = await setup(browser, 'https://revision-failure.study.test/', true, blockRevision, true);
  try {
    assert.equal(await revision.page.evaluate(() => LS.s('pref', 'written before revision failure')), 0);
    assert.equal(await revision.page.evaluate(() => localStorage.getItem('gx.pref')), '"written before revision failure"');
    assert.equal(await revision.page.evaluate(() => GX_SYNC.snapshot().failure), 'revision-write');
    await revision.page.locator(controls.start).click();
    await expectStatus(revision.page, /同步状态无法确认/);
    assert.equal(await revision.page.locator(controls.download).isVisible(), false);
  } finally {
    await revision.context.close();
  }

  const stale = await setup(browser, 'https://stale-pending.study.test/', true);
  try {
    await stale.page.evaluate(() => localStorage.setItem('gx.sync.pending.fixture', JSON.stringify({ at: Date.now() - 121000 })));
    const state = await stale.page.evaluate(() => GX_SYNC.snapshot());
    assert.equal(state.stalePending.length, 1);
    await stale.page.locator(controls.start).click();
    await expectStatus(stale.page, /同步状态无法确认/);
    assert.equal(await stale.page.locator(controls.download).isVisible(), false);
  } finally {
    await stale.context.close();
  }

  const clear = await setup(browser, 'https://clear-sync.study.test/', true);
  try {
    const afterClear = await clear.page.evaluate(() => {
      localStorage.setItem('gx.keep', JSON.stringify('删除的数据'));
      localStorage.setItem('gx.sync.pending.fixture', JSON.stringify({ at: Date.now() }));
      localStorage.clear();
      return {
        userData: localStorage.getItem('gx.keep'),
        pending: localStorage.getItem('gx.sync.pending.fixture'),
        revision: localStorage.getItem('gx.sync.rev')
      };
    });
    assert.equal(afterClear.userData, null);
    assert.ok(afterClear.pending);
    assert.ok(afterClear.revision);
  } finally {
    await clear.context.close();
  }

  const concurrent = await setup(browser, 'https://concurrent-markers.study.test/', true);
  try {
    const second = await concurrent.context.newPage();
    await second.goto('https://concurrent-markers.study.test/');
    await second.evaluate('siteReady');
    const firstWrite = concurrent.page.evaluate(() => GX_SYNC.writeAsync(() => new Promise(resolve => setTimeout(resolve, 160))));
    const secondWrite = second.evaluate(() => GX_SYNC.writeAsync(() => new Promise(resolve => setTimeout(resolve, 160))));
    await concurrent.page.waitForTimeout(25);
    const pendingKeys = await concurrent.page.evaluate(() => Object.keys(localStorage)
      .filter(key => key.indexOf('gx.sync.pending.') === 0));
    assert.ok(pendingKeys.length >= 2);
    await Promise.all([firstWrite, secondWrite]);
    await second.close();
  } finally {
    await concurrent.context.close();
  }
}

async function legacyMethodMigration(browser) {
  const init = () => {
    if (!localStorage.getItem('fixture.meth.seeded')) {
      localStorage.setItem('gx.meth', JSON.stringify('旧版教学规则'));
      localStorage.setItem('fixture.meth.seeded', '1');
    }
  };
  const first = await setup(browser, 'https://method.study.test/', true, init);
  try {
    const old = await first.page.evaluate(() => localStorage.getItem('gx.meth'));
    const archive = await first.page.evaluate(() => JSON.parse(localStorage.getItem('gx.meth.archive')));
    assert.equal(old, null);
    assert.equal(archive.length, 1);
    assert.deepEqual(archive[0].id, 'legacy-method-v1');
    assert.equal(archive[0].raw, JSON.stringify('旧版教学规则'));
    const exported = await (async () => {
      await first.page.locator(controls.start).click();
      await expectStatus(first.page, /请核对数量/);
      return downloaded(first.page);
    })();
    assert.deepEqual(exported.output.data.localStorage.find(row => row.key === 'gx.meth.archive').value, archive);
    await first.page.reload();
    await first.page.evaluate('siteReady');
    const afterReload = await first.page.evaluate(() => JSON.parse(localStorage.getItem('gx.meth.archive')));
    assert.deepEqual(afterReload, archive);
    await first.page.evaluate(() => localStorage.setItem('gx.meth', JSON.stringify('后来出现的旧规则')));
    await first.page.reload();
    await first.page.evaluate('siteReady');
    assert.equal(await first.page.evaluate(() => localStorage.getItem('gx.meth')), JSON.stringify('后来出现的旧规则'));
    assert.deepEqual(await first.page.evaluate(() => JSON.parse(localStorage.getItem('gx.meth.archive'))), archive);
  } finally {
    await first.context.close();
  }

  const failing = await setup(browser, 'https://method-failure.study.test/', true, () => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'gx.meth.archive') throw new DOMException('fixture quota', 'QuotaExceededError');
      return original.call(this, key, value);
    };
    window.restoreFixtureStorage = () => { Storage.prototype.setItem = original; };
    localStorage.setItem('gx.meth', JSON.stringify('必须保留的旧规则'));
  }, true);
  try {
    assert.equal(await failing.page.evaluate(() => localStorage.getItem('gx.meth')), JSON.stringify('必须保留的旧规则'));
    assert.equal(await failing.page.evaluate(() => localStorage.getItem('gx.meth.archive')), null);
    await failing.page.evaluate('restoreFixtureStorage()');
    assert.deepEqual(failing.errors, []);
  } finally {
    await failing.context.close();
  }

  const oldMessages = await setup(browser, 'https://messages-migration.study.test/', true, () => {
    if (!localStorage.getItem('fixture.msgs.seeded')) {
      localStorage.setItem('gx.msgs', JSON.stringify([{ r: 'user', c: '旧消息' }]));
      localStorage.setItem('fixture.msgs.seeded', '1');
    }
  });
  try {
    assert.equal(await oldMessages.page.evaluate(() => localStorage.getItem('gx.msgs')), null);
    assert.deepEqual(await oldMessages.page.evaluate(() => JSON.parse(localStorage.getItem('gx.msgs.__free'))),
      [{ r: 'user', c: '旧消息' }]);
  } finally {
    await oldMessages.context.close();
  }

  const failedMessages = await setup(browser, 'https://messages-failure.study.test/', true, () => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'gx.msgs.__free') throw new DOMException('fixture quota', 'QuotaExceededError');
      return original.call(this, key, value);
    };
    window.restoreFixtureStorage = () => { Storage.prototype.setItem = original; };
    localStorage.setItem('gx.msgs', JSON.stringify([{ r: 'user', c: '必须保留的旧消息' }]));
  }, true);
  try {
    assert.equal(await failedMessages.page.evaluate(() => localStorage.getItem('gx.msgs')),
      JSON.stringify([{ r: 'user', c: '必须保留的旧消息' }]));
    assert.equal(await failedMessages.page.evaluate(() => localStorage.getItem('gx.msgs.__free')), null);
    await failedMessages.page.evaluate('restoreFixtureStorage()');
  } finally {
    await failedMessages.context.close();
  }
}

(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    await pathCase(browser, 'https://study.test/');
    console.log('PASS Chromium root: whitelist, legacy, hidden content, attachment bytes, SHA-256, no writes');
    await pathCase(browser, 'https://study.test/ai-study-buddy/');
    console.log('PASS Chromium subpath: whitelist, legacy, hidden content, attachment bytes, SHA-256, no writes');
    await missingAndEmpty(browser);
    console.log('PASS Chromium empty versus missing store/database; missing DB stays absent');
    await damagedAndLarge(browser);
    console.log('PASS Chromium damaged local/DB records and large UTF-8 export');
    await credentialAndQuota(browser);
    console.log('PASS Chromium credential warning/cancel, quota read/download failures and retry');
    await canonicalIntegrity(browser);
    console.log('PASS Chromium canonical JSON and data/manifest hash invalidation');
    await consistencyExpiry(browser);
    console.log('PASS Chromium second-tab localStorage/IndexedDB writes expire the preview without a download');
    await syncFailureModes(browser);
    console.log('PASS Chromium marker failure, revision failure, stale pending and concurrent markers fail closed');
    await legacyMethodMigration(browser);
    console.log('PASS Chromium gx.meth archive migration, retry safety and idempotence');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
