const assert=require('node:assert/strict');
const start=require('./start.cjs');
(async()=>{
 const ctx=await start();
 try{
 const p=ctx.pages()[0];p.setDefaultTimeout(12000);
 const rate=()=>p.locator('video').first().evaluate(v=>v.playbackRate);
 const address='https://www.bilibili.com/video/BV1TmCWz6ErT/';
 const visit=async url=>{
   await p.goto(url,{waitUntil:'domcontentloaded',timeout:26000});
   await p.waitForSelector('video',{state:'attached'});
   await p.waitForFunction(()=>document.querySelector('video').readyState>0);
   await p.waitForTimeout(1100);
   console.log('visit',await rate(),await p.title());
 };
 const press=async (k,r)=>{
   await p.keyboard.press(k);await p.waitForTimeout(180);const actual=await rate();
   console.log(k,actual);assert.ok(Math.abs(actual-r)<.0001);
 };
 await visit(address);
 await press('v',1.1);await press('v',1.2);await press('x',1.1);await press('z',1);await press('z',1.1);
 await p.evaluate(()=>{const input=document.createElement('input');input.id='qa-input';document.body.prepend(input);input.focus()});
 await p.keyboard.type('vxzf');assert.equal(await p.locator('#qa-input').inputValue(),'vxzf');
 assert.equal(await rate(),1.1);await p.evaluate(()=>document.activeElement.blur());
 for(const expected of [true,false]){
  await p.keyboard.press('f');await p.waitForTimeout(650);
  console.log('fullscreen',await p.evaluate(()=>document.fullscreenElement?.className));
  assert.equal(await p.evaluate(()=>!!document.fullscreenElement),expected);
 }
 await press('v',1.2);
 await visit(address+'?p=1');assert.equal(await rate(),1.2);
 await press('z',1);
 await visit('https://www.bilibili.com/video/BV1J2CBzqEo8/');
 assert.equal(await rate(),1);await press('z',1.2);
 console.log('saved',await ctx.serviceWorkers()[0].evaluate(()=>chrome.storage.local.get('speed')));
 }finally{await ctx.close()}
})()
