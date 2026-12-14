/* Chromium smoke test for the V2 knowledge-node teaching loop:
 * external diagnostics -> AI diagnosis -> frozen bank question -> evidence. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');

const root = path.join(__dirname, '..');
const base = 'https://study.test/index.html';
const localScripts = [
  'teaching-turn.js', 'knowledge-model.js', 'teaching-engine.js',
  'ai-transport.js', 'tutor-protocol.js', 'full-data-export.js', 'book-images.js'
];
let requestCount = 0;

function protocol(payload, message, extra) {
  return `${message}\n<tutor-protocol>${JSON.stringify(Object.assign({
    protocolVersion: 'tutor-protocol-v1',
    action: payload,
    message,
    suggestedAction: 'probe',
    modelAssessment: { result: 'unknown', reason: '', evidence: '' }
  }, extra || {}))}</tutor-protocol>`;
}

function sse(text) {
  return 'data: ' + JSON.stringify({ choices: [{ delta: { content: text } }] })
    + '\n\ndata: [DONE]\n\n';
}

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
    const scriptName = pathname.replace(/^\//, '');
    if (localScripts.includes(scriptName)) {
      return route.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(path.join(root, scriptName), 'utf8') });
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
    if (url.hostname === 'api.test' && route.request().method() === 'POST') {
      requestCount += 1;
      const body = requestCount === 1
        ? protocol('diagnose', '先说说：增广矩阵的最后一列表示什么？', { suggestedAction: 'probe' })
        : protocol('explain', '增广矩阵把系数和常数项放在同一张表里；最后一列是常数项。下面由程序给出检查题。', {
          suggestedAction: 'confirm',
          modelAssessment: { result: 'correct', reason: '诊断回答方向正确', evidence: '' }
        });
      return route.fulfill({ contentType: 'text/event-stream', body: sse(body) });
    }
    return route.abort();
  });

  await page.addInitScript(() => {
    localStorage.setItem('gx.cfg', JSON.stringify({ prov: 'custom', base: 'https://api.test/v1', model: 'fixture', key: 'fixture-key' }));
    localStorage.setItem('gxv2.profile', JSON.stringify({
      version: 1, id: 'lp-fixture', stage: 'university', grade: 'university_1',
      subject: 'math', course: 'linear_systems', goal: 'sync', curriculum: 'university_math',
      createdAt: '2026-12-09T00:00:00.000Z', updatedAt: '2026-12-09T00:00:00.000Z'
    }));
  });

  await page.goto(base);
  await page.waitForTimeout(700);
  await page.evaluate(() => {
    CH = [{ id: 'linear.md#1', file: 'linear.md', title: '线性组合', txt: '教材材料' }];
    COURSE = 'linear.md';
    CURS = 's1';
    CTX = ['linear.md#1'];
    curCh = 'linear.md#1';
  });
  await page.evaluate(() => {
    if (typeof closeLaunch === 'function') closeLaunch();
    ['launch', 'notstarted'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.hidden = true;
    });
  });

  if (!(await page.locator('#teachNodeOpen').isVisible())) await page.locator('#lexpand').click();
  await page.locator('#teachNodeOpen').click();
  await page.waitForFunction(() => document.querySelector('#teachNodeCourse')?.textContent.includes('线性代数'));
  await page.waitForFunction(() => document.querySelectorAll('#teachNodeSelect option').length === 10);

  await page.locator('#teachNodeStart').click();
  await page.waitForFunction(() => document.querySelector('#teachNodeState')?.textContent.includes('外部前置诊断 1/2'));
  await page.locator('#teachNodeInput').fill('3');
  await page.locator('#teachNodeSend').click();
  await page.waitForFunction(() => document.querySelector('#teachNodeState')?.textContent.includes('外部前置诊断 2/2'));
  await page.locator('#teachNodeInput').fill('5');
  await page.locator('#teachNodeSend').click();
  await page.waitForFunction(() => document.querySelector('#teachNodeState')?.textContent.includes('诊断完成'));
  assert.equal(await page.locator('#teachNodeNext').isVisible(), true);

  await page.locator('#teachNodeNext').click();
  await page.waitForFunction(() => document.querySelector('#teachNodeState')?.textContent === '等待诊断回答');
  assert.equal(requestCount, 1);

  await page.locator('#teachNodeInput').fill('最后一列是常数项');
  await page.locator('#teachNodeSend').click();
  await page.waitForFunction(() => document.querySelector('#teachNodeState')?.textContent === '等待检查回答');
  assert.equal(requestCount, 2);
  assert.match(await page.locator('#teachNodeQuestion').innerText(), /增广矩阵/);

  await page.locator('#teachNodeInput').fill('[[1,2,3],[2,-1,1]]');
  await page.locator('#teachNodeSend').click();
  await page.waitForFunction(() => document.querySelector('#teachNodeState')?.textContent.includes('已完成'));

  const store = await page.evaluate(() => JSON.parse(localStorage.getItem('gxv2.evidence')));
  assert.equal(store.version, 1);
  assert.equal(store.items.length, 3);
  assert.equal(store.items[0].nodeId, 'EXT:linear_systems:矩阵');
  assert.equal(store.items[0].evidence.source, 'diagnostic');
  assert.equal(store.items[0].evidence.result, 'correct');
  assert.equal(store.items[1].nodeId, 'EXT:linear_systems:行列式');
  const practice = store.items[2];
  assert.equal(practice.nodeId, 'LIN-SYS-01');
  assert.equal(practice.question.questionId, 'Q-LIN-01');
  assert.equal(practice.evidence.source, 'practice');
  assert.equal(practice.evidence.verifiedBy, 'deterministic');
  assert.equal(practice.evidence.result, 'correct');
  assert.equal(practice.evidence.independent, true);
  assert.equal(practice.evidence.attemptCount, 1);
  assert.equal(practice.answer, '[[1,2,3],[2,-1,1]]');
  assert.deepEqual(errors, []);

  await browser.close();
  console.log('browser teaching engine passed');
}

main().catch(error => { console.error(error); process.exit(1); });
