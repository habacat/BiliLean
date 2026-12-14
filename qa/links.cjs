const start=require('./start.cjs'),assert=require('node:assert/strict');
(async()=>{const ctx=await start();try{
 const p=ctx.pages()[0];p.setDefaultTimeout(7000);
 const origin='https://www.bilibili.com',base=origin+'/video/BV1gA1LzxENZ/';
 const dirty=base+'?spm_id_from=333.788&vd_source=abc&p=2&share_source=copy_web&t=82&trackid=x&dmid=638&dm_progress=12&foo=a%20b%2Fc&vd_source=b#reply401';
 const clean=base+'?p=2&t=82&dmid=638&dm_progress=12&foo=a%20b%2Fc#reply401';
 const w=ctx.serviceWorkers()[0];
 const enabled=()=>w.evaluate(async()=> (await chrome.declarativeNetRequest.getEnabledRulesets()).includes('cleanLinks'));
 assert.ok(await enabled());
 const open=async url=>{
   const r=await p.goto(url,{waitUntil:'domcontentloaded',timeout:25000});
   await p.waitForSelector('html[data-bl-ready]',{state:'attached'});
   console.log('network',r.url(),'address',p.url());
   return r.url();
 };
 const reported=origin+'/video/BV1J2CBzqEo8/';
 assert.equal(await open(reported+'?'),reported);
 assert.equal(p.url(),reported);
 const direct=await open(dirty);
 assert.equal(direct.split('#')[0],clean.split('#')[0]);assert.equal(p.url(),clean);
 const nav=await open(base+'?spm_id_from=333.1007.0.0&vd_source=abc&share_medium=ios');
 assert.equal(nav,base);assert.equal(p.url(),base);
 const page=origin+'/video/BV0000000000/';
 await p.route(page+'**',r=>r.fulfill({contentType:'text/html',body:'<!DOCTYPE html><html><body><div id="links"></div></body></html>'}));
 await open(page+'?#reply123');
 assert.equal(p.url(),page+'#reply123');
 const unchanged=[origin+'/history?from=home&spm_id_from=1','https://search.bilibili.com/all?keyword=x&from=foo','https://space.bilibili.com/123/upload/video?spm_id_from=5',origin+'/video/other?from=home','https://example.com/video/BV0123456789/?vd_source=x','https://api.bilibili.com/x/player/playurl?trackid=x&sign=xyz'];
 const links=[
   [dirty,clean],[base+'?trackid=1#reply123',base+'#reply123'],
   [base+'?',base],[base+'?#reply123',base+'#reply123'],
   [base+'#reply?note',base+'#reply?note'],[origin+'/history?',origin+'/history?'],
   [base+'?%76d_source=x&UtM_custom=ad&p=3&%74=09&cid=31#reply42',base+'?p=3&%74=09&cid=31#reply42'],
   [origin+'/bangumi/play/ep123?share_session_id=2&t=92',origin+'/bangumi/play/ep123?t=92'],
   [origin+'/list/123?sid=8&oid=584&bvid=BV12345&spm_id_from=share',origin+'/list/123?sid=8&oid=584&bvid=BV12345'],
   [origin+'/video/av123?from=foo&foo=a+%26+b&foo=bar&autoplay=0',origin+'/video/av123?foo=a+%26+b&foo=bar&autoplay=0'],
   ...unchanged.map(x=>[x,x])];
 await p.evaluate(data=>{for(const [url] of data){const a=document.createElement('a');a.href=url;a.target='_blank';a.innerHTML='<span>test</span>';a.style.display='block';document.querySelector('#links').append(a)}},links);
 for(let idx=0;idx<links.length;idx++){
   const a=p.locator('#links a').nth(idx);await a.locator('span').hover();
   assert.equal(await a.evaluate(a=>a.href),links[idx][1]);
 }
 console.log('native link hover and exclusions',links.length);
 const a=p.locator('#links a').first();
 for(const name of ['contextmenu','focusin','dragstart','pointerdown']){
   const actual=await a.evaluate((el,[href,name])=>{el.href=href;el.firstChild.dispatchEvent(new Event(name,{bubbles:true,composed:true}));return el.href},[dirty,name]);
   assert.equal(actual,clean);
 }
 const state=await p.evaluate(async href=>{
   const n=history.length;
   history.pushState({route:'keep',part:2},'',href);await Promise.resolve();
   const first={href:location.href,state:history.state,added:history.length-n};
   history.replaceState({foo:1},'','/video/av123?share_tag=s&p=5&t=35#reply42');await Promise.resolve();
   return [first,{href:location.href,state:history.state,added:history.length-n}];
 },dirty);
 console.log('SPA',state);
 assert.deepEqual(state,[{href:clean,state:{route:'keep',part:2},added:1},{href:origin+'/video/av123?p=5&t=35#reply42',state:{foo:1},added:1}]);
 const empty=await p.evaluate(async href=>{
   const n=history.length;
   history.pushState({part:3},'',href+'?');await Promise.resolve();
   const first=location.href;
   history.replaceState({part:4},'',href+'?#reply42?note');await Promise.resolve();
   return [first,location.href,history.state,history.length-n];
 },reported);
 assert.deepEqual(empty,[reported,reported+'#reply42?note',{part:4},1]);
 for(const [button,modifiers] of [['left',['Control']],['middle',[]]]){
   await a.evaluate((a,href)=>a.href=href,dirty);
   const [tab]=await Promise.all([ctx.waitForEvent('page',{timeout:7000}),a.click({button,modifiers})]);
   await tab.waitForURL(ctx.waitURL+'#**',{timeout:7000});const queued=new URLSearchParams(new URL(tab.url()).hash.slice(1));
   assert.equal(queued.get('url'),clean);console.log('deferred',button,'OK');await tab.close();
 }
 const pop=await ctx.newPage();await pop.goto(ctx.popupURL);await pop.waitForSelector('#enabled:enabled');
 await pop.locator('#enabled').uncheck();await pop.waitForSelector('#enabled:enabled');assert.ok(!await enabled());
 await open(page+'?vd_source=kept');assert.equal(p.url(),page+'?vd_source=kept');
 await open(page+'?');assert.equal(p.url(),page+'?');
 await pop.locator('#enabled').check();await pop.waitForSelector('#enabled:enabled');assert.ok(await enabled());
 console.log('disabled and re-enabled OK');
} finally{await ctx.close()}})()
