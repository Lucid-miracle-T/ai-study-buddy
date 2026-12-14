/* Chromium smoke test for the V2 review center:
 * flashcard page merge -> due knowledge node -> direct bank question ->
 * review evidence -> FSRS reschedule. No AI request is expected. */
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
    localStorage.setItem('gxv2.review', JSON.stringify(seed));
    localStorage.setItem('gx.cards', JSON.stringify([
      { id: 'old-card', q: '旧闪卡', a: '答案', box: 0, due: 0 }
    ]));
  }, REVIEW_SEED);

  await page.goto(base);
  await page.waitForTimeout(700);
  await page.evaluate(() => {
    if (typeof closeLaunch === 'function') closeLaunch();
    goView('card');
  });
  await page.waitForFunction(() => document.querySelector('#kreview')?.textContent.includes('知识点复习'));

  const reviewText = await page.locator('#kreview').innerText();
  assert.match(reviewText, /到期 1 个/);
  assert.match(reviewText, /闪卡\/错题到期 1 条/);
  assert.match(reviewText, /下一步建议/);
  assert.match(reviewText, /线性方程组的一般形式/);
  assert.match(reviewText, /去复习/);

  await page.locator('#krStart').click();
  await page.waitForFunction(() => document.querySelector('#teachNodeState')?.textContent === '等待检查回答');
  assert.match(await page.locator('#teachNodeQuestion').innerText(), /增广矩阵/);
  assert.equal(apiRequests, 0);

  await page.locator('#teachNodeInput').fill('[[1,2,3],[2,-1,1]]');
  await page.locator('#teachNodeSend').click();
  await page.waitForFunction(() => document.querySelector('#teachNodeState')?.textContent.includes('已完成'));

  const evidence = await page.evaluate(() => JSON.parse(localStorage.getItem('gxv2.evidence')));
  assert.equal(evidence.items.length, 1);
  assert.equal(evidence.items[0].evidence.source, 'review');
  assert.equal(evidence.items[0].nodeId, 'LIN-SYS-01');
  assert.equal(evidence.items[0].question.questionId, 'Q-LIN-01');
  assert.equal(evidence.items[0].evidence.result, 'correct');

  const review = await page.evaluate(() => JSON.parse(localStorage.getItem('gxv2.review')));
  assert.equal(review.items.length, 1);
  assert.equal(review.items[0].card.reps, 2);
  assert.ok(Date.parse(review.items[0].card.due) > Date.now());
  assert.equal(review.items[0].lastEvidenceId, evidence.items[0].evidence.evidenceId);
  assert.equal(apiRequests, 0);
  assert.deepEqual(errors, []);

  await browser.close();
  console.log('browser review center passed');
}

main().catch(error => { console.error(error); process.exit(1); });
