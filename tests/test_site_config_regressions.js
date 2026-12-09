/* Run the app's import and chat handlers against a transactional IndexedDB
 * implementation. Recreating the page preserves the database and saved keys. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, VirtualConsole } = require('jsdom');
const { inlineLocalScripts } = require('./site-html');
const { IDBFactory } = require('fake-indexeddb');

const root = path.join(__dirname, '..');
const base = 'https://example.test/ai-study-buddy/';
const html = inlineLocalScripts(fs.readFileSync(path.join(root, 'index.html'), 'utf8')
  .replace(/<script src="https:[^"]+"><\/script>/g, ''));
const config = (edition, enabledPacks = []) => ({ edition, enabledPacks, proxyBaseUrl: '' });
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

async function boot(deployment, options = {}) {
  const { database = new IDBFactory(), storage = {}, extraFiles = () => null } = options;
  const errors = [], writes = [];
  const console = new VirtualConsole();
  console.on('jsdomError', err => errors.push(err));
  const { window: w } = new JSDOM(html, {
    url: base, runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: console,
    beforeParse(win) {
      win.indexedDB = database;
      win.TextDecoder = TextDecoder;
      for (const [key, value] of Object.entries(storage)) win.localStorage.setItem(key, value);
      const setItem = win.Storage.prototype.setItem;
      win.Storage.prototype.setItem = function (key, value) {
        writes.push(key);
        return setItem.call(this, key, value);
      };
      win.fetch = async (resource, init) => {
        const url = new URL(resource, base);
        if (url.origin === 'https://model.test') {
          const data = JSON.stringify({ choices: [{ delta: { content: '保留的群聊回复' } }] });
          return new Response('data: ' + data + '\n\ndata: [DONE]\n\n');
        }
        const name = decodeURIComponent(url.pathname.slice(new URL(base).pathname.length));
        if (name === 'site-config.json') {
          if (!deployment) return new Response(null, { status: 404 });
          if (deployment === 'invalid') return new Response('{');
          return new Response(JSON.stringify(deployment));
        }
        const file = path.join(root, name);
        const data = fs.existsSync(file) ? fs.readFileSync(file) : extraFiles(name);
        if (data === null) return new Response(null, { status: 404 });
        return new Response(init?.method === 'HEAD' ? null : data, {
          headers: { 'content-type': name.endsWith('.md') ? 'text/markdown' : 'application/json' }
        });
      };
    }
  });
  await w.eval('siteReady');
  return { w, database, writes, close() { w.close(); assert.deepEqual(errors, []); } };
}

function saveStorage(w) {
  return Object.fromEntries(Object.keys(w.localStorage).map(key => [key, w.localStorage.getItem(key)]));
}

function evaluate(w, code) {
  return JSON.parse(w.eval('JSON.stringify(' + code + ')'));
}

async function rows(w) {
  return JSON.parse(JSON.stringify(await w.eval('IDB.all()')));
}

async function importBook(w, file, text) {
  const input = w.document.getElementById('file');
  Object.defineProperty(input, 'files', { value: [{ name: file, text: async () => text }] });
  await input.onchange({ target: input });
}

async function until(test) {
  for (let i = 0; i < 200; i++) {
    if (await test()) return;
    await wait(10);
  }
  assert.fail('等待应用完成写入超时');
}

async function bookCollision() {
  const page = await boot(config('lite', ['__sample', '__origin']));
  const { w, database } = page;
  const filename = w.eval('ORIGIN.files[0]');
  const dir = w.eval('ORIGIN.dir');
  const publishedHeading = fs.readFileSync(path.join(root, dir, filename), 'utf8').split('\n')[0].trim();
  const draft = publishedHeading + '\n\n我的手改正文。\n\n## 我的附注\n\n这一段仅本机可见。';
  try {
    await importBook(w, filename, draft);
    assert.equal(w.eval('COURSE'), '__origin');
    const original = (await rows(w)).filter(c => c.file === filename);
    const [chapter] = original;
    assert.equal(chapter.title, publishedHeading.slice(2));
    w.eval('openCh(CH.find(c=>c.id===' + JSON.stringify(chapter.id) + '))');
    const progress = w.document.getElementById('prsel');
    progress.value = '2';
    progress.dispatchEvent(new w.Event('change'));
    w.eval('toggleCtx(' + JSON.stringify(chapter.id) + ')');
    w.eval(`MS.push({r:'user',c:'我关于这段手改正文的笔记',s:CURS});saveMs();
      addCards([{q:'同一节的闪卡',a:'答案'}]);
      addWrongs([{q:'同一节的错题',a:'订正',t:'概念'}],COURSE,CURS,'manual');`);
    const references = ['gx.sess.__origin', 'gx.ctx.__origin', 'gx.prog.__origin', 'gx.msgs.__origin', 'gx.cards'];
    const expected = references.map(key => w.localStorage.getItem(key));
    const notes = () => w.eval('window.exported="";dl=(_,text)=>{window.exported=text};$("exp2").click();window.exported');
    const expectedNote = notes();
    assert.match(expectedNote, /手改正文的笔记/);

    w.goView('store');
    const add = w.document.querySelector('[data-k="__origin"] .stadd');
    assert.ok(add);
    add.click();
    await until(() => w.eval('onShelf(ORIGIN_KEY)') && !add.disabled);
    const joined = await rows(w);
    assert.deepEqual(joined.filter(c => c.file === filename), original);
    assert.ok(joined.some(c => c.file === w.eval('ORIGIN.files[1]')));
    assert.deepEqual(references.map(key => w.localStorage.getItem(key)), expected);
    assert.equal(notes(), expectedNote);
    assert.match(w.eval('ctxText()'), /我的手改正文/);

    const other = await boot(config('lite', ['__sample', '__origin']), { database, storage: saveStorage(w) });
    try {
      assert.deepEqual(await Promise.all([
        w.eval('autoLoad(null,ORIGIN)'), other.w.eval('autoLoad(null,ORIGIN)')
      ]), [0, 0]);
      assert.deepEqual(await rows(other.w), joined);
      assert.equal(new Set(joined.map(c => c.id)).size, joined.length);
      assert.deepEqual(references.map(key => other.w.localStorage.getItem(key)), expected);
    } finally { other.close(); }
  } finally { page.close(); }
}

async function legacyCourseCollision() {
  const extraFiles = name => name.startsWith('book/线代/') ? '# 线上正文\n\n网课配套内容。' : null;
  const page = await boot(config('lite'));
  const file = page.w.eval('packByKey(LOCAL_KEY2).files[0]');
  try {
    await importBook(page.w, file, '# 本地线代学习笔记\n\n我自己的分册。');
    const stored = await rows(page.w);
    assert.equal(page.w.eval('COURSE'), file);
    page.w.eval('MS.push({r:"user",c:"旧独立课程的注释",s:CURS});saveMs();addCards([{q:"原课程闪卡"}]);');
    const saved = saveStorage(page.w);
    const other = await boot(config('full', ['__local2']), { database: page.database, storage: saved, extraFiles });
    try {
      other.w.goView('store');
      const add = other.w.document.querySelector('[data-k="__local2"] .stadd');
      add.click();
      await until(() => other.w.eval('onShelf(LOCAL_KEY2)') && !add.disabled);
      assert.ok(evaluate(other.w, 'visibleCourses().map(g=>g.k)').includes(file));
      assert.ok(evaluate(other.w, 'visibleCourses().map(g=>g.k)').includes('__local2'));
      other.w.switchCourse(file);
      assert.match(other.w.eval('MS[0].c'), /旧独立课程/);
      assert.equal(other.w.eval('cardList()[0].c'), file);
      assert.deepEqual((await rows(other.w)).filter(c => c.file === file), stored);
    } finally { other.close(); }
  } finally { page.close(); }
}

async function chatFallback() {
  const full = config('full');
  const first = await boot(full, { storage: {
    'gx.cfg': JSON.stringify({ base: 'https://model.test', model: 'mock-model', key: 'mock-key' })
  } });
  const { w, database } = first;
  let saved, roster, draft;
  try {
    w.goView('chat');
    for (const card of w.document.querySelectorAll('#csWho .lh-card')) {
      const selected = card.classList.contains('on');
      const wanted = ['爱弥斯', '柯西', '维里奈'].includes(card.querySelector('.lh-nm').textContent);
      if (selected && !wanted) card.click();
    }
    for (const card of w.document.querySelectorAll('#csWho .lh-card')) {
      if (['爱弥斯', '维里奈'].includes(card.querySelector('.lh-nm').textContent)) card.click();
    }
    w.document.getElementById('csName').value = '完整版群聊';
    w.document.getElementById('csStart').click();
    roster = evaluate(w, 'members()');
    assert.deepEqual(roster, ['cauchy', 'aemeath', 'verina']);
    w.document.getElementById('chatin').value = '原来的聊天内容';
    w.document.getElementById('chatsend').click();
    await until(() => w.eval('GCHAT.length===4&&!CHATBUSY'));
    const started = w.eval('CCUR');
    w.document.getElementById('chatnew').click();
    draft = w.eval('CCUR');
    w.switchChat(started);
    saved = saveStorage(w);
    assert.match(saved['gx.chat'], /保留的群聊回复/);
  } finally { first.close(); }

  const keys = Object.keys(saved).filter(key => /^gx\.chat(?:\.|$)/.test(key));
  for (const bad of [null, 'invalid', config('lite')]) {
    const lite = await boot(bad, { database, storage: saved });
    let liteStorage;
    try {
      assert.equal(lite.w.eval('LITE'), true);
      assert.deepEqual(evaluate(lite.w, 'members()'), ['cauchy']);
      assert.match(lite.w.document.getElementById('chatmw').textContent, /原来的聊天内容/);
      assert.equal(lite.writes.includes('gx.chat.sessions'), false);
      assert.equal(lite.writes.includes('gx.chat.members'), false);
      for (const key of keys) assert.equal(lite.w.localStorage.getItem(key), saved[key], key);
      lite.w.switchChat(draft);
      lite.w.document.getElementById('csStart').click();
      assert.equal(lite.w.eval('chatStarted()'), false);
      assert.equal(lite.w.localStorage.getItem('gx.chat.sessions'), saved['gx.chat.sessions']);
      lite.w.switchChat(JSON.parse(saved['gx.chat.cur']));
      liteStorage = saveStorage(lite.w);
    } finally { lite.close(); }
    const restored = await boot(full, { database, storage: liteStorage });
    try {
      assert.deepEqual(evaluate(restored.w, 'members()'), roster);
      for (const key of keys) assert.equal(restored.w.localStorage.getItem(key), saved[key], key);
    } finally { restored.close(); }
  }
}

(async () => {
  await bookCollision();
  await legacyCourseCollision();
  await chatFallback();
  console.log('通过：同名原文、章节 ID、课程关联和群聊内容均保留，重复加入与配置回退无破坏性写入');
})().catch(err => { console.error(err); process.exitCode = 1; });
