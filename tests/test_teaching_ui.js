/* jsdom test for the V2 knowledge-node teaching panel: content loading,
 * external diagnostics and gxv2.evidence persistence. No network. */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');
const { inlineLocalScripts } = require('./site-html');

const ROOT = path.join(__dirname, '..');
const HTML = () => inlineLocalScripts(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')
  .replace(/<script src="https:[^"]+"><\/script>/g, ''));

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
            put: o => { s.set(o.id, o); return {} }, getAll: () => ({ result: [...s.values()] }),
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

const wait = ms => new Promise(r => setTimeout(r, ms));

function jsonResponse(data) {
  return { ok: true, json: () => Promise.resolve(data) };
}

function contentFetch(url) {
  const raw = String(url || '');
  if (raw === 'site-config.json') {
    return Promise.resolve(jsonResponse({ edition: 'lite', enabledPacks: [], proxyBaseUrl: '' }));
  }
  const clean = raw.replace(/^https?:\/\/[^/]+\//, '').replace(/^\.\//, '');
  const file = path.join(ROOT, decodeURIComponent(clean));
  if (fs.existsSync(file) && fs.statSync(file).isFile()) {
    try {
      return Promise.resolve(jsonResponse(JSON.parse(fs.readFileSync(file, 'utf8'))));
    } catch (e) {
      return Promise.reject(e);
    }
  }
  return Promise.reject(new Error('测试不联网：' + raw));
}

function boot() {
  const vc = new VirtualConsole();
  const errs = [];
  vc.on('jsdomError', e => {
    const m = e.message || String(e);
    if (/Not implemented: navigation/.test(m)) return;
    errs.push('jsdomError: ' + m);
  });
  const dom = new JSDOM(HTML(), {
    url: 'https://x.test/', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.TextDecoder = TextDecoder;
      win.AbortController = AbortController;
      installIDB(win);
      win.confirm = () => true;
      win.alert = () => {};
      win.fetch = () => Promise.reject(new Error('测试不联网'));
      win.URL.createObjectURL = () => 'blob:x';
      win.URL.revokeObjectURL = () => {};
      win.__AISTUDY_FORCE_PROFILE__ = true;
      win.localStorage.setItem('gxv2.profile', JSON.stringify({
        version: 1, id: 'lp-test', stage: 'university', grade: 'university_1',
        subject: 'math', course: 'linear_systems', goal: 'sync', curriculum: 'university_math',
        createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z'
      }));
    }
  });
  return { w: dom.window, d: dom.window.document, errs };
}

(async () => {
  const out = [], errors = [];
  const ok = (c, m) => { out.push((c ? '✓ ' : '✗ ') + m); if (!c) errors.push(m); };

  const b = boot();
  const w = b.w, d = b.d;
  await wait(750);
  w.fetch = contentFetch;

  d.getElementById('teachNodeOpen').click();
  await wait(120);

  ok(d.getElementById('teachNode').hidden === false, '打开知识点教学面板');
  ok(d.getElementById('teachNodeCourse').textContent.indexOf('线性代数') >= 0, '按档案课程显示线性代数');
  const select = d.getElementById('teachNodeSelect');
  ok(select.options.length === 10, '节点选择器有 10 个节点');
  ok(select.value === 'LIN-SYS-01', '默认选中最靠前且未掌握的节点');
  ok(d.getElementById('teachNodeMastery').textContent.indexOf('待定性') >= 0, '概念节点显示待定性评定');

  d.getElementById('teachNodeStart').click();
  await wait(80);
  ok(d.getElementById('teachNodeState').textContent.indexOf('外部前置诊断') >= 0, '开始后进入外部前置诊断');
  ok(d.getElementById('teachNodeQuestion').hidden === false, '诊断题可见');
  ok(d.getElementById('teachNodeQuestion').textContent.indexOf('矩阵') >= 0, '第一道诊断题是矩阵');

  const input = d.getElementById('teachNodeInput');
  input.value = '3';
  d.getElementById('teachNodeSend').click();
  await wait(80);
  ok(d.getElementById('teachNodeQuestion').textContent.indexOf('行列式') >= 0, '第二道诊断题是行列式');

  input.value = '5';
  d.getElementById('teachNodeSend').click();
  await wait(80);
  ok(d.getElementById('teachNodeNext').hidden === false, '诊断完成后出现进入本节按钮');
  ok(d.getElementById('teachNodeState').textContent.indexOf('诊断完成') >= 0, '状态显示诊断完成');

  if (!w.localStorage.getItem('gxv2.evidence')) {
    console.log(out.join('\n'));
    console.log('DEBUG state:', d.getElementById('teachNodeState').textContent);
    console.log('DEBUG log:', d.getElementById('teachNodeLog').textContent.slice(0, 500));
    console.log('DEBUG errs:', b.errs);
  }
  const store = JSON.parse(w.localStorage.getItem('gxv2.evidence'));
  ok(store && store.version === 1 && Array.isArray(store.items), '写入 gxv2.evidence');
  ok(store.items.length === 2, '两道诊断各写一条证据');
  ok(store.items[0].nodeId === 'EXT:linear_systems:矩阵', '诊断证据挂在 EXT 节点：矩阵');
  ok(store.items[1].nodeId === 'EXT:linear_systems:行列式', '诊断证据挂在 EXT 节点：行列式');
  ok(store.items[0].evidence.source === 'diagnostic', '证据来源是 diagnostic');
  ok(store.items[0].evidence.verifiedBy === 'deterministic', '诊断证据由程序确定性判分');
  ok(store.items[0].evidence.result === 'correct', '矩阵诊断判为正确');
  ok(store.items[0].question.questionId === 'D-LIN-01', '证据保存冻结的 QuestionSpec');
  ok(store.items[0].answer === '3', '证据保存学生原话');
  ok(!!store.items[0].evidence.createdAt, '证据有时间戳');

  d.getElementById('teachNodeStop').click();
  await wait(40);
  ok(d.getElementById('teachNodeState').textContent.indexOf('已停止') >= 0, '停止后状态为已停止');
  ok(w.eval('TEACH_NODE') === null, '停止后释放教学回合');
  ok(d.getElementById('teachNodeStart').disabled === false, '停止后可以重新开始');

  if (b.errs.length) errors.push(...b.errs);
  if (errors.length) {
    console.log(out.join('\n'));
    console.log('失败 ' + errors.length + ' 项：');
    errors.forEach(e => console.log('  ✗ ' + e));
    process.exit(1);
  }
  console.log(out.join('\n'));
  console.log('全部通过');
})().catch(error => {
  console.error(error);
  process.exit(1);
});
