/* AI Study Buddy. AI transport boundary: BYOK/proxy, SSE, cancel, timeout, errors.
   See LICENSE for terms. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.AITransport = api;
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';

  const VERSION = 'ai-transport-v1';
  const DEFAULT_TIMEOUT_MS = 120000;
  const PROXY_MODEL = 'deepseek-flash';
  const PROXY_BASE = 'https://api.deepseek.com/v1';

  function error(code, message, cause) {
    const e = new Error(message);
    e.code = code;
    if (cause) e.cause = cause;
    return e;
  }

  function trimBase(value) {
    return String(value || '').replace(/\/+$/, '');
  }

  function normalizeConfig(input) {
    if (!input || typeof input !== 'object') throw error('invalid_config', '缺少 AI 配置');
    if (input.mode === 'proxy') {
      const p = input.proxy || {};
      if (!p.url || !p.invite) throw error('invalid_config', '代理地址和邀请码都要填');
      return Object.freeze({
        mode: 'proxy',
        proxy: Object.freeze({
          url: trimBase(p.url),
          invite: String(p.invite),
          model: String(p.model || PROXY_MODEL),
          base: String(p.base || PROXY_BASE)
        })
      });
    }
    if (input.mode === 'byok') {
      const b = input.byok || {};
      if (!b.key || !b.base) throw error('invalid_config', '接口地址和 API Key 都要填');
      return Object.freeze({
        mode: 'byok',
        byok: Object.freeze({
          key: String(b.key),
          base: trimBase(b.base),
          model: String(b.model || '')
        })
      });
    }
    throw error('invalid_config', '未知的 AI 配置模式：' + input.mode);
  }

  function buildRequest(config, messages, options) {
    const cfg = normalizeConfig(config);
    const opts = options || {};
    if (!Array.isArray(messages) || messages.length === 0) {
      throw error('invalid_request', 'messages 不能为空');
    }
    const temperature = opts.temp === undefined ? 0.6 : opts.temp;
    const timeoutMs = opts.timeoutMs === undefined ? DEFAULT_TIMEOUT_MS : opts.timeoutMs;
    if (cfg.mode === 'proxy') {
      return Object.freeze({
        mode: 'proxy',
        url: cfg.proxy.url + '/api/chat',
        headers: Object.freeze({
          'Content-Type': 'application/json',
          'X-Invite-Code': cfg.proxy.invite
        }),
        body: Object.freeze({
          model: cfg.proxy.model,
          base: cfg.proxy.base,
          messages: messages,
          temperature: temperature,
          stream: true
        }),
        timeoutMs: timeoutMs
      });
    }
    return Object.freeze({
      mode: 'byok',
      url: cfg.byok.base + '/chat/completions',
      headers: Object.freeze({
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + cfg.byok.key
      }),
      body: Object.freeze({
        model: cfg.byok.model,
        messages: messages,
        temperature: temperature,
        stream: true
      }),
      timeoutMs: timeoutMs
    });
  }

  function parseSseChunk(buffer, chunk) {
    const text = String(buffer || '') + String(chunk || '');
    const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const lines = normalized.split('\n');
    const remainder = lines.pop();
    const events = [];
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      if (line.indexOf('data:') !== 0) continue;
      let value = line.slice(5);
      if (value.charAt(0) === ' ') value = value.slice(1);
      events.push(value);
    }
    return { buffer: remainder, events: events };
  }

  function normalizeError(status, payload, statusText, mode) {
    const code = status === 401 ? 'auth'
      : status === 402 ? 'quota'
      : status === 429 ? 'rate_limit'
      : status === 403 ? 'forbidden'
      : status === 502 ? 'upstream'
      : status >= 500 ? 'provider'
      : 'http';
    const body = payload && payload.error;
    const detail = body && body.message ? body.message : (typeof body === 'string' ? body : '');
    if (mode === 'proxy') {
      let message;
      if (status === 401) message = '邀请码不对或已失效（401）。到「设置 · 课堂代理」核对，或清空代理地址改回自己填 Key。';
      else if (status === 402) message = '这个邀请码的免费额度用完了（402）。找发码的人续额度；也可以清空代理地址，改用自己的 API Key 继续学。';
      else if (status === 429) message = '问得太快了（429），代理每分钟限 ' + ((payload && payload.retryAfter) || 60) + ' 次左右，缓一下再发。';
      else if (status === 403) message = '当前网址不在代理的允许列表里（403）。只有主站和 GitHub 体验版被放行。';
      else if (body === 'NO_UPSTREAM_KEY') message = '代理服务端还没配模型 Key（500），让管理员设置 DEEPSEEK_KEY。';
      else if (status === 502) message = '代理连不上模型服务（502），稍后再试。';
      else if (body === 'UPSTREAM_NOT_ALLOWED') message = '代理不允许这个上游地址（400），检查设置里的接口地址。';
      else message = '代理返回错误：' + (statusText || status) + (detail ? ' ' + detail : '');
      const e = error(code, message);
      e.status = status;
      return e;
    }
    const e = error(code, (status + ' ' + (statusText || '') + (detail ? ' ' + detail : '')).trim());
    e.status = status;
    return e;
  }

  async function readStream(response, onChunk, onUsage) {
    if (!response || !response.body || typeof response.body.getReader !== 'function') {
      throw error('invalid_response', '模型没有返回可读取的流');
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let full = '';
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      const parsed = parseSseChunk(buffer, decoder.decode(part.value, { stream: true }));
      buffer = parsed.buffer;
      for (let i = 0; i < parsed.events.length; i += 1) {
        const payload = parsed.events[i];
        if (payload === '[DONE]') continue;
        let data;
        try { data = JSON.parse(payload); } catch (_) { continue; }
        const delta = data && data.choices && data.choices[0] && data.choices[0].delta && data.choices[0].delta.content;
        if (delta) {
          full += delta;
          if (typeof onChunk === 'function') onChunk(full);
        }
        if (data && data.usage && typeof onUsage === 'function') onUsage(data.usage);
      }
    }
    return full;
  }

  async function request(fetchImpl, config, messages, options) {
    if (typeof fetchImpl !== 'function') throw error('invalid_config', '缺少 fetch 实现');
    const opts = options || {};
    const req = buildRequest(config, messages, opts);
    const controller = new AbortController();
    let timedOut = false;
    let timer = null;
    const external = opts.signal;

    function abortByExternal() {
      try { controller.abort(); } catch (_) {}
    }
    if (external) {
      if (external.aborted) abortByExternal();
      else if (typeof external.addEventListener === 'function') {
        external.addEventListener('abort', abortByExternal, { once: true });
      }
    }
    if (req.timeoutMs > 0) {
      timer = setTimeout(function () {
        timedOut = true;
        try { controller.abort(); } catch (_) {}
      }, req.timeoutMs);
    }
    function cleanup() {
      if (timer) { clearTimeout(timer); timer = null; }
      if (external && typeof external.removeEventListener === 'function') {
        external.removeEventListener('abort', abortByExternal);
      }
    }

    try {
      let response;
      try {
        response = await fetchImpl(req.url, {
          method: 'POST',
          signal: controller.signal,
          headers: req.headers,
          body: JSON.stringify(req.body)
        });
      } catch (e) {
        if (timedOut) throw error('timeout', '请求超时（' + Math.round(req.timeoutMs / 1000) + ' 秒）', e);
        if (e && e.name === 'AbortError') throw error('cancelled', '请求已取消', e);
        if (req.mode === 'proxy') {
          throw error('network', '连不上课堂代理（' + normalizeConfig(config).proxy.url + '）。检查地址是不是 HTTPS；也可以到「设置」清空代理地址，继续用自己填的 API Key。', e);
        }
        throw e;
      }
      if (!response.ok) {
        let payload = null;
        try { payload = await response.json(); } catch (_) {}
        throw normalizeError(response.status, payload, response.statusText, req.mode);
      }
      return await readStream(response, opts.onChunk, opts.onUsage);
    } catch (e) {
      if (timedOut && (!e || e.code !== 'timeout')) {
        throw error('timeout', '请求超时（' + Math.round(req.timeoutMs / 1000) + ' 秒）', e);
      }
      if (e && e.name === 'AbortError' && !e.code) throw error('cancelled', '请求已取消', e);
      throw e;
    } finally {
      cleanup();
    }
  }

  return Object.freeze({
    VERSION: VERSION,
    DEFAULT_TIMEOUT_MS: DEFAULT_TIMEOUT_MS,
    PROXY_MODEL: PROXY_MODEL,
    PROXY_BASE: PROXY_BASE,
    normalizeConfig: normalizeConfig,
    buildRequest: buildRequest,
    parseSseChunk: parseSseChunk,
    normalizeError: normalizeError,
    request: request
  });
});
