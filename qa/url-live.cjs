const start=require('./start.cjs'),assert=require('node:assert/strict');
(async()=>{const ctx=await start();try{
 const p=ctx.pages()[0];p.setDefaultTimeout(16000);
 const base='https://www.bilibili.com/video/BV1gA1LzxENZ/';
 const url=base+'?spm_id_from=333.1007.0.0&vd_source=test&t=82&share_source=copy_web&trackid=abc';
 const r=await p.goto(url,{waitUntil:'domcontentloaded',timeout:30000});
 console.log('main document',r.status(),r.url(),p.url());assert.equal(r.url(),base+'?t=82');
 await p.waitForFunction(()=>document.querySelector('video')?.readyState>=2);
 await p.waitForTimeout(1500);
 const t=await p.locator('.bpx-player-video-wrap video').first().evaluate(v=>v.currentTime);
 console.log('played',t,'address',p.url());assert.ok(t>=81 && t<120);
 await p.goto('https://www.bilibili.com/',{waitUntil:'domcontentloaded'});
 await p.waitForSelector('#bl-home article');
 const links=await p.locator('#bl-home article h3').evaluateAll(els=>els.map(e=>new URL(e.parentElement.href).search));
 console.log('home',links.length,'remaining keys',[...new Set(links.flatMap(s=>[...new URLSearchParams(s).keys()]))]);
 assert.ok(links.every(s=>!/(spm_id_from|vd_source|trackid)=/i.test(s)));
}finally{await ctx.close()}})()
