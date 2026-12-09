/* Chromium smoke test for the isolated minimal teaching-turn experiment. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const teachingTurn = fs.readFileSync(path.join(root, 'teaching-turn.js'), 'utf8');
const aiTransport = fs.readFileSync(path.join(root, 'ai-transport.js'), 'utf8');
const tutorProtocol = fs.readFileSync(path.join(root, 'tutor-protocol.js'), 'utf8');
const base = 'https://study.test/index.html';
let requestCount = 0;

function protocol(payload, message, checkPrompt) {
  return `${message}\n<teaching-protocol>${JSON.stringify({
    protocolVersion: 'teaching-turn-v1', action: payload, message, checkPrompt,
    verificationTask: payload === 'explain' ? { type: 'vectorAdd', left: [1, 2], right: [3, 4] } : undefined,
    modelAssessment: { result: payload === 'check' ? 'incorrect' : 'not_applicable', reason: 'fixture', evidence: '' }
  })}</teaching-protocol>`;
}

function sse(text) {
  return 'data: ' + JSON.stringify({ choices: [{ delta: { content: text } }] })
    + '\n\ndata: [DONE]\n\n';
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.href === base) return route.fulfill({ contentType: 'text/html', body: html });
    if (url.href === new URL('teaching-turn.js', base).href) {
      return route.fulfill({ contentType: 'text/javascript', body: teachingTurn });
    }
    if (url.href === new URL('ai-transport.js', base).href) {
      return route.fulfill({ contentType: 'text/javascript', body: aiTransport });
    }
    if (url.href === new URL('tutor-protocol.js', base).href) {
      return route.fulfill({ contentType: 'text/javascript', body: tutorProtocol });
    }
    if (url.href === new URL('site-config.json', base).href) {
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ edition: 'lite', enabledPacks: [], proxyBaseUrl: '' }) });
    }
    if (url.hostname === 'api.test' && route.request().method() === 'POST') {
      requestCount += 1;
      const body = requestCount === 1
        ? protocol('diagnose', '先说说你认为两个向量相加时发生了什么。', '你会怎样描述向量相加？')
        : requestCount === 2
          ? protocol('explain', '先把对应位置相加，得到一个新的向量。', '[1,2]+[3,4] 等于什么？')
          : requestCount === 3
            ? protocol('check', '模型评价：你的答案需要重新检查。', '')
            : protocol('repair', '我们只回到刚才的同一个检查点。', '[1,2]+[3,4] 等于什么？');
      return route.fulfill({ contentType: 'text/event-stream', body: sse(body) });
    }
    return route.abort();
  });
  await page.addInitScript(() => {
    localStorage.setItem('gx.cfg', JSON.stringify({ prov: 'custom', base: 'https://api.test/v1', model: 'fixture', key: 'fixture-key' }));
    localStorage.setItem('gxv2.profile', JSON.stringify({
      version: 1, id: 'lp-fixture', stage: 'university', grade: 'university_1',
      subject: 'math', course: 'calculus_integral', goal: 'sync', curriculum: 'university_math',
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
  if (!(await page.locator('#teachExpOpen').isVisible())) await page.locator('#lexpand').click();
  await page.locator('#teachExpOpen').click();
  await page.waitForFunction(() => document.querySelector('#teachExpState')?.textContent === 'awaiting_diagnosis_answer');
  await page.locator('#teachExpInput').fill('我不确定');
  await page.locator('#teachExpSend').click();
  await page.waitForFunction(() => document.querySelector('#teachExpState')?.textContent === 'awaiting_check_answer');
  await page.locator('#teachExpInput').fill('[0,0]');
  await page.locator('#teachExpSend').click();
  await page.waitForFunction(() => document.querySelector('#teachExpState')?.textContent === 'awaiting_recheck_answer');
  await page.locator('#teachExpInput').fill('[4,6]');
  await page.locator('#teachExpSend').click();
  await page.waitForFunction(() => document.querySelector('#teachExpState')?.textContent === 'completed');
  assert.equal(requestCount, 4);
  const keys = await page.evaluate(() => Object.keys(localStorage).filter(key => key.indexOf('gx.teach') === 0));
  assert.deepEqual(keys, []);
  assert.deepEqual(errors, []);
  await browser.close();
  console.log('browser teaching turn passed');
}

main().catch(error => { console.error(error); process.exit(1); });
