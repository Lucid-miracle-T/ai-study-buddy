/* Chromium integration test. Only static HTTP responses and failure injection
 * are controlled. All application writes use native IndexedDB and localStorage. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'));
const originalName = '自用讲义.md';
const originalText = '# 第一节\n\n原教材正文。\n\n## 第二节\n\n原教材的另一个章节。';
const newText = '# 第一节\n\n新教材正文。\n\n## 第二节\n\n新教材的另一个章节。';
const upload = (name, text = newText) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(text) });

async function setup(context, base) {
  const page = await context.newPage();
  const dialogs = [], errors = [];
  page.on('dialog', async dialog => {
    dialogs.push({ type: dialog.type(), message: dialog.message() });
    await dialog.dismiss();
  });
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.href === base) return route.fulfill({ contentType: 'text/html', body: html });
    if (url.href === new URL('site-config.json', base).href) {
      return route.fulfill({ json: { edition: 'lite', enabledPacks: [], proxyBaseUrl: '' } });
    }
    return route.abort();
  });
  await page.addInitScript(() => {
    localStorage.setItem('gxv2.profile', JSON.stringify({
      version: 1, id: 'lp-fixture', stage: 'university', grade: 'university_1',
      subject: 'math', course: 'calculus_integral', goal: 'sync', curriculum: 'university_math',
      createdAt: '2026-12-09T00:00:00.000Z', updatedAt: '2026-12-09T00:00:00.000Z'
    }));
    document.addEventListener('DOMContentLoaded', () => {
      const input = document.getElementById('file');
      const change = input.onchange;
      window.importsFinished = 0;
      input.onchange = async event => {
        try { await change.call(input, event); }
        finally { window.importsFinished++; }
      };
    });
  });
  await page.goto(base);
  await page.evaluate('siteReady');
  await page.reload();
  await page.evaluate('siteReady');
  await page.evaluate("goView('book')");
  return { page, dialogs, errors };
}

async function select(page, files) {
  const before = await page.evaluate('importsFinished');
  await page.locator('#file').setInputFiles(files);
  await page.waitForFunction(count => importsFinished > count, before);
}

function snapshot(page) {
  return page.evaluate(async () => ({
    books: await IDB.all(),
    /* 同步 revision / pending 标记在每次写入后都会变，不属于被测数据。 */
    storage: Object.fromEntries(Object.keys(localStorage)
      .filter(key => !key.startsWith('gx.sync.'))
      .map(key => [key, localStorage.getItem(key)])),
    course: COURSE,
    session: CURS,
    context: CTX,
    progress: PR,
    notes: MS,
    cards: cardList()
  }));
}

async function rejectImport(fixture, file, message, before) {
  const { page, dialogs, errors } = fixture;
  const start = dialogs.length;
  await select(page, file);
  assert.equal(dialogs.length, start + 1);
  assert.equal(dialogs[start].type, 'alert');
  assert.match(dialogs[start].message, message);
  assert.deepEqual(await snapshot(page), before);
  assert.deepEqual(errors, []);
}

async function collectOriginalData(page) {
  await select(page, upload(originalName, originalText));
  await page.evaluate(n => {
    const chapters = CH.filter(c => c.file === n);
    for (const chapter of chapters) {
      PR[chapter.id] = 2;
      toggleCtx(chapter.id);
    }
    saveCourseData();
    MS.push({ r: 'user', s: CURS, c: '老教材的课堂笔记' });
    saveMs();
    addCards([{ q: '原闪卡', a: '答案' }]);
    addWrongs([{ q: '原错题', a: '订正', t: '概念' }], COURSE, CURS, 'manual');
  }, originalName);
  const before = await snapshot(page);
  assert.equal(before.books.length, 2);
  assert.equal(before.context.length, 2);
  assert.equal(before.cards.length, 2);
  assert.equal(before.course, originalName);
  return before;
}

function injectWriteFault(page, { name, mode }) {
  return page.evaluate(({ name, mode }) => {
    const add = IDBObjectStore.prototype.add;
    let counter = 0, firstId;
    window.fault = {};
    IDBObjectStore.prototype.add = function (section, ...args) {
      if (this.name !== 'ch' || section.file !== name) return add.call(this, section, ...args);
      counter++;
      if (counter === 1) {
        firstId = section.id;
        const first = add.call(this, section, ...args);
        first.addEventListener('success', () => { window.fault.firstSucceeded = true; });
        return first;
      }
      // The second request hits a native IndexedDB constraint, or we abort
      // the native transaction after the first request was queued.
      if (mode === 'request-error') {
        const second = add.call(this, { ...section, id: firstId }, ...args);
        second.addEventListener('error', () => { window.fault.name = second.error.name; });
        return second;
      }
      if (mode === 'sync-error') throw new DOMException('模拟写入失败', 'DataCloneError');
      const second = add.call(this, section, ...args);
      this.transaction.abort();
      return second;
    };
    window.restoreAdd = () => { IDBObjectStore.prototype.add = add; };
  }, { name, mode });
}

