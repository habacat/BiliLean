const start=require('./start.cjs'),assert=require('node:assert/strict');
(async()=>{
 const ctx=await start();
 try {
 const p=ctx.pages()[0];
 await p.addInitScript(()=>{
   const frames=window.__frames={raw:0,masked:0,ready:0};
   function sample(){
     const body=document.body;
     if(body && body.querySelector('pre,a')){
       if(body.querySelector('#bl-home')) frames.ready++;
       else if(body.getClientRects().length && getComputedStyle(body).visibility!=='hidden') frames.raw++;
       else frames.masked++;
     }
     if(frames.ready<4) requestAnimationFrame(sample);
   }
   requestAnimationFrame(sample);
 });
 const session=await ctx.newCDPSession(p);await session.send('Network.enable');
 await session.send('Network.setCacheDisabled',{cacheDisabled:true});
 await session.send('Network.emulateNetworkConditions',{offline:false,latency:70,downloadThroughput:55000,uploadThroughput:250000});
 for(const url of ['https://www.bilibili.com/','https://www.bilibili.com/?spm_id_from=333.788.0.0','https://search.bilibili.com/all?keyword=%E6%90%9C%E7%B4%A2&search_source=5']){
   await p.goto(url,{waitUntil:'domcontentloaded',timeout:26000});
   await p.waitForSelector('#bl-home article',{timeout:7000});
   await p.waitForTimeout(300);
   const frames=await p.evaluate(()=>window.__frames);
   console.log(url,frames);
   assert.ok(frames.ready>0 && frames.raw===0);
 }
 }finally{await ctx.close()}
})();
