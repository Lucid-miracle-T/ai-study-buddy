/* jsdom test for the V2 learning home: status bar + expandable panel.
 * Seeds V1 sessions/messages + V2 evidence/review; checks resume, current
 * knowledge node, recent evidence, history, practice and review links. */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');
const { inlineLocalScripts } = require('./site-html');
const E = require('../teaching-engine.js');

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
    try { return Promise.resolve(jsonResponse(JSON.parse(fs.readFileSync(file, 'utf8')))); }
    catch (e) { return Promise.reject(e); }
  }
  return Promise.reject(new Error('测试不联网：' + raw));
}

function evidence(nodeId, result, createdAt) {
  return E.buildEvidenceRecord({
    courseId: 'linear_systems', nodeId: nodeId, source: 'practice', result: result,
    verifiedBy: 'deterministic', independent: true, hintsUsed: 0, attemptCount: 1,
    sessionId: 's1', createdAt: createdAt
  });
}

const NOW = new Date().toISOString();
const EVIDENCE = {
  version: 1,
  items: [
    evidence('LIN-SYS-03', 'correct', '2026-12-09T00:00:00.000Z'),
    evidence('LIN-SYS-03', 'correct', '2026-12-09T00:05:00.000Z')
  ]
};
const REVIEW = {
  version: 1,
  items: [{
    nodeId: 'LIN-SYS-03',
    courseId: 'linear_systems',
    card: {
      due: '2020-01-01T00:00:00.000Z', stability: 1, difficulty: 2,
      elapsed_days: 0, scheduled_days: 1, learning_steps: 0,
      reps: 1, lapses: 0, state: 2, last_review: '2019-12-31T00:00:00.000Z'
    },
    lastEvidenceId: 'seed-evidence',
    lastSessionId: 'seed-session',
    lastRatedAt: '2019-12-31T00:00:00.000Z',
    createdAt: '2019-12-31T00:00:00.000Z',
    updatedAt: '2019-12-31T00:00:00.000Z'
  }]
};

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
      win.localStorage.setItem('gxv2.evidence', JSON.stringify(EVIDENCE));
      win.localStorage.setItem('gxv2.review', JSON.stringify(REVIEW));
      win.localStorage.setItem('gx.cards', JSON.stringify([
        { id: 'old-card', q: '旧闪卡', a: '答案', box: 0, due: 0, c: 'linear.md' }
      ]));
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

  /* 用一段确定的两节课程替代启动时的课程回落 */
  w.eval([
    'CH=[{id:"linear.md#1",file:"linear.md",title:"线性",txt:"x"}];',
    'COURSE="linear.md"; LS.s("course",COURSE);',
    'SESS=[{id:"s1",t:' + Date.parse('2026-12-08T00:00:00.000Z') + ',title:"第一节"},',
    '      {id:"s2",t:' + Date.parse('2026-12-09T00:00:00.000Z') + ',title:"第二节"}];',
    'CURS="s1"; saveSess();',
    'MS=[{r:"user",c:"问题一",s:"s1"},{r:"a",c:"答一",s:"s1"},{r:"user",c:"问题二",s:"s2"}];',
    'renderHome();'
  ].join('\n'));
  await wait(30);

  ok(d.getElementById('homebar').textContent.indexOf('学习首页') >= 0, '上课页顶部有学习首页状态条');
  ok(d.getElementById('homebar').textContent.indexOf('上次：') >= 0, '状态条显示上次学习');
  ok(d.getElementById('homebar').textContent.indexOf('第 1 节') >= 0, '状态条显示当前节');
  ok(d.getElementById('homebar').textContent.indexOf('知识点：') >= 0, '状态条显示知识点位');
  ok(d.getElementById('homebar').textContent.indexOf('复习到期') >= 0, '状态条显示复习到期');
  ok(d.getElementById('homepanel').hidden === true, '完整首页默认收起');

  d.getElementById('homeOpen').click();
  await wait(150);
  ok(d.getElementById('homepanel').hidden === false, '点学习首页展开面板');
  const body = d.getElementById('homeBody').textContent;
  ok(body.indexOf('继续上次学习') >= 0, '首页有继续上次学习卡');
  ok(body.indexOf('当前知识点') >= 0, '首页有当前知识点卡');
  ok(body.indexOf('复习安排') >= 0, '首页有复习安排卡');
  ok(body.indexOf('最近证据') >= 0, '首页有最近证据卡');
  ok(body.indexOf('历史学习记录') >= 0, '首页有历史学习记录卡');
  ok(body.indexOf('高斯消元') >= 0, '当前知识点取最近证据节点');
  ok(body.indexOf('学习中') >= 0, '当前知识点显示掌握状态');
  ok(body.indexOf('复习已到期') >= 0, '当前知识点显示复习到期');
  ok(body.indexOf('最近：correct') >= 0, '最近证据显示判分结果');
  ok(body.indexOf('第 2 节') >= 0, '历史记录列出最近节');
  ok(body.indexOf('先复习') >= 0, '复习安排给出下一步建议');

  d.getElementById('homeClose').click();
  ok(d.getElementById('homepanel').hidden === true, '点收起隐藏首页面板');

  d.getElementById('homeOpen').click();
  await wait(50);
  d.getElementById('homeKnow').click();
  await wait(100);
  ok(d.getElementById('teachNode').hidden === false, '继续知识点打开知识点面板');
  ok(d.getElementById('teachNodeState').textContent.indexOf('诊断完成') >= 0, '无外部前置时进入本节');
  d.getElementById('teachNodeStop').click();
  await wait(30);

  w.eval('goView("lesson"); renderHome();');
  d.getElementById('homeOpen').click();
  await wait(50);
  d.getElementById('homeGoReview').click();
  await wait(150);
  ok(d.getElementById('v-card').classList.contains('on'), '去复习跳到闪卡页');
  ok(d.getElementById('kreview').textContent.indexOf('知识点复习') >= 0, '闪卡页显示复习中心');

  w.eval('goView("lesson"); renderHome();');
  d.getElementById('homeOpen').click();
  await wait(50);
  const historyBtn = [...d.querySelectorAll('#homeBody [data-hsess]')][0];
  ok(!!historyBtn, '历史记录有切节按钮');
  if (historyBtn) {
    historyBtn.click();
    await wait(30);
    ok(w.eval('CURS') === 's2', '点历史记录切到对应学习节');
    ok(d.getElementById('homepanel').hidden === true, '切节后首页面板收起');
  }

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
