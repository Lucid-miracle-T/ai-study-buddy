/* Chromium deployment test: the V2 home/review assets must resolve under a
 * subpath (content/, vendor/, review-*.js) without requesting root paths. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');

const root = path.join(__dirname, '..');
const base = 'https://study.test/sub/index.html';
const prefix = '/sub/';
const localScripts = [
  'teaching-turn.js', 'knowledge-model.js', 'teaching-engine.js',
  'ai-transport.js', 'tutor-protocol.js', 'full-data-export.js',
  'vendor/ts-fsrs-5.4.2.umd.js', 'review-scheduler.js', 'review-model.js',
  'book-images.js'
];

const PROFILE = {
  version: 1, id: 'lp-deploy', stage: 'university', grade: 'university_1',
  subject: 'math', course: 'linear_systems', goal: 'sync', curriculum: 'university_math',
  createdAt: '2026-12-09T00:00:00.000Z', updatedAt: '2026-12-09T00:00:00.000Z'
};
const EVIDENCE = {
  version: 1,
  items: [{
    courseId: 'linear_systems', nodeId: 'LIN-SYS-03', answer: 'x',
    question: {
      questionId: 'Q-LIN-02', knowledgeNodeId: 'LIN-SYS-03', type: 'mcq',
      prompt: '高斯消元的目标', options: ['甲', '乙'], expectedAnswer: '甲',
      rubric: '', difficulty: 1, sourceRefs: ['self-authored'], verification: 'deterministic'
    },
    evidence: {
      evidenceId: 'ev-deploy', knowledgeNodeId: 'LIN-SYS-03', questionId: 'Q-LIN-02',
      result: 'correct', errorType: 'none', hintsUsed: 0, independent: true,
      attemptCount: 1, confidence: null, responseTimeMs: null, source: 'practice',
      sessionId: 's1', turnId: '', verifiedBy: 'deterministic',
      modelAssessment: null, voided: false, createdAt: '2026-12-09T00:00:00.000Z'
    }
  }]
};
const REVIEW = {
  version: 1,
  items: [{
    nodeId: 'LIN-SYS-03', courseId: 'linear_systems',
    card: {
      due: '2020-01-01T00:00:00.000Z', stability: 1, difficulty: 2,
      elapsed_days: 0, scheduled_days: 1, learning_steps: 0,
      reps: 1, lapses: 0, state: 2, last_review: '2019-12-31T00:00:00.000Z'
    },
    lastEvidenceId: 'ev-deploy', lastSessionId: 'seed-session',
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
  const failedSubpaths = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('requestfailed', request => {
    const pathname = new URL(request.url()).pathname;
    if (/^\/sub\/(content\/|vendor\/|(?:review|knowledge|teaching|tutor|ai-transport|full-data).*\.js)/.test(pathname)) {
      failedSubpaths.push(pathname);
    }
  });

  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    const pathname = decodeURIComponent(url.pathname);
    if (url.href === base) {
      return route.fulfill({ contentType: 'text/html', body: fs.readFileSync(path.join(root, 'index.html'), 'utf8') });
    }
    if (pathname.startsWith(prefix)) {
      const name = pathname.slice(prefix.length);
      if (localScripts.includes(name)) {
        return route.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(path.join(root, name), 'utf8') });
      }
      if (name === 'site-config.json') {
        return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ edition: 'lite', enabledPacks: [], proxyBaseUrl: '' }) });
      }
      if (name.indexOf('content/') === 0) {
        const file = path.join(root, name);
        if (fs.existsSync(file)) {
          return route.fulfill({ contentType: 'application/json', body: fs.readFileSync(file, 'utf8') });
        }
      }
    }
    return route.abort();
  });

  await page.addInitScript(seed => {
    localStorage.setItem('gxv2.profile', JSON.stringify(seed.profile));
    localStorage.setItem('gxv2.evidence', JSON.stringify(seed.evidence));
    localStorage.setItem('gxv2.review', JSON.stringify(seed.review));
  }, { profile: PROFILE, evidence: EVIDENCE, review: REVIEW });

  await page.goto(base);
  await page.waitForTimeout(700);
  await page.evaluate(() => {
    ['launch', 'notstarted'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.hidden = true;
    });
  });

  assert.equal(await page.evaluate(() => !!window.FSRS), true, '子路径下 FSRS vendor 已载入');
  assert.equal(await page.evaluate(() => typeof ReviewScheduler === 'object'), true, '子路径下 review-scheduler 已载入');
  assert.equal(await page.evaluate(() => typeof ReviewModel === 'object'), true, '子路径下 review-model 已载入');

  await page.locator('#homeOpen').click();
  await page.waitForFunction(() => document.querySelector('#homeBody')?.textContent.includes('高斯消元'));
  assert.match(await page.locator('#homeBody').innerText(), /当前知识点/);

  await page.locator('#homeGoReview').click();
  await page.waitForFunction(() => document.querySelector('#v-card')?.classList.contains('on'));
  await page.waitForFunction(() => document.querySelector('#kreview')?.textContent.includes('知识点复习'));
  assert.match(await page.locator('#kreview').innerText(), /到期 1 个/);

  assert.deepEqual(failedSubpaths, []);
  assert.deepEqual(errors, []);
  await browser.close();
  console.log('browser deploy v2 passed');
}

main().catch(error => { console.error(error); process.exit(1); });
