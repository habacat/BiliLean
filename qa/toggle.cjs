const start=require('./start.cjs'),assert=require('node:assert/strict');
(async()=>{
 const ctx=await start();
 try{
 const p=ctx.pages()[0], pop=await ctx.newPage();
 await pop.goto(ctx.popupURL);
 await pop.waitForSelector('#enabled:enabled');
 for(const active of [true,false,true,false]){
 if (await pop.locator('#enabled').isChecked()!==active){
 await pop.locator('#enabled').click();await pop.waitForSelector('#enabled:enabled');
 }
 const scripts=[];const record=r=>{if(r.request().resourceType()==='script')scripts.push(r.status())};
 p.on('response',record);
 await p.goto('https://www.bilibili.com/', {waitUntil:'domcontentloaded',timeout:24000});
 await p.waitForSelector(active?'#bl-home article':'.bili-header__bar',{timeout:12000});
 await p.waitForTimeout(1200);
 console.log(active,await p.evaluate(()=>[typeof window.__pinia,!!document.querySelector('#bl-home'),document.querySelectorAll('article').length,document.styleSheets.length]),scripts.length);
 assert.equal(await p.locator('#bl-home').count(),active?1:0);
 assert.equal(scripts.length===0,active);p.off('response',record);
 }
 }finally{await ctx.close()}
})()
