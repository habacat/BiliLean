const dismissGuestPrompt = async (p) => {
  const close = p
    .locator(
      '.bili-mini-close-icon:visible,.bili-mini-login .close:visible,.bili-mini-close:visible,.bili-mini-login-wrap [class*=close]:visible,.bili-mini-content [class*=close]:visible'
    )
    .first();
  if (await close.count()) {
    console.log('closing site sign-in prompt in isolated guest test');
    await close.click({ timeout: 3000 });
    await p.waitForTimeout(550);
  }
  const hit = await p.evaluate(() => {
    const r = document.querySelector('.bpx-player-video-area')?.getBoundingClientRect();
    if (!r) return null;
    const e = document.elementFromPoint(r.x + r.width * 0.5, r.y + r.height * 0.41);
    return e && [e.tagName, e.className];
  });
  if (hit) console.log('surface', hit);
};
module.exports = dismissGuestPrompt;
