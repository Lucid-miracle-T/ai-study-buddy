/* 配置、实际发布资源及两种 URL 布局的端到端页面回归。 */
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');
const requests = require('./idb-request-fixture');

const SRC = () => fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const HTML = () => SRC().replace(/<script src="https:[^"]+"><\/script>/g, '');

function installIDB(win) {
  const m = new Map();
  win.indexedDB = {
    open(n) {
      if (!m.has(n)) m.set(n, new Map());
      const s = m.get(n); const r = {};
      const db = {
        objectStoreNames: { contains: () => true }, createObjectStore() { return {} },
        transaction() {
          const os = {
            put: o => { s.set(o.id, o); return {} }, getAll: () => requests.getAll(s),
            add: o => requests.add(s, o),
            delete: id => { s.delete(id); return {} }, clear: () => { s.clear(); return {} }
          };
          const t = { objectStore: () => os };
          setTimeout(() => { if (t.oncomplete) t.oncomplete(); }, 0); return t;
        }
      };
      setTimeout(() => { r.result = db; if (r.onsuccess) r.onsuccess({ target: { result: db } }); }, 0);
      return r;
    }
  };
}

const ROOT = path.resolve(__dirname, '..');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(predicate) {
  for (let i = 0; i < 250; i++) {
    if (predicate()) return;
    await wait(20);
  }
  assert.fail('页面未在预期时间内就绪');
}
async function scenario(base, options, verify) {
  const requests = [], errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', err => errors.push(err.message));
  const dom = new JSDOM(HTML(), {
    url: base, runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      installIDB(win);
      for (const [k,v] of Object.entries(options.storage || {})) win.localStorage.setItem(k,JSON.stringify(v));
      win.fetch = async (raw, opts) => {
        const url = new URL(raw, win.document.baseURI);
        assert.equal(url.origin,new URL(base).origin);
        assert.ok(url.pathname.startsWith(new URL(base).pathname),'资源越过部署前缀');
        const name = decodeURIComponent(url.pathname.slice(new URL(base).pathname.length));
        requests.push(name);
        if (name==='site-config.json' && Object.hasOwn(options,'config')) {
          if (options.config==='timeout') return new Promise(()=>{});
          if (options.config===null) return new Response(null,{status:404});
          return new Response(options.config==='bad-json'?'{':JSON.stringify(options.config));
        }
        if (options.reply) {
          const reply=options.reply(name, opts);
          if (reply) return reply;
        }
        const file=path.join(ROOT,name);
        if (!fs.existsSync(file)) return new Response(null,{status:404});
        const headers={'content-type':name.endsWith('.md')?'text/markdown':'application/json'};
        return new Response(opts?.method==='HEAD'?null:fs.readFileSync(file),{headers});
      };
    }
  });
  const w=dom.window, ev=code=>w.eval(code), doc=w.document;
  try {
    await ev('siteReady');
    assert.ok(doc.querySelector('#stabs .stab') && doc.querySelector('#stkbar .stkc'));
    await verify({ev,doc,requests,w});
    assert.deepEqual(errors,[]);
  } finally { w.close(); }
}
const config=(edition,enabledPacks,proxyBaseUrl='')=>({edition,enabledPacks,proxyBaseUrl});
async function checkDefault({ev,doc,requests}) {
  await until(()=>ev('onShelf("__sample")'));
  assert.equal(ev('LITE'),true);
  assert.equal(ev('pKeys().join(",")'),'cauchy,leibniz,newton');
  assert.equal(ev('rRank({aemeath:9,cauchy:1}).join(",")'),'cauchy');
  assert.equal(ev('storeCards().map(b=>b.k).sort().join(",")'),'__origin,__sample');
  assert.equal(ev('visibleCourses().map(g=>g.k).join(",")'),'__sample');
  assert.equal(ev('VS.length'),0);
  for(const id of ['reload','ldg','ldl','ldc'])assert.equal(doc.getElementById(id).style.display,'none');
  for(const id of ['ldfree','dlfree','pickfile','vimp'])assert.notEqual(doc.getElementById(id).style.display,'none');
  assert.equal(doc.querySelector('[data-v="vid"]').style.display,'none');
  assert.equal(requests.some(n=>n.startsWith('video/')||/^book\/(?!示例\/)/.test(n)),false);
  assert.equal(doc.getElementById('storeProblems').hidden,true);
}
(async()=>{
  const pages='https://lucid-miracle-t.github.io/ai-study-buddy/', root='https://aistudybuddy.cn/';
  for (const base of [pages,root]) {
    await scenario(base,{},checkDefault);
    await scenario(base,{config:null},checkDefault);
    await scenario(base,{config:config('full',[])},async({ev,doc,requests})=>{
      assert.equal(ev('LITE'),false);
      assert.equal(ev('pKeys().length'),8);
      assert.equal(ev('rRank({aemeath:9,cauchy:1})[0]'),'aemeath');
      assert.equal(ev('storeCards().length+visibleCourses().length'),0);
      assert.deepEqual(requests,['site-config.json']);
      assert.equal(await ev('autoLoad(null,SAMPLE)'),0);
      assert.notEqual(doc.querySelector('[data-v="vid"]').style.display,'none');
    });
  }
  for(const bad of ['bad-json','timeout',{edition:'full',enabledPacks:'*',proxyBaseUrl:''}])
    await scenario(root,{config:bad},checkDefault);
  await scenario(root,{
    config:config('full',['__sample','__local','__origin','__v_c','__v_stm1','unknown'],'https://api.example.test'),
    reply(name){
      if(name.includes('极限与导数入门.md')) return new Response(null,{status:404});
      if(name.includes('STM32入门教程')) return new Response('{"items":[]}');
    }
  },async({ev,doc})=>{
    await until(()=>ev('VS.length===1'));
    assert.equal(ev('storeCards().map(b=>b.k).join(",")'),'__origin');
    assert.equal(doc.querySelector('#ldfree').style.display,'none');
    for(const word of ['极限与导数入门.md','HTTP 404','高等数学','网课 JSON','unknown'])
      assert.ok(doc.getElementById('storeProblems').textContent.includes(word),word);
    assert.equal(ev('onShelf("__sample")'),false);
    assert.equal(ev('VS[0].items.length'),132);
    assert.equal(ev('PX.url'),'https://api.example.test');
    assert.equal(ev('proxyOn()'),false);
  });
  await scenario(root,{
    config:config('lite',['__sample'],'https://api.example.test'),
    storage:{'gx.proxy':{url:'https://my.example.test',invite:'saved'}},
    reply(name,opts){
      if(name.endsWith('.md')&&opts.method==='HEAD')return new Response(null,{status:405});
    }
  },async({ev})=>{
    await until(()=>ev('onShelf("__sample")'));
    assert.equal(ev('PX.url'),'https://my.example.test');
    assert.equal(ev('PX.invite'),'saved');
    assert.equal(ev('storeCards().length'),1);
  });
  await scenario(pages,{
    config:config('lite',['__sample']),
    reply(name){if(name.endsWith('.md'))return new Response('<!doctype html>',{headers:{'content-type':'text/html'}})}
  },async({ev,doc})=>{
    assert.equal(ev('storeCards().length'),0);
    assert.match(doc.getElementById('bookProblems').textContent,/没有教材正文/);
  });
  console.log('通过：两种部署路径、默认与显式版本、配置回退、缺失资源、代理优先级');
})().catch(e=>{console.error(e);process.exitCode=1});
