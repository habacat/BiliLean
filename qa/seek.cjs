const start=require('./start.cjs'),assert=require('node:assert/strict');
const prefix='.work/'+process.argv[2]+'-132-';
(async()=>{const ctx=await start();try{
 const p=ctx.pages()[0];p.setDefaultTimeout(18000);
 const panel=await ctx.newPage();await panel.goto(ctx.popupURL);
 await panel.waitForSelector('#enabled:enabled');await p.bringToFront();
 await p.goto('https://www.bilibili.com/video/BV1gA1LzxENZ/?',{waitUntil:'domcontentloaded',timeout:30000});
 await p.waitForFunction(()=>document.querySelector('video')?.readyState>=2&&document.querySelector('.bpx-player-progress-area .bpx-player-progress'));
 await p.waitForTimeout(1800);await require('./guest.cjs')(p);
 const video=p.locator('.bpx-player-video-wrap video').first(),area=p.locator('.bpx-player-video-area').first();
 const track=p.locator('.bpx-player-progress-area .bpx-player-progress').first();
 const state=()=>p.evaluate(()=>{
  function shown(sel){
   let e=document.querySelector(sel);if(!e?.getClientRects().length)return false;
   for(;e;e=e.parentElement){const s=getComputedStyle(e);if(+s.opacity===0||s.visibility==='hidden'||s.display==='none')return false}
   return true;
  }
  return [shown('.bpx-player-progress-area .bpx-player-progress-schedule'),shown('.bpx-player-control-bottom'),shown('.bpx-player-shadow-progress-area .bpx-player-progress-schedule'),shown('.bpx-player-pbp > svg'),shown('.bpx-player-top-wrap')];
 });
 const check=async(name,want)=>{const got=await state();console.log(name,got);assert.deepEqual(got.slice(0,want.length),want)};
 await p.mouse.move(12,95);await p.waitForTimeout(200);await check('outside',[false,false,false]);
 for(const full of [false,true]){
  if(full){await p.keyboard.press('f');await p.waitForFunction(()=>document.fullscreenElement!==null);await p.waitForTimeout(550)}
  const b=await area.boundingBox();
  await p.mouse.move(b.x+b.width*.5,b.y+b.height*.43);await p.waitForTimeout(3400);
  await check('picture after idle',[false,false,true]);
  const edge=p.locator('.bpx-player-shadow-progress-area .bpx-player-progress-schedule').first();
  async function edgeState(){
   const bar=await edge.boundingBox();
   const offset=b.y+b.height-bar.y-bar.height;
   const heat=await area.locator('.bpx-player-pbp > svg').first().boundingBox();
   console.log('heatmap',heat);
   assert.ok(heat && Math.abs(heat.y+heat.height-bar.y)<.6 && (full ? heat.height>=20 && heat.height<=28 : heat.height<=10.1));
   const fill=await edge.locator('.bpx-player-progress-schedule-current').boundingBox();
   const progress=await video.evaluate(v=>v.currentTime/v.duration);
   console.log({full,offset,height:bar.height,ratio:fill.width/bar.width,progress});
   assert.ok(Math.abs(offset)<.6 && bar.height>0 && bar.height<=2.1 && bar.width>b.width*.95);
   assert.ok(Math.abs(fill.width/bar.width-progress)<.005);
  }
  await edgeState();
  if(full){
   await area.locator('.bpx-player-top-left-title').first().waitFor({state:'attached'});
   await check('idle fullscreen',[false,false,true,true,false]);
   for(const [progress,heat] of [[false,true],[true,false],[false,false],[true,true]]){
    for(const [id,value] of [['fullscreenProgress',progress],['fullscreenHeatmap',heat]]){
     await panel.locator('#'+id).setChecked(value);
     await panel.waitForSelector('#enabled:enabled');
    }
    await p.mouse.move(b.x+b.width*.5,b.y+b.height-14);await p.waitForTimeout(260);
    await check('bottom controls remain usable',[true,true,false,true,false]);
    await p.mouse.move(b.x+b.width*.48,b.y+b.height*.42);await p.waitForTimeout(320);
    await check('fullscreen settings',[false,false,progress,heat,false]);
    if(!progress&&heat){
     const svg=await area.locator('.bpx-player-pbp > svg').first().boundingBox();
     assert.ok(Math.abs(svg.y+svg.height-b.y-b.height)<.6);
    }
   }
  }
  await p.screenshot({path:prefix+(full?'full-picture':'picture')+'.png',clip:{x:b.x,y:b.y+b.height-112,width:b.width,height:112}});
  const r=await track.boundingBox();assert.ok(r.width>b.width*.8&&r.height>=2);
  const y=r.y+r.height/2+(full?0:-5);
  await p.mouse.move(r.x+r.width*.15,y);await p.waitForTimeout(280);
  await check('hover track',[true,true,false]);
  const target=await p.evaluate(([x,y])=>document.elementFromPoint(x,y).closest('.bpx-player-progress-wrap')?.className,[r.x+r.width*.15,y]);console.log('hit',target);assert.ok(target);
  const to=full ? 0.27 : 0.64;
  const before=await video.evaluate(v=>({t:v.currentTime,d:v.duration,paused:v.paused}));
  await p.mouse.down();await p.mouse.move(r.x+r.width*to,y,{steps:18});await p.waitForTimeout(250);await p.mouse.up();
  await p.waitForTimeout(950);
  const after=await video.evaluate(v=>({t:v.currentTime,d:v.duration,paused:v.paused}));
  console.log({full,before,after,to});assert.ok(Math.abs(after.t-after.d*to)<Math.max(3,after.d*.012));
  // Native Bilibili resumes playback when scrubbing from pause.
  if(!before.paused)assert.equal(after.paused,false);
  await p.mouse.move(b.x+b.width*.55,b.y+b.height-15);await p.waitForTimeout(3300);await check('bottom after idle',[true,true,false]);
  await p.screenshot({path:prefix+(full?'full':'seek')+'.png',clip:{x:b.x,y:b.y+b.height-112,width:b.width,height:112}});
  await p.mouse.move(b.x+b.width*.52,b.y+b.height*.44);
  await p.waitForTimeout(320);await check('back to picture',[false,false,true]);await edgeState();
  await p.screenshot({path:prefix+(full?'full-edge':'edge')+'.png',clip:{x:b.x,y:b.y+b.height-112,width:b.width,height:112}});
  if(!full)await video.evaluate(v=>v.pause());
 }
}finally{await ctx.close()}})()
