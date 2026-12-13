const start=require('./start.cjs'),assert=require('node:assert/strict');
const prefix='.work/'+process.argv[2]+'-140-';
(async()=>{const ctx=await start();try{
 const p=ctx.pages()[0],w=ctx.serviceWorkers()[0];p.setDefaultTimeout(18000);
 const open=async()=>{await p.goto('https://www.bilibili.com/',{waitUntil:'domcontentloaded',timeout:28000});await p.waitForSelector('main article h3')};
 let fetches=0;p.on('request',r=>{if(['xhr','fetch','document'].includes(r.resourceType()))fetches++});
 await open();const mode=p.locator('#bl-layout'),modes=await mode.locator('option').evaluateAll(a=>a.map(x=>x.value));
 assert.equal(modes.length,8);
 const first=await p.locator('main article').first().elementHandle();
 const before=fetches;
 for(const width of [1440,980,390]){
  await p.setViewportSize({width,height:width===390?810:900});
  for(const style of modes){
   await mode.selectOption(style);await p.waitForTimeout(130);
   const d=await p.evaluate(()=>{
    const grid=document.querySelector('main'),art=grid.querySelector('article'),img=art.querySelector('img'),title=art.querySelector('h3'),meta=art.querySelector('.meta');
    const over=[document.documentElement,grid,...grid.querySelectorAll('article')].map(e=>e.scrollWidth-e.clientWidth);
    return {mode:grid.dataset.layout,width:innerWidth,cols:getComputedStyle(grid).gridTemplateColumns.split(' ').length,
     overflow:Math.max(...over),height:art.offsetHeight,image:img?.offsetWidth,title:title.offsetHeight,meta:meta.offsetHeight,count:grid.children.length,
     status:document.querySelector('.status').innerText};
   });
   console.log(JSON.stringify(d));assert.equal(d.mode,style);assert.ok(d.overflow<=1&&d.title>0&&d.meta>0&&d.height>0);
   assert.ok(await first.evaluate(a=>a===document.querySelector('main article')));
   if(style==='text')assert.equal(d.image,0);
   if(width!==980)await p.screenshot({path:prefix+width+'-'+style+'.png'});
  }
 }
 assert.equal(before,fetches);await p.waitForTimeout(210);
 assert.equal(await w.evaluate(async()=> (await chrome.storage.local.get('feedLayout')).feedLayout),'text');
 await open();assert.equal(await mode.inputValue(),'text');assert.equal(await p.locator('main article img[src]').count(),0);
 await mode.selectOption('standard');await p.waitForFunction(()=>document.querySelector('main article img')?.naturalWidth>0);
 console.log('layout reload, preserved card identity, no refresh, lazy restoration OK');
}finally{await ctx.close()}})()
