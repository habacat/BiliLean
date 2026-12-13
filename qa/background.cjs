// Playwright keeps all tabs focused by default. Leave native Chrome tab visibility intact for this test.
const hook = require('node:module').registerHooks({
  load(url, context, next) {
    const out = next(url,context);
    if (url.endsWith('/playwright-core/lib/coreBundle.js')) {
      const source = Buffer.from(out.source).toString();
      const changed = source.replace('send("Emulation.setFocusEmulationEnabled", { enabled: true })',
                                     'send("Emulation.setFocusEmulationEnabled", { enabled: false })');
      if (source === changed) throw new Error('Check the Playwright version used by this test.');
      return {...out,source:changed};
    }
    return out;
  }
});
const start=require('./start.cjs'),assert=require('node:assert/strict');
(async()=>{
const ctx=await start();
try{
 const worker=ctx.serviceWorkers()[0];
 // Emulate a 1.2 installation which saved its default pause flag.
 await worker.evaluate(()=>chrome.storage.local.set({pause:true}));
 const p=ctx.pages()[0];await p.goto('https://www.bilibili.com/',{waitUntil:'domcontentloaded'});
 const links=p.locator('#bl-home article > a');
 const net=[];
 ctx.on('request',r=>{if(r.url().includes('/video/')||r.url().includes('.m4s'))net.push(r.url().split('?')[0])});
 for(const opts of [{modifiers:['Control']},{button:'middle'}]){
  const promise=ctx.waitForEvent('page',{timeout:9000});
  const dest=await links.first().getAttribute('href');
  await links.first().click(opts);
  const q=await promise;
  await q.waitForLoadState('domcontentloaded');await p.waitForTimeout(800);
  console.log('queued',q.url().split('#')[0],ctx.pages().length,net.length);
  assert.equal(ctx.pages().length,2);
  assert.ok(q.url().startsWith(ctx.waitURL+'#'));
  assert.equal(net.length,0);
  if(opts.button){
   const expected=new URL(dest,'https://www.bilibili.com');
   const navigation=q.waitForRequest(r=>r.isNavigationRequest() && r.url()===expected.href,{timeout:17000});
   await q.bringToFront();await navigation;
   await q.waitForURL(u=>(u.origin===expected.origin && u.pathname.replace(/\/$/,'')===expected.pathname.replace(/\/$/,'') && u.search===expected.search && u.hash===expected.hash) || (u.origin===expected.origin && u.pathname.startsWith('/festival/') &&
     u.searchParams.get('bvid')===expected.pathname.split('/')[2]),{timeout:17000,waitUntil:'commit'});
   console.log('activated',q.url(),net.length);
  }
  await q.close();
 }
 await p.bringToFront(); await p.waitForFunction(()=>!document.hidden);
 await p.goto('https://www.bilibili.com/video/BV1J2CBzqEo8/',{waitUntil:'domcontentloaded'});
 const state=()=>p.evaluate(()=>[document.hidden,document.querySelector('video')?.paused,document.querySelector('video')?.currentTime]);
 await p.bringToFront();
 await p.waitForFunction(()=>document.querySelector('video')?.readyState>=2,null,{timeout:18000});
 await p.waitForTimeout(1400);
 await p.waitForTimeout(1500);await require('./guest.cjs')(p);
 console.log('before',await state(),await p.title());
 // Start playback via the player when the site or browser declines autoplay.
 await p.locator('.bpx-player-video-wrap video').first().waitFor({state:'attached'});
 if ((await state())[1]) {
  const b=await p.locator('.bpx-player-video-area').first().boundingBox();
  await p.mouse.click(b.x+b.width*.45,b.y+b.height*.4);
 }
 await p.waitForFunction(()=>document.querySelector('video')?.currentTime>0.3,null,{timeout:15000});
 const other=await ctx.newPage();
 await other.bringToFront();await other.waitForTimeout(800);
 const hidden=await state();console.log('hidden',hidden);
 assert.deepEqual(hidden.slice(0,2),[true,false]);
 await other.waitForTimeout(850);
 assert.ok((await state())[2]>hidden[2]+.2);
 await p.bringToFront();await p.waitForTimeout(1000);
 const resumed=await state();console.log('resumed',resumed);
 assert.deepEqual(resumed.slice(0,2),[false,false]);
 assert.ok(resumed[2]>hidden[2]+.2);
 const browser=await ctx.browser().newBrowserCDPSession();
 const {targetInfo}=await (await ctx.newCDPSession(p)).send('Target.getTargetInfo');
 const {windowId}=await browser.send('Browser.getWindowForTarget',{targetId:targetInfo.targetId});
 const bounds=state=>browser.send('Browser.setWindowBounds',{windowId,bounds:{windowState:state}});
 const beforeMin=await state();
 await bounds('minimized');await new Promise(r=>setTimeout(r,1500));
 const mini=await state();const actual=(await browser.send('Browser.getWindowBounds',{windowId})).bounds.windowState;
 console.log('minimize',actual,beforeMin,mini);
 await bounds('normal');await p.bringToFront();await p.waitForTimeout(600);
 assert.equal(actual,'minimized');
 assert.equal(mini[1],false);assert.ok(mini[2]>beforeMin[2]+.25);
 await p.evaluate(()=>document.querySelector('video').pause());
 await other.bringToFront();await other.waitForTimeout(500);await p.bringToFront();await p.waitForTimeout(600);
 console.log('manual pause',await state());assert.equal((await state())[1],true);
}finally{await ctx.close()}
})()