async function verify(base, browser) {
  const context = await browser.newContext();
  try {
    const fixture = await setup(context, base);
    const { page, dialogs, errors } = fixture;
    let before = await collectOriginalData(page);
    assert.deepEqual(dialogs, []);

    // Same title and filename, different body. Repeating the exact file also
    // leaves the saved progress, notes, cards and selected session unchanged.
    await rejectImport(fixture, upload(originalName), /原教材已保留.*重命名/, before);
    await rejectImport(fixture, upload(originalName, originalText), /重命名/, before);
    await rejectImport(fixture, upload(originalName, '  \n '), /没有可导入的章节正文/, before);
    await rejectImport(fixture, upload('空标题.md', '# 标题\n\n## 另一个标题\n'), /没有可导入的章节正文/, before);
    await rejectImport(fixture, upload('未分章.txt', '没有标题的文本。'), /没有可导入的章节正文/, before);
    await rejectImport(fixture, upload('只有注释.md', '# 标题\n\n<!-- 仅有注释 -->'), /没有可导入的章节正文/, before);

    // Reproduce a key collision even when the existing row has a different
    // filename, as can happen with legacy or inconsistent stored data.
    await page.evaluate(() => IDB.addMissingFiles([{ file: '旧版文件.md', chapters: [{
      id: 'ID 冲突.md#0', file: '旧版文件.md', level: 1, title: '原章节', txt: '原正文'
    }] }]));
    before = await snapshot(page);
    await rejectImport(fixture, upload('ID 冲突.md'), /章节 ID 冲突.*重命名/, before);

    await page.evaluate(() => { window.JSZip = { loadAsync: () => Promise.reject(new Error('EPUB 解析失败')) }; });
    await rejectImport(fixture, upload('损坏的电子书.epub'), /EPUB 解析失败/, before);
    await page.evaluate(() => { window.JSZip.loadAsync = () => Promise.reject(null); });
    await rejectImport(fixture, upload('无错误详情.epub'), /导入失败.*未知错误/, before);

    for (const [mode, message] of [
      ['request-error', /导入失败/],
      ['sync-error', /模拟写入失败/],
      ['abort', /本地教材库事务已中止/]
    ]) {
      const name = mode + '.md';
      await injectWriteFault(page, { name, mode });
      await rejectImport(fixture, upload(name), message, before);
      if (mode === 'request-error') {
        assert.deepEqual(await page.evaluate('window.fault'), { firstSucceeded: true, name: 'ConstraintError' });
      }
      await page.evaluate('restoreAdd()');
    }
    await page.reload();
    await page.evaluate('siteReady');
    assert.deepEqual(await snapshot(page), before);

    const dialogsBeforeCancel = dialogs.length;
    const inputChanges = await page.evaluate('importsFinished');
    await page.evaluate(() => {
      document.getElementById('file').addEventListener('cancel', () => { window.pickerCancelled = true; }, { once: true });
    });
    const devtools = await context.newCDPSession(page);
    try {
      await devtools.send('Page.setInterceptFileChooserDialog', { enabled: true, cancel: true });
      await page.locator('#pickfile').click();
      await page.waitForFunction(() => window.pickerCancelled === true);
    } finally {
      await devtools.send('Page.setInterceptFileChooserDialog', { enabled: false });
      await devtools.detach();
    }
    assert.equal(await page.evaluate('importsFinished'), inputChanges);
    assert.equal(dialogs.length, dialogsBeforeCancel);
    assert.deepEqual(await snapshot(page), before);

    // Duplicate names are recognized before file reads. A different file in
    // the same selection remains a separate, successful import.
    const named = ['同批冲突.md', '同批冲突.md', '新教材.md'];
    await page.evaluate(() => {
      window.readNames = [];
      const text = File.prototype.text;
      File.prototype.text = function () { readNames.push(this.name); return text.call(this); };
    });
    await select(page, named.map(name => upload(name)));
    assert.deepEqual(await page.evaluate('readNames'), ['新教材.md']);
    assert.equal(dialogs.length, dialogsBeforeCancel + 1);
    assert.match(dialogs.at(-1).message, /同批冲突\.md.*重命名/);
    const added = await snapshot(page);
    assert.equal(added.course, '新教材.md');
    assert.deepEqual(added.books.filter(row => row.file === '新教材.md').map(row => row.id), ['新教材.md#0', '新教材.md#1']);
    assert.deepEqual(added.books.filter(row => row.file !== '新教材.md'), before.books);
    for (const key of ['prog.', 'sess.', 'msgs.'].map(prefix => 'gx.' + prefix + originalName).concat('gx.cards')) {
      assert.equal(added.storage[key], before.storage[key]);
    }
    const other = await setup(context, base);
    const competingName = '两个标签页.md';
    const variants = ['来自第一个标签页', '来自第二个标签页'];
    const dialogCount = dialogs.length;
    await Promise.all([
      select(page, upload(competingName, newText.replaceAll('新教材', variants[0]))),
      select(other.page, upload(competingName, newText.replaceAll('新教材', variants[1])))
    ]);
    const conflictDialogs = dialogs.slice(dialogCount).concat(other.dialogs);
    assert.equal(conflictDialogs.length, 1);
    assert.match(conflictDialogs[0].message, /原教材已保留.*重命名/);
    const afterRace = await snapshot(page);
    const chapters = afterRace.books.filter(row => row.file === competingName);
    assert.equal(chapters.length, 2);
    assert.ok(variants.some(version => chapters.every(chapter => chapter.txt.includes(version))));
    assert.deepEqual(afterRace.books.filter(row => row.file !== competingName), added.books);
    assert.deepEqual(errors, []);
    assert.deepEqual(other.errors, []);
    console.log('Chromium 手动导入数据安全通过 ' + new URL(base).pathname);
  } finally {
    await context.close();
  }
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.TEST_CHROMIUM_EXECUTABLE || undefined });
  try {
    for (const url of ['https://study.test/', 'https://study.test/ai-study-buddy/']) await verify(url, browser);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
