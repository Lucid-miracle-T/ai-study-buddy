/* Pure contract tests for the V2 AI transport boundary. */
'use strict';

const assert = require('assert');
const A = require('../ai-transport.js');

const MSG = [{ role: 'user', content: '求导' }];
const BYOK = { mode: 'byok', byok: { key: 'sk-test-secret', base: 'https://api.test/v1/', model: 'm-test' } };
const PROXY = {
  mode: 'proxy',
  proxy: { url: 'https://px.test/', invite: 'inv-123', model: 'px-model', base: 'https://up.test/v1' },
  byok: { key: 'sk-should-not-leak', base: 'https://evil.test', model: 'evil' }
};

function sse(frames) {
  let i = 0;
  return {
    ok: true, status: 200, statusText: 'OK',
    body: {
      getReader() {
        return {
          read() {
            if (i >= frames.length) return Promise.resolve({ done: true });
            return Promise.resolve({ done: false, value: new TextEncoder().encode(frames[i++]) });
          },
          releaseLock() {}
        };
      }
    }
  };
}

function hangingFetch(url, init) {
  return new Promise((resolve, reject) => {
    init.signal.addEventListener('abort', () => {
      const e = new Error('aborted');
      e.name = 'AbortError';
      reject(e);
    });
  });
}

async function test(name, fn) {
  await fn();
  console.log('  ✓ ' + name);
}

