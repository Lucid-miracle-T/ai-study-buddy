/* Textbook image import + rendering in jsdom.
 * Uses a two-store IndexedDB fake (ch/img), a fake FileReader/Image for the
 * deterministic PNG fixture, and identity marked/DOMPurify stubs. */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');
const { readSite } = require('./site-html');
const withSite = require('./site-fixture');

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aH9QAAAAASUVORK5CYII=';

function makeStore(map) {
  const request = value => {
    const req = { result: value };
    queueMicrotask(() => { if (req.onsuccess) req.onsuccess(); });
    return req;
  };
  return {
    put(row) { map.set(row.id, row); return {}; },
    add(row) {
      if (map.has(row.id)) throw new Error('Duplicate IndexedDB key ' + row.id);
      map.set(row.id, row);
      return {};
    },
    get(id) { return request(map.get(id)); },
    getAll() { return request([...map.values()]); },
    delete(id) { map.delete(id); return {}; },
    clear() { map.clear(); return {}; },
    index() {
      return { getAll(file) { return request([...map.values()].filter(row => row.file === file)); } };
    },
    openCursor() {
      const rows = [...map.values()];
      let index = 0;
      const req = {};
      const step = () => {
        if (index >= rows.length) { req.result = null; if (req.onsuccess) req.onsuccess(); return; }
        const row = rows[index++];
        req.result = {
          value: row,
          delete() { map.delete(row.id); },
          continue() { queueMicrotask(step); }
        };
        if (req.onsuccess) req.onsuccess();
      };
      queueMicrotask(step);
      return req;
    }
  };
}

function installIDB(win) {
  const dbs = new Map();
  win.indexedDB = {
    open(name) {
      const req = {};
      setTimeout(() => {
        if (!dbs.has(name)) dbs.set(name, new Map());
        const stores = dbs.get(name);
        const db = {
          objectStoreNames: { contains: store => stores.has(store) },
          createObjectStore(store) {
            if (!stores.has(store)) stores.set(store, new Map());
            return makeStore(stores.get(store));
          },
          transaction(names) {
            const list = Array.isArray(names) ? names : [names];
            const tx = {};
            tx.objectStore = store => {
              if (!stores.has(store)) throw new Error('Missing store ' + store);
              return makeStore(stores.get(store));
            };
            void list;
            setTimeout(() => { if (tx.oncomplete) tx.oncomplete(); }, 0);
            return tx;
          }
        };
        req.result = db;
        if (req.onupgradeneeded) req.onupgradeneeded();
        if (req.onsuccess) req.onsuccess({ target: { result: db } });
      }, 0);
      return req;
    }
  };
}

