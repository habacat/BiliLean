const start=require('./start.cjs'),assert=require('node:assert/strict');
const channel=process.argv[2]||'chrome';
(async()=>{const ctx=await start();try{
const p=ctx.pages()[0];p.setDefaultTimeout(9000);
await p.goto('https://www.bilibili.com/video/BV1PUCHzwE2x/',{waitUntil:'domcontentloaded',timeout:25000});
await p.waitForSelector('.bili-header__bar');await p.waitForTimeout(1800);await require('./guest.cjs')(p);
const widths=[1000,1100,1280,1440,1660,1920,2560,1280];
for(const width of widths) {
 await p.setViewportSize({width,height:920});
 await p.waitForTimeout(390);
 const box=await p.evaluate(()=>{
 const panel=document.querySelector('.up-info--right'),follow=document.querySelector('.upinfo-btn-panel .follow-btn'),title=document.querySelector('.video-info-title');
 const bottom=sel=>document.querySelector(sel).getBoundingClientRect().bottom;
 return {width:document.documentElement.clientWidth,overflow:panel.scrollHeight-panel.clientHeight,overflowX:panel.scrollWidth-panel.clientWidth,button:follow.scrollHeight-follow.clientHeight,
 delta:bottom('.video-info-container')-bottom('.up-panel-container'),prefix:getComputedStyle(title,'::before').content,pad:getComputedStyle(title).paddingLeft};
 });
 console.log('geometry',box);assert.ok(box.overflow<=1&&box.overflowX<=1&&box.button<=1&&Math.abs(box.delta)<=1.1&&box.prefix==='none'&&box.pad==='0px');
 const margins=[];
 for(const id of ['history','dynamic','fav','message']){
  const el=p.locator('.bili-header__bar .right-entry__item').filter({has:p.locator('[data-idx='+id+']')}).first();
  await el.locator('[data-idx='+id+']').hover();
  const panel=el.locator('.v-popover-content').first();
  await panel.waitFor({timeout:3500});await p.waitForTimeout(240);
  const margin=await panel.evaluate(el=>{
   const r=el.getBoundingClientRect();return Math.floor(Math.min(document.documentElement.clientWidth-r.right,r.left));
  });
  margins.push(margin);
  if(id==='history'&&width===1660)await p.screenshot({path:'.work/'+channel+'-13-menu.png'});
  assert.ok(margin>=6,id+' overflow: '+margin);
  await p.mouse.move(20,280);
 }
 console.log('menu margins',margins);
}
}finally{await ctx.close()}})()
