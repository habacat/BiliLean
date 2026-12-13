const start=require('./start.cjs'),assert=require('node:assert/strict'),fs=require('fs');
const channel=process.argv[2]||'chrome';
const folder='.work/'+channel+'-';
const search='https://search.bilibili.com/all?keyword=%E6%90%9C%E7%B4%A2&search_source=5';
const space='https://space.bilibili.com/946974';
(async()=>{
 const ctx=await start();
 try{
 const p=ctx.pages()[0];p.setDefaultTimeout(13500);
 const req=[];p.on('response',r=>req.push(r.request().resourceType()));
 p.on('console',m=>{if(m.text().includes('轻映'))console.log(m.text().slice(0,160))});
 const pop=await ctx.newPage();await pop.goto(ctx.popupURL);await pop.waitForSelector('#enabled:enabled');
 await pop.setViewportSize({width:336,height:620});
 const h=await pop.locator('body').evaluate(b=>b.offsetHeight);console.log('popup',h);assert.ok(h<=600);
 await pop.screenshot({path:folder+'popup.png',clip:{x:0,y:0,width:336,height:h}});
 await p.bringToFront();
 const inspect=async name=>{
  await p.waitForTimeout(1300);
  const data=await p.evaluate(()=>({url:location.href,title:document.title,ready:document.documentElement.hasAttribute('data-bl-ready'),cards:document.querySelectorAll('article').length,native:document.querySelectorAll('.bili-video-card').length,images:[...document.querySelectorAll('article img')].filter(i=>i.naturalWidth>0).length,first:document.querySelector('article a')?.href,pages:document.querySelector('.pages')?.innerText,body:document.body.innerText.slice(0,100)}));
  console.log(name,JSON.stringify(data),'scripts',req.filter(r=>r==='script').length);
  await p.screenshot({path:folder+name+'.png'});req.length=0;return data
 };
 const goto=async url=>{req.length=0;await p.goto(url,{waitUntil:'domcontentloaded',timeout:26000})};
 await goto(space);
 await p.waitForSelector('.upload-content .bili-video-card__cover a,.bl-space-results article',{timeout:20000});const profile=await inspect('profile');
 assert.ok(profile.url.includes('/946974/upload/video'));
 assert.ok(profile.native>0 || profile.cards>0);
 if(profile.cards){
   const owners=await p.locator('.bl-space-results article .meta a').evaluateAll(els=>els.map(el=>el.href));
   assert.equal(owners.length,profile.cards);
   assert.ok(owners.every(url=>new URL(url).pathname.replace(/\/$/,'')==='/946974'));
   console.log('Verified owner links',owners.length);
 }
 assert.equal(await p.locator('.header-toutu:visible').count(),0);
 const media=[];
 p.on('request',r=>{if(/playurl|\.m4s/.test(r.url())) media.push(r.url())});
 await p.locator('.bili-video-card__cover, .bl-space-results .cover').first().hover();await p.waitForTimeout(1700);
 assert.equal(media.length,0);
 const opened=ctx.waitForEvent('page',{timeout:8000});
 await p.locator('.bili-video-card__cover a,.bl-space-results article > a').first().click({button:'middle'});
 const q=await opened;await q.waitForLoadState('domcontentloaded');
 assert.ok(q.url().startsWith(ctx.waitURL+'#'));await q.close();
 console.log('space hover and middle click OK');
 fs.writeFileSync(folder+'profile.dom',await p.content());
 await goto(search);const a=await inspect('results');
 await p.locator('.bar .pages a').last().click();const b=await inspect('page2');
 await p.locator('.sorts a').filter({hasText:'最多播放'}).click();const d=await inspect('sort');
 await p.locator('nav a').last().click();const original=await inspect('original');
 assert.ok(original.native && !original.cards);
 assert.equal(a.url,search);assert.ok(a.images>0 && b.images>0);
 assert.ok(a.first.startsWith('https://www.bilibili.com/video/'));
 await pop.locator('#search').uncheck();await pop.waitForSelector('#search:enabled');
 await goto(search);await p.waitForSelector('.bili-video-card:visible');
 assert.equal(await p.locator('#bl-home').count(),0);
 await pop.locator('#space').uncheck();await pop.waitForSelector('#space:enabled');
 await goto(space);assert.equal(p.url(),space);
 await p.waitForSelector('.space-header:visible');
 assert.equal(await p.locator('html[data-bl-space]').count(),0);
 console.log('search and space opt-out OK');
 assert.ok(a.cards && b.cards && d.cards && a.first!==b.first && b.first!==d.first);
 }finally{await ctx.close()}
})()
