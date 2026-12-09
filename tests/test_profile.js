/* V2 学习档案：首次四段向导、设置页修改、gxv2.profile 持久化。 */
'use strict';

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

function boot(preset) {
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
      installIDB(win);
      win.confirm = () => true;
      win.alert = () => {};
      win.fetch = () => Promise.reject(new Error('测试不联网'));
      win.URL.createObjectURL = () => 'blob:x';
      win.URL.revokeObjectURL = () => {};
      win.__AISTUDY_FORCE_PROFILE__ = true;
      Object.keys(preset || {}).forEach(k => win.localStorage.setItem(k, preset[k]));
    }
  });
  return { w: dom.window, d: dom.window.document, errs };
}

const validProfile = {
  version: 1, id: 'lp-existing', stage: 'university', grade: 'university_1',
  subject: 'math', course: 'calculus_integral', goal: 'sync', curriculum: 'university_math',
  createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z'
};

(async () => {
  const out = [], errors = [];
  const ok = (c, m) => { out.push((c ? '✓ ' : '✗ ') + m); if (!c) errors.push(m); };

  /* 1. 首次启动：档案向导出现，四段选完后保存 */
  {
    const b = boot();
    const w = b.w, d = b.d;
    await wait(750);
    ok(d.getElementById('psetup').hidden === false, '首次启动出现学习档案向导');
    ok(d.getElementById('psClose').hidden === true, '首次向导没有关闭按钮');
    ok(d.getElementById('psSave').disabled === true, '未选学习目标时保存按钮禁用');
    ok(w.eval('profileGet()') === null, '还没有档案');

    d.querySelector('#psCourse [data-pid="linear_systems"]').click();
    d.querySelector('#psGoal [data-pid="sync"]').click();
    await wait(20);
    ok(d.getElementById('psSave').disabled === false, '选完课程和学习目标后保存按钮可用');
    ok(d.getElementById('psStatus').textContent.indexOf('同步学习') >= 0, '状态显示已选目标');

    d.getElementById('psSave').click();
    await wait(40);
    ok(d.getElementById('psetup').hidden === true, '保存后向导收起');
    const p = JSON.parse(w.eval('JSON.stringify(profileGet())'));
    ok(p && p.stage === 'university' && p.grade === 'university_1' && p.subject === 'math'
      && p.course === 'linear_systems' && p.goal === 'sync', '档案字段正确');
    ok(p && p.id && p.version === 1 && p.curriculum === 'university_math', '档案有稳定 ID / 版本 / 教材');
    ok(JSON.parse(w.localStorage.getItem('gxv2.profile')).course === 'linear_systems', '写入课程到 gxv2.profile');
    ok(d.getElementById('profileview').textContent.indexOf('大学') >= 0, '设置页显示学习档案');
    if (b.errs.length) errors.push(...b.errs);
  }

  /* 2. 设置页修改：保留 id / createdAt，只改目标 */
  {
    const b = boot({ 'gxv2.profile': JSON.stringify(validProfile) });
    const w = b.w, d = b.d;
    await wait(750);
    ok(d.getElementById('psetup').hidden === true, '已有档案时不再弹向导');
    w.eval('goView("set")');
    d.getElementById('profileEdit').click();
    await wait(20);
    ok(d.getElementById('psetup').hidden === false, '设置页能打开档案编辑');
    ok(d.getElementById('psClose').hidden === false, '编辑模式有关闭按钮');
    ok(d.getElementById('psTitle').textContent.indexOf('修改') >= 0, '编辑模式标题正确');
    d.querySelector('#psGoal [data-pid="exam"]').click();
    await wait(20);
    d.getElementById('psSave').click();
    await wait(40);
    const p = JSON.parse(w.eval('JSON.stringify(profileGet())'));
    ok(p.goal === 'exam', '学习目标已更新');
    ok(p.id === 'lp-existing' && p.createdAt === '2026-12-01T00:00:00.000Z', 'id 与创建时间保留');
    if (b.errs.length) errors.push(...b.errs);
  }

  /* 3. 损坏档案：重新走向导 */
  {
    const b = boot({ 'gxv2.profile': JSON.stringify({ version: 1, stage: 'nope' }) });
    await wait(750);
    ok(b.d.getElementById('psetup').hidden === false, '损坏档案会重新打开向导');
    ok(b.w.eval('profileGet()') === null, '损坏档案不被当成有效档案');
    if (b.errs.length) errors.push(...b.errs);
  }

  if (errors.length) {
    console.log(out.join('\n'));
    console.log('失败 ' + errors.length + ' 项：');
    errors.forEach(e => console.log('  ✗ ' + e));
    process.exit(1);
  }
  console.log(out.join('\n'));
  console.log('全部通过');
})();
