// Use the public header with a local sample account and the generic visitor image.
module.exports = async (p) => {
  await p.route('https://api.bilibili.com/x/web-interface/nav**', async (r) => {
    const u = new URL(r.request().url());
    if (!u.pathname.endsWith('/nav')) return r.continue();
    const guest = {
      data: { face: '//i0.hdslb.com/bfs/face/member/noface.jpg', wbi_img: { img_url: '', sub_url: '' } }
    };
    await r.fulfill({
      headers: {
        'Access-Control-Allow-Origin': 'https://www.bilibili.com',
        'Access-Control-Allow-Credentials': 'true'
      },
      json: {
        code: 0,
        message: '0',
        ttl: 1,
        data: {
          ...guest.data,
          isLogin: true,
          mid: 11223344,
          uname: '本地测试',
          money: 0,
          level_info: { current_level: 2, current_exp: 10, next_exp: 20 },
          vip: { status: 0, type: 0, label: {} },
          official: { role: 0 },
          officialVerify: { type: -1 },
          pendant: { pid: 0 },
          wallet: { bcoin_balance: 0 }
        }
      }
    });
  });
};
