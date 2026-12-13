const start=require('./start.cjs'),assert=require('node:assert/strict');
const prefix='.work/'+process.argv[2]+'-132-';
(async()=>{const ctx=await start();try{
 const p=ctx.pages()[0];p.setDefaultTimeout(16000);
 const pop=await ctx.newPage();await pop.goto(ctx.popupURL);await pop.waitForSelector('#enabled:enabled');
 assert.ok(await pop.locator('#regions').isChecked());const height=await pop.locator('body').evaluate(e=>e.offsetHeight);
 console.log('panel',height);assert.ok(height<=600);await p.bringToFront();
 const visit=addr=>p.goto(addr,{waitUntil:'domcontentloaded',timeout:30000});
 await visit('https://www.bilibili.com/video/BV1gA1LzxENZ/');
 await p.waitForSelector('bili-comments',{state:'attached'});await p.waitForTimeout(2100);
 await require('./guest.cjs')(p);
 const owner=p.locator('.up-info__detail .up-detail-top').first(),meta=p.locator('.video-info-detail-list').first();
 const read=async el=>el.evaluate(e=>[e.dataset.blRegion||'',getComputedStyle(e,e.matches('.upinfo-detail__top')?'::before':'::after').content,e.scrollWidth-e.clientWidth]);
 console.log('live page',[await read(owner),await read(meta)]);
 const fixture=async mode=>p.evaluate(mode=>{
   const state=document.querySelector('#app').__vue__.$store.state;
   if(mode==='show'){
    state.upData={...state.upData,ip_location:'IP属地：广东'};
    state.videoData={...state.videoData,pub_location:'IP属地：浙江'};
   }else if(mode==='mismatch'){
    state.videoData={...state.videoData,bvid:'BV0000000000',aid:0};
   }
   window.dispatchEvent(new Event('pageshow'));
 },mode);
 await p.evaluate(()=>document.querySelector('bili-comments').scrollIntoView());
 const tag='bili-comment-action-buttons-renderer';
 await p.locator(tag+' #pubdate').first().waitFor();await p.waitForTimeout(700);
 const live=await p.locator(tag).evaluateAll(els=>({total:els.length,provided:els.filter(e=>e.data?.reply_control?.location).length,
  displayed:els.filter(e=>e.shadowRoot.querySelector('#pubdate[data-bl-region]')).length}));
 console.log('live comments',live);assert.equal(live.provided,live.displayed);
 for(const kind of ['bili-comment-renderer','bili-comment-reply-renderer']){
  const host=p.locator(kind+' '+tag).first();await host.waitFor({state:'attached'});
  const date=host.locator('#pubdate');await date.scrollIntoViewIfNeeded();
  for(const raw of ['IP属地：四川','上海','192.0.2.1',null]){
   await host.evaluate(async(e,location)=>{
     e.data={...e.data,reply_control:{...e.data.reply_control,location}};await e.updateComplete;
   },raw);
   const [text,rendered]=await read(date);
   console.log(kind,raw===null?'absent':raw==='192.0.2.1'?'non-region':'fixture',text,rendered);
   assert.equal(text,raw==='上海'?'IP属地 上海':raw==='IP属地：四川'?'IP属地 四川':'');
   if(text)assert.ok(rendered.includes(text));
   if(kind==='bili-comment-renderer' && raw==='上海'){
     console.log('UP comment source',await read(owner));
     assert.equal((await read(owner))[0],'属地 上海');
     assert.equal((await read(meta))[0],'');
   }
   if(raw==='上海')await host.screenshot({path:prefix+kind+'.png'});
  }
 }
 await p.evaluate(()=>scrollTo({top:0,behavior:'instant'}));await p.waitForTimeout(350);
 await fixture('show');await p.waitForTimeout(450);
 console.log('sample',[await read(owner),await read(meta)]);
 for(const [el,region] of [[owner,'广东'],[meta,'浙江']]){
  const [text,content,overflow]=await read(el);assert.equal(text,(el===owner?'属地 ':'IP属地 ')+region);assert.ok(content.includes(region)&&overflow<=1);
 }
 await p.screenshot({path:prefix+'sample-head.png',clip:{x:0,y:64,width:1440,height:88}});
 await fixture('mismatch');await p.waitForTimeout(250);assert.equal((await read(meta))[0],'');assert.equal((await read(owner))[0],'');
 const space='https://space.bilibili.com/946974/upload/video';
 const nick=p.locator('.space-header .upinfo-detail__top').first();
 const author = new URL(await owner.locator('a.up-name').first().evaluate(a=>a.href));
 assert.equal(author.hostname,'space.bilibili.com');
 assert.match(author.pathname,/^\/\d+\/?$/);
 await visit(author.origin+author.pathname.replace(/\/$/,'')+'/upload/video');await nick.waitFor();await p.waitForTimeout(400);
 console.log('UP space comment source',await read(nick));assert.ok((await read(nick))[1].includes('属地 上海'));
 const client=await ctx.newCDPSession(p);await client.send('DOM.enable');
 const {root}=await client.send('DOM.getDocument');
 const {nodeId}=await client.send('DOM.querySelector',{nodeId:root.nodeId,selector:'.space-header .upinfo-detail__top'});
 const {node}=await client.send('DOM.describeNode',{nodeId,depth:1});
 const box=async backendNodeId=>{
   const {model}=await client.send('DOM.getBoxModel',{backendNodeId});
   const q=model.border;return {center:(q[1]+q[5])/2,left:q[0],right:q[4],height:q[5]-q[1]};
 };
 for(const zoom of [1,1.25,1.5,2]){
   await nick.evaluate((n,z)=>n.style.zoom=String(z),zoom);await p.waitForTimeout(120);
   const [region,uid]=await Promise.all(['before','after'].map(k=>box(node.pseudoElements.find(n=>n.pseudoType===k).backendNodeId)));
   const name=await nick.locator('.nickname').first().boundingBox();
   console.log('zoom',zoom,{region,uid,nameCenter:name.y+name.height/2});
   assert.ok(Math.abs(region.center-uid.center)<.5 && Math.abs(region.center-name.y-name.height/2)<1);
   assert.ok(region.right<uid.left && region.left>name.x+name.width);
   if(zoom===2)await nick.screenshot({path:prefix+'space-alignment.png'});
 }
 await visit(space);await nick.waitFor();assert.equal((await read(nick))[1],'none');
 const spaceSample=async()=>{await p.evaluate(()=>{
   const data=document.querySelector('#app').__vue_app__.config.globalProperties.$pinia.state.value.global.ownerInfo;
   data.ip_location={location:'IP属地：江苏'};window.dispatchEvent(new Event('pageshow'));
 });await p.waitForTimeout(360)};
 await spaceSample();console.log('space sample',await read(nick));assert.equal((await read(nick))[0],'属地 江苏');
 await pop.locator('#regions').uncheck();await pop.waitForSelector('#enabled:enabled');await p.bringToFront();
 await visit(space);await nick.waitFor();await spaceSample();assert.equal((await read(nick))[0],'');
 console.log('disabled after reload OK');
}finally{await ctx.close()}})()
