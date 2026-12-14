const start=require('./start.cjs'),assert=require('node:assert/strict');
const prefix='.work/'+process.argv[2]+'-140-';
(async()=>{const ctx=await start();try{
 const p=ctx.pages()[0],w=ctx.serviceWorkers()[0];p.setDefaultTimeout(25000);
 const home='https://www.bilibili.com/';
 // Count actual app requests and inject a duplicate batch or a fault on demand.
 await w.evaluate(()=>{
  const original=globalThis.fetch;
  globalThis.requests=[];globalThis.fixture=false;
  globalThis.fetch=async(input,options)=>{
   const url=new URL(String(input));if(url.host!=='app.bilibili.com')return original(input,options);
   requests.push(url.searchParams.get('mobi_app'));
   if(fixture==='fail')return new Response('{}',{status:503});
   if(fixture==='repeat')return Response.json({code:0,data:{items:[{goto:'av',title:'模拟重复',param:42,idx:1000-requests.length},{goto:'banner',param:11},{goto:'av',title:'广告',is_ad:1,param:12,idx:900-requests.length}]}});
   return original(input,options);
  };
 });
 let extra=0;p.on('request',r=>{if(r.url().includes('/index/top/feed/rcmd'))extra++});
 const calls=async()=>w.evaluate(()=>requests.length);
 const ready=()=>p.waitForSelector('main[data-batches]:not([aria-busy=true])');
 const choose=async key=>{await p.locator('.device-switch [data-device='+key+']').click();await ready()};
 const inspect=async(key,n)=>{
   await ready();const d=await p.evaluate(()=>{const g=document.querySelector('main'),links=[...g.querySelectorAll('article h3')].map(x=>x.parentElement.href);return {key:g.dataset.device,n:+g.dataset.batches,count:links.length,unique:new Set(links).size,status:document.querySelector('.status').innerText}});
   console.log(d,'app calls',await calls(),'web supplements',extra);
   assert.equal(d.key,key);assert.equal(d.n,n);assert.ok(d.count>0&&d.count===d.unique);return d;
 };
 const count=p.locator('#bl-batches');
 await p.goto(home,{waitUntil:'domcontentloaded',timeout:28000});await inspect('web',1);
 assert.equal(await calls(),0);assert.equal(extra,0);
 assert.deepEqual(await count.locator('option').allTextContents(),['1 批','2 批','3 批']);
 const first=await p.locator('main article').first().elementHandle();
 await count.selectOption('3');await inspect('web',3);assert.equal(extra,2);
 assert.ok(await first.evaluate(el=>el===document.querySelector('main article')));
 await count.selectOption('1');await inspect('web',1);assert.equal(extra,2);
 await count.selectOption('2');await inspect('web',2);assert.equal(extra,2);
 await choose('android');await inspect('android',2);assert.equal(await calls(),2);
 await count.selectOption('3');await inspect('android',3);assert.equal(await calls(),3);
 await count.selectOption('1');await inspect('android',1);assert.equal(await calls(),3);
 await count.selectOption('3');await inspect('android',3);assert.equal(await calls(),3);
 await p.reload({waitUntil:'domcontentloaded',timeout:25000});await inspect('android',3);assert.equal(await calls(),6);
 assert.equal(await count.inputValue(),'3');
 await w.evaluate(()=>globalThis.fixture='repeat');
 await choose('iphone');const repeated=await inspect('iphone',3);assert.equal(repeated.count,1);assert.equal(await calls(),9);
 await w.evaluate(()=>globalThis.fixture='fail');
 await choose('ipad');const failed=await inspect('iphone',3);assert.ok(failed.status.includes('暂不可用'));assert.equal(await calls(),10);
 console.log('bounded batches, duplicate filtering, ad filtering, preferences, failure fallback OK');
}finally{await ctx.close()}})()
