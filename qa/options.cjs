const start=require('./start.cjs'),assert=require('node:assert/strict');
(async()=>{
 const ctx=await start();try{
 const p=ctx.pages()[0];p.setDefaultTimeout(8500);
 const w=ctx.serviceWorkers()[0];
 await p.waitForTimeout(600);
 await w.evaluate(async()=>{await chrome.storage.local.clear();await chrome.storage.local.set({dark:false,pause:true,speed:{current:1.3,last:1.3}})});
 const panel=await ctx.newPage();
 const errors=[];
 panel.on('pageerror',e=>{errors.push(e.message);console.log('error',e.message)});
 await panel.addInitScript(()=>{if (location.protocol==='chrome-extension:') chrome.runtime.sendMessage=()=>new Promise(()=>{})});
 await panel.goto(ctx.popupURL);await panel.waitForSelector('#enabled:enabled');
 const state=()=>panel.evaluate(()=>chrome.storage.local.get(null));
 console.log('migration',await state(),await panel.locator('footer').innerText());
 assert.equal(await panel.locator('[value=day]').isChecked(),true);
 assert.equal(await panel.locator('#pauseWhenHidden').isChecked(),false);
 assert.equal(await panel.locator('#autoplay').isChecked(),true);
 await w.evaluate(()=>chrome.storage.local.set({theme:'invalid-legacy-value'}));
 await panel.reload();await panel.waitForSelector('#enabled:enabled');
 assert.equal(await panel.locator('[value=day]').isChecked(),true);
 await w.evaluate(()=>chrome.storage.local.remove(['theme','dark']));
 await panel.reload();await panel.waitForSelector('#enabled:enabled');
 assert.equal(await panel.locator('[value=night]').isChecked(),true);
 assert.deepEqual(errors,[]);
 const click=async sel=>{await panel.locator(sel).click();await panel.waitForSelector('#enabled:enabled')};
 await click('input[value=gray]');assert.equal((await state()).theme,'gray');
 await click('#enabled');assert.equal((await state()).enabled,false);
 await click('#avatars');assert.equal((await state()).avatars,true);
 await click('#enabled');assert.equal((await state()).enabled,true);
 await click('#autoplay');assert.equal((await state()).autoplay,false);
 await panel.reload();await panel.waitForSelector('#enabled:enabled');
 assert.equal(await panel.locator('#autoplay').isChecked(),false);
 console.log('old settings, dead messaging, paused settings, theme, autoplay, reopen: pass');
 await p.bringToFront();
 const address='https://www.bilibili.com/video/BV1J2CBzqEo8/';
 const visit=async()=>{
  await p.goto(address,{waitUntil:'domcontentloaded',timeout:25000});
  await p.waitForFunction(()=>document.querySelector('video')?.readyState>=2,null,{timeout:16000});
  await p.waitForTimeout(2000);await require('./guest.cjs')(p);
 };
 const video=()=>p.evaluate(()=>{const v=document.querySelector('video');return [v.paused,v.currentTime,v.muted]});
 await visit();await p.waitForTimeout(800);
 const initial=await video();console.log('off',initial);assert.equal(initial[0],true);
 const b=await p.locator('.bpx-player-video-area').first().boundingBox();await p.mouse.click(b.x+b.width*.45,b.y+b.height*.45);
 await p.waitForFunction(()=>!document.querySelector('video').paused);
 await p.waitForTimeout(550);console.log('manual',await video());
 await click('#autoplay');assert.equal((await state()).autoplay,true);
 await p.bringToFront();await visit();await p.waitForFunction(()=>!document.querySelector('video').paused&&document.querySelector('video').currentTime>0.3);
 console.log('on',await video());
 await click('footer button');assert.equal((await state()).theme,'night');assert.equal((await state()).speed,null);
 console.log('reset: pass');
 } finally{await ctx.close()}
})()
