/* Chromium smoke test for the textbook image library:
 * import md + png -> IndexedDB -> chapter figure -> AI figure reference ->
 * missing/remote placeholders -> 360px layout. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');

const root = path.join(__dirname, '..');
const base = 'https://study.test/index.html';
const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aH9QAAAAASUVORK5CYII=';
const PNG = 'data:image/png;base64,' + PNG_BASE64;
const BOOK = '# 第一章 定积分\n\n![图一](images/fig.png)\n\n正文第一段。\n';
let activeBrowser = null;

async function main() {
  const browser = activeBrowser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('dialog', dialog => dialog.dismiss().catch(() => {}));

  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.href === base) {
      return route.fulfill({ contentType: 'text/html;charset=utf-8', body: fs.readFileSync(path.join(root, 'index.html'), 'utf8') });
    }
    const name = decodeURIComponent(url.pathname).replace(/^\//, '');
    if (name === 'site-config.json') {
      return route.fulfill({ json: { edition: 'lite', enabledPacks: [], proxyBaseUrl: '' } });
    }
    const file = path.join(root, name);
    if (name.endsWith('.js') && fs.existsSync(file)) {
      return route.fulfill({ contentType: 'text/javascript;charset=utf-8', body: fs.readFileSync(file, 'utf8') });
    }
    return route.abort();
  });

  await page.addInitScript(({ profile, png }) => {
    localStorage.setItem('gxv2.profile', JSON.stringify(profile));
    window.marked = { parse: source => source };
    window.DOMPurify = { sanitize: source => source };
    window.__bookImageFixture = png;
  }, {
    png: PNG,
    profile: {
      version: 1, id: 'lp-browser-image', stage: 'university', grade: 'university_1',
      subject: 'math', course: 'calculus_integral', goal: 'sync', curriculum: 'university_math',
      createdAt: '2026-12-09T00:00:00.000Z', updatedAt: '2026-12-09T00:00:00.000Z'
    }
  });

  await page.goto(base);
  await page.evaluate('siteReady');
  await page.evaluate(() => {
    ['launch', 'notstarted'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.hidden = true;
    });
    goView('lesson');
  });

  await page.locator('#file').setInputFiles([
    { name: 'book.md', mimeType: 'text/markdown', buffer: Buffer.from(BOOK) },
    { name: 'fig.png', mimeType: 'image/png', buffer: Buffer.from(PNG_BASE64, 'base64') }
  ]);
  await page.waitForFunction(() => typeof CH !== 'undefined' && CH.some(c => c.file === 'book.md'));

  const rows = await page.evaluate(() => IDB.imgForFile('book.md'));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].source, 'images/fig.png');
  assert.equal(rows[0].caption, '图一');
  assert.equal(rows[0].chapterId, 'book.md#0');
  const imageId = rows[0].id;

  const originalText = await page.evaluate(() => CH.find(c => c.file === 'book.md').txt);
  assert.match(originalText, /!\[图一\]\(images\/fig\.png\)/);

  await page.evaluate(() => {
    const chapter = CH.find(c => c.file === 'book.md');
    goView('lesson');
    openCh(chapter);
  });
  await page.waitForSelector('#rw .bookfig img', { state: 'attached' });
  const rendered = await page.evaluate(() => ({
    src: document.querySelector('#rw .bookfig img').getAttribute('src'),
    caption: document.querySelector('#rw .bookcap').textContent
  }));
  assert.equal(rendered.src, PNG);
  assert.equal(rendered.caption, '图一');

  const contextText = await page.evaluate(id => {
    CTX = ['book.md#0'];
    return { text: ctxText(), id: id };
  }, imageId);
  assert.match(contextText.text, /【教材图索引】/);
  assert.ok(contextText.text.includes(contextText.id));

  await page.evaluate(id => {
    window.__box = document.createElement('div');
    window.__box.className = '__box';
    window.__box.innerHTML = md('〔图:' + id + '〕');
    document.body.appendChild(window.__box);
    return hydrateBookImages(window.__box);
  }, imageId);
  await page.waitForSelector('.__box .figref img', { state: 'attached' });
  assert.equal(await page.evaluate(() => document.querySelector('.__box .figcap').textContent), '图一');

  await page.evaluate(() => {
    window.__missingRef = document.createElement('div');
    window.__missingRef.className = '__missingRef';
    window.__missingRef.innerHTML = md('〔图:gx-img-does-not-exist〕');
    document.body.appendChild(window.__missingRef);
    return hydrateBookImages(window.__missingRef);
  });
  await page.waitForSelector('.__missingRef .figref.off', { state: 'attached' });
  assert.match(await page.locator('.__missingRef .figref.off').innerText(), /图未找到/);

  await page.evaluate(() => addFile('missing.md', '# 第二章\n\n![缺图](missing.png)\n\n正文。\n', []));
  await page.evaluate(() => openCh(CH.find(c => c.file === 'missing.md')));
  await page.waitForSelector('#rw .bookimg-missing', { state: 'attached' });
  assert.match(await page.locator('#rw .bookimg-missing').last().innerText(), /missing\.png/);

  await page.evaluate(() => {
    window.__remote = document.createElement('div');
    window.__remote.className = '__remote';
    window.__remote.innerHTML = md('![远程](https://example.test/a.png)', { imgFile: 'book.md' });
    document.body.appendChild(window.__remote);
    return hydrateBookImages(window.__remote);
  });
  await page.waitForSelector('.__remote .bookimg-missing', { state: 'attached' });
  assert.match(await page.locator('.__remote .bookimg-missing').innerText(), /远程图片未载入/);

  await page.setViewportSize({ width: 360, height: 800 });
  await page.evaluate(() => openCh(CH.find(c => c.file === 'book.md')));
  await page.waitForSelector('#rw .bookfig img', { state: 'attached' });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(overflow <= 1, '360px 页面不应横向溢出，实际 ' + overflow);

  assert.deepEqual(errors, []);
  console.log('PASS Chromium textbook images: import, IndexedDB, chapter figure, AI reference, missing/remote, 360px');
  await context.close();
  await browser.close();
  activeBrowser = null;
}

main().catch(async error => {
  console.error(error);
  if (activeBrowser) await activeBrowser.close().catch(() => {});
  process.exitCode = 1;
});
