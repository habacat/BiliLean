const start=require('./start.cjs'),assert=require('node:assert/strict');
const prefix='.work/'+process.argv[2]+'-140-';
(async()=>{const ctx=await start();try{
 const w=ctx.serviceWorkers()[0],p=ctx.pages()[0];p.setDefaultTimeout(14500);
 const home='https://www.bilibili.com/';
 const open=async url=>{const r=await p.goto(url,{waitUntil:'domcontentloaded',timeout:28000});await p.waitForSelector('#bl-home header .brand');return (await r.text()).match(/<title[^>]*>(.*?)<\/title>/i)?.[1]};
 const get=()=>p.evaluate(()=>({device:document.querySelector('main').dataset.device,status:document.querySelector('.status')?.innerText,
  selected:document.querySelector('.device-switch [aria-pressed=true]')?.dataset.device,count:document.querySelectorAll('main article').length,
  images:[...document.querySelectorAll('main img')].filter(i=>i.naturalWidth>0).length,href:document.querySelector('main article a')?.href,width:document.documentElement.scrollWidth,viewport:innerWidth}));
 const title=await open(home);console.log('official home',title,await p.title());
 assert.equal(await p.title(),title);assert.ok(title.includes('bilibili'));assert.equal(await p.locator('#bl-home header .brand').innerText(),'');
 const stable=()=>p.waitForSelector('main[data-batches]:not([aria-busy=true])');
 const device=k=>p.locator('[data-device="'+k+'"][aria-pressed]');
 const select=async k=>{await device(k).click();await stable();await p.waitForTimeout(550);const d=await get();console.log(k,d);assert.equal(d.device,k);assert.equal(d.selected,k);assert.ok(d.count>0);return d};
 await p.waitForTimeout(600);await p.screenshot({path:prefix+'web.png'});
 let mobile;
 for(const key of ['android','iphone','android_hd','ipad']){
  const s=await select(key);assert.match(s.href,/^https:\/\/www\.bilibili\.com\/video\/av\d+\/$/);
  assert.equal(await w.evaluate(async()=> (await chrome.storage.local.get('feedDevice')).feedDevice),key);
  const stats=await p.locator('main article .meta span:last-child').allTextContents();
  assert.ok(stats.some(x=>x.includes('播放'))&&!stats.some(x=>x.includes(':')));
  if(key==='android'){
   mobile=s.href;
   const ids=()=>p.locator('main article h3').allTextContents();
   const prev=await ids();await p.locator('.refresh').click();await stable();
   console.log('changed',(await ids()).filter(x=>!prev.includes(x)).length,(await get()).status);
   await p.waitForTimeout(450);await p.screenshot({path:prefix+'mobile.png'});
  }
 }
 await p.reload({waitUntil:'domcontentloaded',timeout:25000});await stable();const restored=await get();console.log('restored',restored);assert.equal(restored.device,'ipad');
 await p.setViewportSize({width:390,height:810});await p.waitForTimeout(320);assert.equal((await get()).width,390);
 await p.screenshot({path:prefix+'narrow.png'});await p.setViewportSize({width:1440,height:900});
 await select('web');await device('android').click();await device('web').click();await stable();await p.waitForTimeout(750);
 console.log('rapid switch',await get());assert.equal((await get()).device,'web');
 const sr=await open('https://search.bilibili.com/all?keyword=音乐');console.log('search title',sr,await p.title());assert.equal(await p.title(),sr);
 await open(home+'history');console.log('history title',await p.title());assert.equal(await p.title(),'历史记录');
 const response=await p.goto(mobile,{waitUntil:'domcontentloaded',timeout:25000});console.log('mobile link',response.status(),p.url(),await p.title());
 await p.waitForSelector('.video-info-title h1');assert.ok((await p.locator('.video-info-title h1').innerText()).length>0);
}finally{await ctx.close()}})()
