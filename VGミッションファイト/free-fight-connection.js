const FreeFightConnection = (() => {
  const service = document.querySelector('meta[name="free-fight-service"]')?.content;
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  const base = new URL(!local && location.protocol === 'https:' && service ? service : '../free-fight-api/', location.href);
  const tokenKey = code => 'vg.freeFight.room.' + code;

  async function request(path, {payload, auth, signal} = {}) {
    const headers = {};
    if (auth) headers.Authorization = 'Bearer ' + auth;
    if (payload) headers['Content-Type'] = 'application/json';
    const response = await fetch(new URL(path, base), {
      method:payload ? 'POST' : 'GET', headers, body:payload ? JSON.stringify(payload) : undefined, signal, cache:'no-store'
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result) {
      const error = new Error(result?.message || 'オンライン対戦サーバーに接続できません。');
      error.status = response.status;
      throw error;
    }
    return result;
  }

  async function watch(code, token, signal, {revision, update, reconnect, lost}) {
    while (!signal.aborted) {
      try {
        const next = await request(code + '?since=' + revision(), {auth:token, signal});
        if (!signal.aborted) update(next);
      } catch (error) {
        if (signal.aborted) return;
        if ([401, 404].includes(error.status)) {
          sessionStorage.removeItem(tokenKey(code));
          lost(error);
          return;
        }
        reconnect();
        await new Promise(resolve => setTimeout(resolve, 1600));
      }
    }
  }

  return {request, watch, tokenKey, validCode:code => /^[A-HJ-NP-Z2-9]{8}$/.test(code)};
})();