(async () => {
  const out = [], errors = [], alerts = [];
  const ok = (condition, message) => {
    out.push((condition ? '✓ ' : '✗ ') + message);
    if (!condition) errors.push(message);
  };
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

  const vc = new VirtualConsole();
  vc.on('jsdomError', error => {
    const message = error.message || String(error);
    if (/Not implemented: navigation/.test(message)) return;
    errors.push('jsdomError: ' + message);
  });

  const dom = new JSDOM(readSite(), {
    url: 'https://x.test/', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      installIDB(win);
      win.confirm = () => true;
      win.alert = message => alerts.push(String(message));
      win.open = () => null;
      win.fetch = () => Promise.reject(new Error('测试不联网'));
      withSite(win, 'lite', []);
      win.localStorage.setItem('gxv2.profile', JSON.stringify({
        version: 1, id: 'lp-image', stage: 'university', grade: 'university_1',
        subject: 'math', course: 'calculus_integral', goal: 'sync', curriculum: 'university_math',
        createdAt: '2026-12-09T00:00:00.000Z', updatedAt: '2026-12-09T00:00:00.000Z'
      }));
      win.marked = { parse: source => source };
      win.DOMPurify = { sanitize: source => source };
      win.URL.createObjectURL = () => 'blob:x';
      win.URL.revokeObjectURL = () => {};
      win.FileReader = function () {
        const reader = this;
        reader.readAsDataURL = function (file) {
          setTimeout(() => {
            reader.result = file.__dataUrl || PNG;
            if (reader.onload) reader.onload();
          }, 0);
        };
      };
      win.Image = function () {
        const image = this;
        Object.defineProperty(image, 'src', {
          set() {
            setTimeout(() => {
              image.naturalWidth = 1;
              image.naturalHeight = 1;
              if (image.onload) image.onload();
            }, 0);
          }
        });
      };
      win.__imgFile = { name: 'fig.png', __dataUrl: PNG };
    }
  });
  const win = dom.window, doc = win.document;
  await wait(500);
  const ev = source => {
    try { return win.eval(source); }
    catch (error) { errors.push('eval: ' + error.message); return undefined; }
  };

  const source = '# 第一章 定积分\n\n![图一](images/fig.png)\n\n正文第一段。\n';
  await ev('addFile("book.md", ' + JSON.stringify(source) + ', [window.__imgFile])');
  await wait(80);
  ok(ev('CH.length') === 1, '导入一本教材');
  ok(ev('CH[0].txt.indexOf("![图一](images/fig.png)") >= 0'), '章节正文保留原始 Markdown 图片引用');

  const rows = await ev('IDB.imgForFile("book.md")');
  ok(Array.isArray(rows) && rows.length === 1, '图片写入 IndexedDB');
  ok(rows[0].source === 'images/fig.png', '图片按 source 关联');
  ok(rows[0].caption === '图一', '图片保留 alt 图注');
  ok(rows[0].chapterId === 'book.md#0', '图片关联到章节');
  const imageId = rows[0].id;

  ev('openCh(CH[0])');
  await wait(60);
  const figure = doc.querySelector('#rw .bookfig');
  ok(!!figure, '章节渲染出教材图容器');
  ok(!!figure && figure.querySelector('img').getAttribute('src') === PNG, '图片地址来自 IndexedDB');
  ok(!!figure && figure.querySelector('.bookcap').textContent === '图一', '图注显示在图片下方');

  ev('CTX=["book.md#0"]');
  const context = ev('ctxText()');
  ok(context.indexOf('【教材图索引】') >= 0, '提示词包含教材图索引');
  ok(context.indexOf(imageId) >= 0, '提示词包含可引用的图片 ID');

  ev('window.__box=document.createElement("div");window.__box.innerHTML=md("〔图:' + imageId + '〕");document.body.appendChild(window.__box)');
  await ev('hydrateBookImages(window.__box)');
  await wait(40);
  ok(!!doc.querySelector('.__box, body > div .figref img') || !!doc.querySelector('.figref img'),
    'AI 按 ID 引用后渲染成教材图卡片');

  ev('window.__box2=document.createElement("div");window.__box2.innerHTML=md("〔图:gx-img-missing-x〕");document.body.appendChild(window.__box2)');
  await ev('hydrateBookImages(window.__box2)');
  await wait(40);
  const missingRef = [...doc.querySelectorAll('.figref.off')].pop();
  ok(!!missingRef && /图未找到/.test(missingRef.textContent), '未知图片 ID 显示可见警告');

  const missingSource = '# 第二章\n\n![缺图](missing.png)\n\n正文。\n';
  await ev('addFile("book2.md", ' + JSON.stringify(missingSource) + ', [])');
  await wait(80);
  ok(alerts.some(message => /missing\.png/.test(message)), '缺图在导入时提示');
  ev('openCh(CH.filter(c=>c.id==="book2.md#0")[0])');
  await wait(60);
  ok(/图片未导入：missing\.png/.test(doc.querySelector('#rw').textContent), '缺图在正文中显示占位符');

  ev('window.__box3=document.createElement("div");window.__box3.innerHTML=md("![远程](https://x.test/a.png)",{imgFile:"book.md"});document.body.appendChild(window.__box3)');
  await ev('hydrateBookImages(window.__box3)');
  await wait(40);
  ok(/远程图片未载入/.test(doc.body.textContent), '远程图片不自动抓取，显示占位说明');

  ok(errors.length === 0, '无 jsdom 错误');
  console.log(out.join('\n'));
  if (errors.length) {
    console.error('\n--- 错误 ---\n' + errors.join('\n'));
    process.exitCode = 1;
  } else {
    console.log('\n全部通过');
  }
})();
