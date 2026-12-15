// Read-only Bilibili requests. Only callers in the isolated world choose paths.
const blApi = (() => {
  'use strict';
  async function read(url, params, signal) {
    url.search = new URLSearchParams(params);
    const timeout = AbortSignal.timeout(11000);
    const response = await fetch(url, {
      credentials: 'include',
      redirect: 'error',
      cache: 'no-store',
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout
    });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const body = await response.json();
    if (body?.code !== 0 || !body.data || body.data.v_voucher)
      throw new Error(body?.code === -101 ? 'login' : body?.data?.v_voucher ? 'verify' : 'unavailable');
    return body.data;
  }
  function get(path, params = {}, signal) {
    return read(new URL('https://api.bilibili.com/x/' + path), params, signal);
  }
  function live(path, params = {}, signal) {
    return read(new URL('https://api.live.bilibili.com/' + path), params, signal);
  }
  function explain(error) {
    if (error?.message === 'login') return '请先在原版页面登录。';
    if (error?.message === 'verify') return '请先在原版页面完成验证。';
    if (error?.name === 'TimeoutError') return '请求超时，请重试。';
    return '暂时无法读取。';
  }
  function search(keyword, page, order = 'totalrank', duration = '0', signal) {
    return get(
      'web-interface/search/type',
      { search_type: 'video', keyword, page, order, duration },
      signal
    ).then((data) => {
      if (!Array.isArray(data.result) || Number(data.page) !== page) throw new Error();
      return data;
    });
  }
  return Object.freeze({ get, live, explain, search });
})();
