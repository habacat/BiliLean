const start=require('./start.cjs'),assert=require('node:assert/strict');
const channel=process.argv[2]||'chrome',prefix='.work/'+channel+'-13-';
(async()=>{
 const ctx=await start();
 try{
 const p=ctx.pages()[0],pop=await ctx.newPage();
 p.setDefaultTimeout(16000);
 await pop.goto(ctx.popupURL);
 await pop.waitForSelector('#enabled:enabled');
 assert.equal(await pop.locator('#pauseWhenHidden').isChecked(),false);
 await pop.setViewportSize({width:336,height:630});
 const clip=await pop.locator('body').boundingBox();assert.ok(clip.height<=600);
 await pop.screenshot({path:prefix+'panel.png',clip});
 await p.bringToFront();
 const theme=async name=>{
  await pop.locator('input[value='+name+']').check();
  await p.waitForSelector('html[data-bl-theme='+name+']',{state:'attached'});
  await p.waitForTimeout(300);
 };
 const snap=async name=>p.screenshot({path:prefix+name+'.png'});
 await p.goto('https://www.bilibili.com/',{waitUntil:'domcontentloaded'});
 await p.waitForSelector('#bl-theme');await p.waitForTimeout(1400);
 await snap('home');await p.selectOption('#bl-theme','gray');await p.waitForSelector('html[data-bl-theme=gray]');await p.waitForTimeout(250);await snap('grayHome');
 await pop.reload();await pop.waitForSelector('#enabled:enabled');
 assert.ok(await pop.locator('[value=gray]').isChecked());
 await pop.screenshot({path:prefix+'grayPanel.png',clip});
 await p.goto('https://www.bilibili.com/video/BV1J2CBzqEo8/',{waitUntil:'domcontentloaded',timeout:26000});
 await p.waitForSelector('.bpx-player-ctrl-full');await p.waitForFunction(()=>document.querySelector('video')?.readyState>=2);
 await p.waitForTimeout(1500);await require('./guest.cjs')(p);
 const vid=p.locator('.bpx-player-video-wrap video:not(.bpx-player-seamless-replacement)').first();
 await vid.evaluate(v=>{window.events=[];for(const n of ['play','pause'])v.addEventListener(n,()=>events.push(n))});
 const state=async tag=>{const x=await p.evaluate(()=>{
  const v=document.querySelector('.bpx-player-video-wrap video:not(.bpx-player-seamless-replacement)'),wrap=document.querySelector('.bpx-player-control-wrap'),b=wrap.querySelector('.bpx-player-control-bottom');
  return {paused:v.paused,full:!!document.fullscreenElement,bar:+getComputedStyle(wrap).opacity * +getComputedStyle(b).opacity,events:events.splice(0),theme:document.documentElement.dataset.blTheme,hover:wrap.matches(':hover')}});
  console.log(tag,x);return x};
 const box=()=>p.locator('.bpx-player-video-area').first().boundingBox();
 const center=async()=>{const b=await box();const pt=[b.x+b.width*.5,b.y+b.height*.41];await p.mouse.move(...pt);return pt};
 const bottom=async()=>{const b=await box();await p.mouse.move(b.x+b.width*.48,b.y+b.height-12);await p.waitForTimeout(200)};
 await center();await p.waitForTimeout(420);const init=await state('center');assert.equal(init.bar,0);
 await snap('grayMovie');
 await p.mouse.click(...await center());await p.waitForTimeout(660);
 const one=await state('single');assert.notEqual(one.paused,init.paused);assert.equal(one.events.length,1);
 await p.mouse.click(...await center());await p.waitForTimeout(660);
 const two=await state('single again');assert.equal(two.paused,init.paused);assert.equal(two.events.length,1);
 for(const full of [true,false]){
  await p.mouse.click(...await center());await p.waitForTimeout(full?350:450);
  await p.mouse.down({clickCount:2});await p.mouse.up({clickCount:2});await p.waitForTimeout(750);
  const dbl=await state('double');assert.equal(dbl.full,full);assert.equal(dbl.paused,init.paused);assert.deepEqual(dbl.events,[]);
  if(full)await snap('grayFull');
  await bottom();assert.equal((await state('bottom')).bar,1);
  await p.waitForTimeout(3100);assert.equal((await state('idle')).bar,1);
  await center();await p.waitForTimeout(150);assert.equal((await state('leave')).bar,0)
 }
 await bottom();await p.locator('.bpx-player-ctrl-play').first().click();await p.waitForTimeout(500);
 const native=await state('button');assert.notEqual(native.paused,init.paused);
 await p.mouse.dblclick(...await center(),{delay:60});await p.waitForTimeout(650);const paused=await state('double opposite');assert.equal(paused.full,true);assert.equal(paused.paused,native.paused);
 await p.keyboard.press('f');await p.waitForTimeout(500);assert.equal((await state('F')).full,false);
 await theme('night');await snap('movie');
 await theme('day');await snap('dayMovie');
 assert.equal(await p.evaluate(()=>getComputedStyle(document.documentElement).filter),'none');
 }finally{await ctx.close()}
})()
