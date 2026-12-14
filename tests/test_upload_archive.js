/* 阶段 9.2c：聊天上传图归档到教材图库（jsdom 集成）。
 * 复用 test_book_image_import.js 的两仓库 IDB fake 与 PNG fixture。 */
const { JSDOM, VirtualConsole } = require('jsdom');
const { readSite } = require('./site-html');
const withSite = require('./site-fixture');

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aH9QAAAAASUVORK5CYII=';
const PNG2 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+bH9QAAAAASUVORK5CYII=';
const PNG3 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+cH9QAAAAASUVORK5CYII=';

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
  let promptValue = '题图一';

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
      win.prompt = () => promptValue;
      win.open = () => null;
      win.fetch = () => Promise.reject(new Error('测试不联网'));
      withSite(win, 'lite', []);
      win.localStorage.setItem('gxv2.profile', JSON.stringify({
        version: 1, id: 'lp-upload', stage: 'university', grade: 'university_1',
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
    catch (error) {
      errors.push('eval: ' + error.message);
      return undefined;
    }
  };

  const source = '# 第一章 定积分\n\n正文第一段。\n';
  await ev('addFile("book.md", ' + JSON.stringify(source) + ', [])');
  await wait(80);
  ok(ev('CH.length') === 1, '导入一本教材');
  ev('curCh="book.md#0"; CTX=["book.md#0"]; openCh(CH[0])');
  await wait(40);

  // 1) 待发送缩略图上的「存入图库」
  ev('PEND=' + JSON.stringify(PNG) + '; PEND_NAME="题目"; imgThumb()');
  const pendingBtn = doc.querySelector('#pendimg button.saveimg');
  ok(!!pendingBtn, '待发送缩略图旁有「存入图库」按钮');
  pendingBtn.click();
  await wait(180);
  let rows = await ev('IDB.imgForFile("book.md")');
  ok(Array.isArray(rows) && rows.length === 1, '上传图写入 gxbook.img');
  ok(rows[0].source.indexOf('upload:') === 0, 'source 使用 upload:<hash>');
  ok(rows[0].caption === '题图一', '图注写入记录');
  ok(rows[0].chapterId === 'book.md#0', '当前章节绑定到 chapterId');
  const uploadedId = rows[0].id;
  const ctx = ev('ctxText()');
  ok(ctx.indexOf('【教材图索引】') >= 0 && ctx.indexOf(uploadedId) >= 0 && ctx.indexOf('题图一') >= 0,
    '上传图进入 AI 教材图索引');

  ev('window.__ub=document.createElement("div");window.__ub.className="__ub";window.__ub.innerHTML=md("〔图:' + uploadedId + '〕");document.body.appendChild(window.__ub)');
  await ev('hydrateBookImages(window.__ub)');
  await wait(60);
  ok(!!doc.querySelector('.__ub .figref img'), 'AI 按 ID 引用后可渲染上传图');

  // 2) 同图重复存入不新增
  promptValue = '题图二';
  await ev('archiveUploadImage(' + JSON.stringify(PNG) + ', "题目")');
  rows = await ev('IDB.imgForFile("book.md")');
  ok(rows.length === 1, '同一教材同一张图按内容 hash 去重');

  // 3) 图注为空拒绝
  promptValue = '   ';
  await ev('archiveUploadImage(' + JSON.stringify(PNG2) + ', "题目")');
  rows = await ev('IDB.imgForFile("book.md")');
  ok(rows.length === 1, '图注为空时不写入');

  // 4) 已发送消息图片上的「存入图库」
  promptValue = '题图二';
  ev('addMsg("user","看图",0,' + JSON.stringify(PNG2) + ')');
  const sentBtn = doc.querySelector('#mw .qimg .qimg-save');
  ok(!!sentBtn, '已发送消息的图片下方有「存入图库」按钮');
  sentBtn.click();
  await wait(180);
  rows = await ev('IDB.imgForFile("book.md")');
  ok(rows.length === 2, '已发送消息的图也能归档');
  ok(rows.some(r => r.caption === '题图二'), '第二张图的图注写入');

  // 5) 全库总量上限（跨教材）由 IDB.imgTotalBytes 提供
  await ev('window.__origTotal=IDB.imgTotalBytes; IDB.imgTotalBytes=function(){return Promise.resolve(BookImages.MAX_TOTAL_BYTES-10)}');
  promptValue = '题图三';
  await ev('archiveUploadImage(' + JSON.stringify(PNG3) + ', "题目")');
  rows = await ev('IDB.imgForFile("book.md")');
  ok(rows.length === 2 && /全部教材图片已到 20MB 上限/.test(doc.body.textContent),
    '全库总量超过 20MB 时拒绝写入');
  await ev('IDB.imgTotalBytes=window.__origTotal');

  // 6) 没有当前教材时拒绝并提示
  promptValue = '题图三';
  ev('curCh=null; CTX=[]');
  const beforeNoTarget = (await ev('IDB.imgForFile("book.md")')).length;
  await ev('archiveUploadImage(' + JSON.stringify(PNG) + ', "题目")');
  rows = await ev('IDB.imgForFile("book.md")');
  ok(rows.length === beforeNoTarget && /先打开一本教材/.test(doc.body.textContent),
    '没有当前教材时提示并拒绝写入');

  ok(errors.length === 0, '无 jsdom 错误');
  console.log(out.join('\n'));
  if (errors.length) {
    console.error('\n--- 错误 ---\n' + errors.join('\n'));
    process.exitCode = 1;
  } else {
    console.log('\n全部通过');
  }
})();
