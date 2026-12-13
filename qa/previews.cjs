const start=require('./start.cjs'),assert=require('node:assert/strict');
const prefix='.work/'+process.argv[2]+'-133-';
(async()=>{const ctx=await start();try{
 const p=ctx.pages()[0];p.setDefaultTimeout(9000);
 const home='https://www.bilibili.com/',url='https://api.bilibili.com/x/';
 const open=async addr=>{await p.goto(addr,{waitUntil:'domcontentloaded',timeout:30000});await p.waitForSelector('#bl-home nav')};
 const panel=p.locator('#bl-preview'),items=panel.locator('.preview-row');
 const button=name=>p.locator('#bl-home nav').getByText(name,{exact:true});
 const show=async name=>{
   await button(name).hover();await panel.locator('strong').getByText(name,{exact:true}).waitFor();
 };
 const close=async()=>{await p.mouse.move(3,350);await panel.waitFor({state:'hidden'})};
 const geometry=async()=>{
   const box=await panel.boundingBox(),size=p.viewportSize();
   assert.ok(box.x>=11.5 && box.x+box.width<=size.width-11.5 && box.y+box.height<=size.height-8);
   assert.equal(await panel.evaluate(el=>el.scrollWidth-el.clientWidth),0);
   return box;
 };
 const requests=[];p.on('request',r=>{if(r.url().startsWith(url))requests.push(new URL(r.url()).pathname)});
 await open(home);await p.waitForTimeout(350);assert.equal(requests.length,0);
 for(const name of ['动态','热门','历史','稍后再看','收藏']){
   await show(name);await panel.locator('.preview-row,.preview-action').first().waitFor();
   const msg=await panel.locator('.preview-note').allTextContents();
   console.log('guest',name,msg,await items.count());await geometry();
   if(name==='热门'){assert.ok(await items.count()>0);
     await p.waitForFunction(()=>document.querySelector('.preview-row img')?.naturalWidth>0);
     await p.waitForTimeout(320);await p.screenshot({path:prefix+'popular.png'});}
   else assert.ok(msg[0]?.includes('登录'));
   await close();
 }
 const img='https://i0.hdslb.com/bfs/archive/qa-menu.jpg';
 await p.route('**/bfs/archive/qa-menu.jpg*',r=>r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="208" height="118"><rect width="208" height="118" fill="#34535c"/><path fill="#afc9ce" d="M94 43L120 59L94 75Z"/></svg>'}));
 let failed=false;
 await p.route(url+'**',async r=>{
   const u=new URL(r.request().url()),path=u.pathname;let data;
   const rows=Array.from({length:10},(_,i)=>({title:'本地测试 · 第 '+(i+1)+' 条  '+('标题文字'.repeat(9)),bvid:'BV1gA1LzxENZ',cover:img,pic:img,duration:1893,owner:{name:'示例 UP 主'}}));
   if(path.endsWith('/history/cursor'))data={list:rows.map(v=>({...v,view_at:1700000000,progress:281,author_name:'测试作者',history:{business:'archive',page:2,bvid:v.bvid}}))};
   else if(path.endsWith('/web-interface/nav'))data={isLogin:true,mid:10001};
   else if(path.endsWith('/feed/nav'))data={items:rows.map(v=>({title:v.title,author:v.owner,jump_url:'//www.bilibili.com/video/'+v.bvid,cover:img}))};
   else if(path.endsWith('folder/list4navigate'))data=[{mediaListResponse:{list:[{id:12,title:'默认收藏夹',media_count:10},{id:13,title:'测试收藏夹',media_count:1}]}}];
   else if(path.endsWith('resource/list4navigate'))data=u.searchParams.get('media_id')==='13'?[{title:'第二个收藏夹',type:2,id:200,pic:img}]:rows;
   else if(path.endsWith('/toview/web'))data={list:rows};
   else if(!failed){failed=true;return r.abort()}else data={list:rows};
   await r.fulfill({json:{code:0,data},headers:{'Access-Control-Allow-Origin':new URL(p.url()).origin,'Access-Control-Allow-Credentials':'true'}});
 });
 await open(home);requests.length=0;
 // Delay a response that used to own the shared panel. Switching entries must cancel it.
 let release;const slow=new Promise(resolve=>{release=resolve});
 const slowURL=url+'polymer/web-dynamic/v1/feed/nav**';
 await p.route(slowURL,async r=>{await slow;await r.fulfill({json:{code:0,data:{items:[]}}}).catch(()=>{})});
 await show('动态');await show('历史');await items.first().waitFor();release();await p.waitForTimeout(180);
 assert.equal(await panel.locator('strong').innerText(),'历史');assert.equal(await items.count(),10);
 await p.unroute(slowURL);await close();requests.length=0;
 await button('历史').hover();await p.mouse.move(3,340);await p.waitForTimeout(210);assert.equal(requests.length,0);
 await show('热门');await panel.getByText('重试').click();await items.first().waitFor();await close();
 for(const width of [1440,1100,980,640,390]){
   await p.setViewportSize({width,height:width<650?590:850});
   await p.selectOption('#bl-theme',width===1100?'day':width===980?'gray':'night');
   for(const name of ['动态','历史','稍后再看','收藏','热门']){
     await show(name);await items.first().waitFor();
     assert.equal(await items.count(),10);
     const b=await geometry();
     await p.mouse.move(b.x+b.width*.48,b.y+88,{steps:6});await p.waitForTimeout(195);
     assert.ok(await panel.isVisible());assert.equal(await panel.locator('strong').innerText(),name);
     if(name==='历史'){
       assert.match(await items.first().getAttribute('href'),/p=2&t=281/);
       if(width===1440||width===390||width===1100)await p.screenshot({path:prefix+'history-'+width+'.png'});
     }
     if(name==='收藏'){
       await panel.locator('select').selectOption('13');await panel.getByText('第二个收藏夹').waitFor();
       assert.match(await panel.locator('.preview-top a').getAttribute('href'),/fid=13/);
     }
     await close();
   }
   console.log('passed all five',width);
 }
 await p.setViewportSize({width:1440,height:900});await button('历史').focus();await p.keyboard.press('ArrowDown');await items.first().waitFor();await p.keyboard.press('Escape');assert.ok(await panel.isHidden());
 console.log('cached API calls',requests.length);assert.ok(requests.length<=10);
 for(const addr of ['https://search.bilibili.com/all?keyword=test','https://www.bilibili.com/history']){
   await open(addr);await show('历史');await items.first().waitFor();await geometry();await close();
   if(addr.endsWith('history'))assert.ok(await p.locator('main article').count()>0);
   console.log('shared layout',new URL(addr).pathname);
 }
}finally{await ctx.close()}})()
