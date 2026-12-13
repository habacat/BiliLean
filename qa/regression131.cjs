const start=require('./start.cjs'),assert=require('node:assert/strict');
const prefix='.work/'+process.argv[2]+'-131-';
const upload='https://space.bilibili.com/946974/upload/video';
(async()=>{const ctx=await start();try{
 const p=ctx.pages()[0];p.setDefaultTimeout(16000);
 const open=url=>p.goto(url,{waitUntil:'domcontentloaded',timeout:30000});
 const c=await ctx.newCDPSession(p);
 await c.send('DOM.enable');await c.send('CSS.enable');
 async function fonts(selector){
  await p.waitForSelector(selector);await p.evaluate(()=>document.fonts.ready);
  const {root}=await c.send('DOM.getDocument');
  const {nodeId}=await c.send('DOM.querySelector',{nodeId:root.nodeId,selector});
  const {fonts}=await c.send('CSS.getPlatformFontsForNode',{nodeId});
  console.log(selector,fonts.map(f=>[f.postScriptName,f.glyphCount]));
  assert.ok(fonts.some(f=>/YaHei|微软雅黑/i.test(f.familyName+f.postScriptName)));
  assert.ok(!fonts.some(f=>/SimSun|宋体/i.test(f.familyName+f.postScriptName)));
 }
 await open('https://www.bilibili.com/video/BV1gA1LzxENZ/?');
 await p.waitForSelector('.upinfo-btn-panel .follow-btn');await p.waitForSelector('.bpx-player-control-wrap');
 await p.waitForTimeout(3000);await require('./guest.cjs')(p);
 await fonts('h1.video-title');
 await p.evaluate(()=>scrollBy(0,510));await p.waitForTimeout(1200);
 const hidden=['.old-charge-btn','.video-tag-container','.activity-m-v1'];
 const visible=['.upinfo-btn-panel .follow-btn','.video-toolbar-container','.video-desc-container','#commentapp','.bpx-player-video-wrap video'];
 for(const sel of [...hidden,...visible]){
  const e=p.locator(sel).first();const count=await e.count();
  console.log(sel,count,count&&await e.isVisible());
  if(sel==='.activity-m-v1'&&!count)continue;
  if(sel==='.video-desc-container'&&!await e.textContent().then(t=>t.trim())){assert.equal(await e.evaluate(n=>n.style.display),'none');continue;}
  assert.equal(count,1,sel);assert.equal(await e.isVisible(),visible.includes(sel),sel);
 }
 assert.ok(!/充电/.test(await p.locator('.upinfo-btn-panel').first().innerText()));

 await p.screenshot({path:prefix+'video.png'});
 await open(upload);
 await p.waitForSelector('.space-navbar');await p.waitForSelector('#biliMainHeader .bili-header__bar');
 await p.waitForTimeout(2300);
 const pop=await ctx.newPage();await pop.goto(ctx.popupURL);await pop.waitForSelector('#enabled:enabled');await p.bringToFront();
 const stat='.nav-statistics__item-num';
 const old=await p.locator(stat).first().innerText();
 for(const theme of ['night','day','gray','night']){
  await pop.locator('input[value='+theme+']').check();
  await p.waitForSelector('html[data-bl-theme='+theme+']',{state:'attached'});
  await p.locator(stat).first().evaluate(e=>e.textContent='1.1亿');
  console.log(theme,await p.locator(stat).first().innerText());await fonts(stat);
 }
 await p.locator(stat).first().evaluate((e,text)=>e.textContent=text,old);
 await require('./guest.cjs')(p);
 await p.screenshot({path:prefix+'space.png'});
 await p.evaluate(()=>scrollTo(0,730));await p.waitForTimeout(700);
 await require('./guest.cjs')(p);
 const rows=await p.evaluate(()=>['.bili-header__bar','.space-navbar','.upload-sidenav .side-nav__item'].map(sel=>{
   const el=document.querySelector(sel),r=el.getBoundingClientRect();
   return [sel,r.top,r.bottom,el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)),scrollY];
 }));
 console.log('scrolled',rows);assert.ok(rows[0][4]>150);assert.equal(rows[0][1],0);
 assert.ok(rows[1][1]>=rows[0][2]-1&&rows[1][1]<=rows[0][2]+1&&rows[2][1]>=rows[1][2]-1);
 assert.ok(rows.every(r=>r[3]));assert.equal(await p.locator('.bl-space-nav:visible').count(),0);
 await p.screenshot({path:prefix+'scroll.png'});
 let blocked=false;await p.route('**/laputa-header/bili-header.umd.js*',r=>{blocked=true;return r.abort()});
 await open(upload);await p.waitForSelector('.bl-space-nav');await p.waitForTimeout(900);
 assert.ok(blocked);assert.equal(await p.locator('.bl-space-nav:visible a').count(),4);
 console.log('fallback navigation OK');
}finally{await ctx.close()}})()
