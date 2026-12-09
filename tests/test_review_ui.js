/* jsdom test for the V2 review center on the flashcard page:
 * merge V1 cards + due knowledge node -> direct bank question -> review
 * evidence -> FSRS reschedule. No network and no AI call. */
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
    try { return Promise.resolve(jsonResponse(JSON.parse(fs.readFileSync(file, 'utf8')))); }
    catch (e) { return Promise.reject(e); }
  }
  return Promise.reject(new Error('测试不联网：' + raw));
}

const REVIEW_SEED = {
  version: 1,
  items: [{
    nodeId: 'LIN-SYS-01',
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
      win.localStorage.setItem('gxv2.review', JSON.stringify(REVIEW_SEED));
      win.localStorage.setItem('gx.cards', JSON.stringify([
        { id: 'old-card', q: '旧闪卡', a: '答案', box: 0, due: 0 }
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

  w.eval('goView("card")');
  await wait(250);

  const box = d.getElementById('kreview');
  ok(!!box && box.textContent.indexOf('知识点复习') >= 0, '闪卡页出现知识点复习区');
  ok(box.textContent.indexOf('到期 1 个') >= 0, '显示知识点到期数');
  ok(box.textContent.indexOf('闪卡/错题到期 1 条') >= 0, '合并显示 V1 闪卡到期数');
  ok(box.textContent.indexOf('下一步建议') >= 0, '显示下一步建议');
  ok(box.textContent.indexOf('线性方程组的一般形式') >= 0, '列出知识点');
  ok(box.textContent.indexOf('去复习') >= 0, '到期节点提供去复习按钮');

  d.getElementById('krStart').click();
  await wait(150);
  ok(d.getElementById('teachNode').hidden === false, '点击后打开知识点教学面板');
  ok(d.getElementById('teachNodeState').textContent === '等待检查回答', '复习模式直接进入检查题');
  ok(d.getElementById('teachNodeQuestion').textContent.indexOf('增广矩阵') >= 0, '使用题库题 Q-LIN-01');

  const input = d.getElementById('teachNodeInput');
  input.value = '[[1,2,3],[2,-1,1]]';
  d.getElementById('teachNodeSend').click();
  await wait(120);
  ok(d.getElementById('teachNodeState').textContent.indexOf('已完成') >= 0, '答对后复习完成');

  const evidence = JSON.parse(w.localStorage.getItem('gxv2.evidence'));
  ok(evidence && evidence.items.length === 1, '复习写入一条证据');
  ok(evidence.items[0].evidence.source === 'review', '证据来源是 review');
  ok(evidence.items[0].nodeId === 'LIN-SYS-01', '证据绑定知识点');
  ok(evidence.items[0].question.questionId === 'Q-LIN-01', '证据保存冻结题目');
  ok(evidence.items[0].evidence.result === 'correct', '程序判分正确');

  const review = JSON.parse(w.localStorage.getItem('gxv2.review'));
  ok(review.items.length === 1, '复习计划仍是一个节点');
  ok(review.items[0].card.reps === 2, 'FSRS 复习次数递增');
  ok(Date.parse(review.items[0].card.due) > Date.now(), '下次到期时间已更新到未来');
  ok(review.items[0].lastEvidenceId === evidence.items[0].evidence.evidenceId, '复习项记录最新证据');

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