(async () => {
  await test('BYOK 请求形态', () => {
    const r = A.buildRequest(BYOK, MSG, {});
    assert.equal(r.mode, 'byok');
    assert.equal(r.url, 'https://api.test/v1/chat/completions');
    assert.equal(r.headers.Authorization, 'Bearer sk-test-secret');
    assert.equal(r.headers['X-Invite-Code'], undefined);
    assert.equal(r.body.model, 'm-test');
    assert.equal(r.body.base, undefined);
    assert.equal(r.body.stream, true);
    assert.equal(r.body.temperature, 0.6);
    assert.equal(r.body.messages, MSG);
  });

  await test('代理请求形态与凭证排除', () => {
    const r = A.buildRequest(PROXY, MSG, { temp: 0.2 });
    assert.equal(r.mode, 'proxy');
    assert.equal(r.url, 'https://px.test/api/chat');
    assert.equal(r.headers['X-Invite-Code'], 'inv-123');
    assert.equal(r.headers.Authorization, undefined);
    assert.equal(r.body.model, 'px-model');
    assert.equal(r.body.base, 'https://up.test/v1');
    assert.equal(r.body.temperature, 0.2);
    const wire = r.url + JSON.stringify(r.headers) + JSON.stringify(r.body);
    assert.equal(wire.indexOf('sk-should-not-leak'), -1);
    assert.equal(wire.indexOf('Bearer'), -1);
  });

  await test('缺少配置会被拒绝', () => {
    assert.throws(() => A.buildRequest({ mode: 'byok', byok: { key: '', base: 'x' } }, MSG, {}), /API Key/);
    assert.throws(() => A.buildRequest({ mode: 'proxy', proxy: { url: 'https://px.test' } }, MSG, {}), /邀请码/);
    assert.throws(() => A.buildRequest({ mode: 'nope' }, MSG, {}), /未知/);
    assert.throws(() => A.buildRequest(BYOK, [], {}), /messages/);
  });

  await test('SSE 分片、CRLF 与 [DONE]', () => {
    let p = A.parseSseChunk('', 'data: {"a":');
    assert.deepEqual(p.events, []);
    p = A.parseSseChunk(p.buffer, '1}\n\ndata: [DONE]\n\n');
    assert.deepEqual(p.events, ['{"a":1}', '[DONE]']);
    p = A.parseSseChunk('', 'data: a\r\ndata: b\r\n\r\n');
    assert.deepEqual(p.events, ['a', 'b']);
    p = A.parseSseChunk('', 'event: message\ndata: x\npartial');
    assert.deepEqual(p.events, ['x']);
    assert.equal(p.buffer, 'partial');
  });

  await test('代理错误归一化', () => {
    let e = A.normalizeError(401, { error: 'INVALID_INVITE' }, 'Unauthorized', 'proxy');
    assert.equal(e.code, 'auth');
    assert.ok(/邀请码/.test(e.message));
    e = A.normalizeError(402, { error: 'QUOTA_EXCEEDED' }, 'Payment Required', 'proxy');
    assert.equal(e.code, 'quota');
    assert.ok(/额度/.test(e.message));
    e = A.normalizeError(429, { error: 'RATE_LIMITED', retryAfter: 30 }, 'Too Many Requests', 'proxy');
    assert.equal(e.code, 'rate_limit');
    assert.ok(/30/.test(e.message));
    e = A.normalizeError(500, { error: 'NO_UPSTREAM_KEY' }, 'Internal Server Error', 'proxy');
    assert.equal(e.code, 'provider');
    assert.ok(/DEEPSEEK_KEY/.test(e.message));
    e = A.normalizeError(500, { error: { message: 'boom' } }, 'Internal Server Error', 'byok');
    assert.equal(e.code, 'provider');
    assert.ok(/boom/.test(e.message));
  });

  await test('流式成功：回调与 usage', async () => {
    let captured = null;
    const fetchImpl = async (url, init) => {
      captured = { url, init };
      return sse([
        'data: {"choices":[{"delta":{"content":"先看"}}]}\n\n',
        'data: {"choices":[{"delta":{"content":"定义"}}],"usage":{"prompt_tokens":3,"completion_tokens":2}}\n\n',
        'data: [DONE]\n\n'
      ]);
    };
    const chunks = [];
    let usage = null;
    const full = await A.request(fetchImpl, BYOK, MSG, {
      onChunk: t => chunks.push(t),
      onUsage: u => { usage = u; }
    });
    assert.equal(full, '先看定义');
    assert.deepEqual(chunks, ['先看', '先看定义']);
    assert.deepEqual(usage, { prompt_tokens: 3, completion_tokens: 2 });
    assert.equal(captured.url, 'https://api.test/v1/chat/completions');
    assert.equal(captured.init.headers.Authorization, 'Bearer sk-test-secret');
  });

  await test('代理流式请求不泄漏 Key', async () => {
    let captured = null;
    const fetchImpl = async (url, init) => {
      captured = { url, init };
      return sse(['data: {"choices":[{"delta":{"content":"好"}}]}\n\n', 'data: [DONE]\n\n']);
    };
    const full = await A.request(fetchImpl, PROXY, MSG, {});
    assert.equal(full, '好');
    const wire = captured.url + JSON.stringify(captured.init.headers) + captured.init.body;
    assert.equal(wire.indexOf('sk-should-not-leak'), -1);
    assert.equal(captured.init.headers.Authorization, undefined);
  });

  await test('HTTP 错误被拒绝', async () => {
    await assert.rejects(
      () => A.request(async () => ({ ok: false, status: 402, statusText: 'Payment Required', json: async () => ({ error: 'QUOTA_EXCEEDED' }) }), PROXY, MSG, {}),
      e => e.code === 'quota' && /额度/.test(e.message)
    );
  });

  await test('取消请求', async () => {
    const ac = new AbortController();
    const p = A.request(hangingFetch, BYOK, MSG, { signal: ac.signal });
    setTimeout(() => ac.abort(), 10);
    await assert.rejects(p, e => e.code === 'cancelled');
  });

  await test('超时请求', async () => {
    await assert.rejects(
      () => A.request(hangingFetch, BYOK, MSG, { timeoutMs: 20 }),
      e => e.code === 'timeout' && /超时/.test(e.message)
    );
  });

  await test('空响应返回空字符串', async () => {
    const full = await A.request(async () => sse([]), BYOK, MSG, {});
    assert.equal(full, '');
  });

  console.log('ai transport tests passed');
})().catch(e => {
  console.error(e);
  process.exit(1);
});
