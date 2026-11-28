/* Give a regression scenario its own deployment configuration. All other
 * requests still go through that scenario's original fetch implementation. */
module.exports = function withSite(win, edition, enabledPacks = []) {
  const fetchResource = win.fetch;
  win.fetch = (url, options) => {
    if (url === 'site-config.json') {
      return Promise.resolve({
        ok: true,
        json: async () => ({ edition, enabledPacks, proxyBaseUrl: '' })
      });
    }
    if (fetchResource) return fetchResource.call(win, url, options);
    return Promise.reject(new Error('测试未提供资源 ' + url));
  };
};
