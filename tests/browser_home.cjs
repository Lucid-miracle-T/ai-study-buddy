/* Chromium smoke test for the V2 learning home:
 * status bar -> expandable panel -> review center / knowledge panel.
 * No AI request is expected. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');

const root = path.join(__dirname, '..');
const base = 'https://study.test/index.html';
const localScripts = [
  'teaching-turn.js', 'knowledge-model.js', 'teaching-engine.js',
  'ai-transport.js', 'tutor-protocol.js', 'full-data-export.js',
  'vendor/ts-fsrs-5.4.2.umd.js', 'review-scheduler.js', 'review-model.js',
  'book-images.js'
];
let apiRequests = 0;

const REVIEW_SEED = {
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

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));

  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    const pathname = decodeURIComponent(url.pathname);
    if (url.href === base) {
      return route.fulfill({ contentType: 'text/html', body: fs.readFileSync(path.join(root, 'index.html'), 'utf8') });
    }
    const name = pathname.replace(/^\//, '');
    if (localScripts.includes(name)) {
      return route.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(path.join(root, name), 'utf8') });
    }
    if (pathname === '/site-config.json') {
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ edition: 'lite', enabledPacks: [], proxyBaseUrl: '' }) });
    }
    if (pathname.indexOf('/content/') === 0) {
      const file = path.join(root, pathname.replace(/^\//, ''));
      if (fs.existsSync(file)) {
        return route.fulfill({ contentType: 'application/json', body: fs.readFileSync(file, 'utf8') });
      }
    }
    if (url.hostname === 'api.test') {
      apiRequests += 1;
      return route.abort();
    }
    return route.abort();
  });

  await page.addInitScript(seed => {
    localStorage.setItem('gx.cfg', JSON.stringify({ prov: 'custom', base: 'https://api.test/v1', model: 'fixture', key: 'fixture-key' }));
    localStorage.setItem('gxv2.profile', JSON.stringify({
      version: 1, id: 'lp-fixture', stage: 'university', grade: 'university_1',
      subject: 'math', course: 'linear_systems', goal: 'sync', curriculum: 'university_math',
      createdAt: '2026-12-09T00:00:00.000Z', updatedAt: '2026-12-09T00:00:00.000Z'
    }));
    localStorage.setItem('gxv2.evidence', JSON.stringify({
      version: 1,
      items: [{
        courseId: 'linear_systems', nodeId: 'LIN-SYS-03', answer: 'x',
        question: {
          questionId: 'Q-LIN-02', knowledgeNodeId: 'LIN-SYS-03', type: 'mcq',
          prompt: '高斯消元的目标', options: ['甲', '乙'], expectedAnswer: '甲',
          rubric: '', difficulty: 1, sourceRefs: ['self-authored'], verification: 'deterministic'
        },
        evidence: {
          evidenceId: 'seed-evidence', knowledgeNodeId: 'LIN-SYS-03', questionId: 'Q-LIN-02',
          result: 'correct', errorType: 'none', hintsUsed: 0, independent: true,
          attemptCount: 1, confidence: null, responseTimeMs: null, source: 'practice',
          sessionId: 's1', turnId: '', verifiedBy: 'deterministic',
          modelAssessment: null, voided: false, createdAt: '2026-12-09T00:00:00.000Z'
        }
      }]
    }));
    localStorage.setItem('gxv2.review', JSON.stringify(seed));
    localStorage.setItem('gx.cards', JSON.stringify([
      { id: 'old-card', q: '旧闪卡', a: '答案', box: 0, due: 0, c: 'linear.md' }
    ]));
  }, REVIEW_SEED);

  await page.goto(base);
  await page.waitForTimeout(700);
  await page.evaluate(() => {
    CH = [{ id: 'linear.md#1', file: 'linear.md', title: '线性', txt: 'x' }];
    COURSE = 'linear.md'; LS.s('course', COURSE);
    const now = Date.now();
    SESS = [
      { id: 's1', t: now - 86400000, title: '第一节' },
      { id: 's2', t: now, title: '第二节' }
    ];
    CURS = 's1'; saveSess();
    MS = [
      { r: 'user', c: '问题一', s: 's1' },
      { r: 'a', c: '答一', s: 's1' },
      { r: 'user', c: '问题二', s: 's2' }
    ];
    renderHome();
    if (typeof closeLaunch === 'function') closeLaunch();
    ['launch', 'notstarted'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.hidden = true;
    });
  });
  await page.waitForTimeout(100);

  const bar = await page.locator('#homebar').innerText();
  assert.match(bar, /学习首页/);
  assert.match(bar, /上次：/);
  assert.match(bar, /第 1 节/);
  assert.match(bar, /复习到期/);

  await page.locator('#homeOpen').click();
  await page.waitForFunction(() => {
    const el = document.querySelector('#homeBody');
    return el && el.textContent.includes('当前知识点') && el.textContent.includes('高斯消元');
  });
  const body = await page.locator('#homeBody').innerText();
  assert.match(body, /继续上次学习/);
  assert.match(body, /复习安排/);
  assert.match(body, /最近证据/);
  assert.match(body, /历史学习记录/);
  assert.match(body, /先复习/);

  await page.locator('#homeGoReview').click();
  await page.waitForFunction(() => document.querySelector('#v-card')?.classList.contains('on'));
  await page.waitForFunction(() => document.querySelector('#kreview')?.textContent.includes('知识点复习'));
  assert.match(await page.locator('#kreview').innerText(), /到期 1 个/);

  await page.evaluate(() => { goView('lesson'); renderHome(); });
  await page.locator('#homeOpen').click();
  await page.waitForFunction(() => document.querySelector('#homeBody')?.textContent.includes('高斯消元'));
  await page.locator('#homeKnow').click();
  await page.waitForFunction(() => {
    const state = document.querySelector('#teachNodeState')?.textContent || '';
    return document.querySelector('#teachNode')?.hidden === false
      && (state.includes('诊断完成') || state.includes('等待'));
  });
  assert.equal(await page.locator('#teachNode').isVisible(), true);

  assert.equal(apiRequests, 0);

  await page.evaluate(() => {
    const close = document.getElementById('teachNodeClose');
    if (close) close.click();
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.waitForTimeout(120);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(overflow <= 1, '360px 首页无横向溢出（实际多出 ' + overflow + 'px）');
  assert.equal(await page.locator('#homebar').isVisible(), true);
  assert.deepEqual(errors, []);
  await browser.close();
  console.log('browser home passed');
}

main().catch(error => { console.error(error); process.exit(1); });
