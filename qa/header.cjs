const start=require('./start.cjs'),assert=require('node:assert/strict');
(async()=>{const ctx=await start();try{
const p=ctx.pages()[0]; p.setDefaultTimeout(16000);p.on('pageerror',e=>console.log('web',e.message.slice(0,130)));
await p.route('https://api.bilibili.com/x/web-interface/nav**',async r=>{
 const u=new URL(r.request().url());if(!u.pathname.endsWith('/nav'))return r.continue();
 const guest={data:{face:'//i0.hdslb.com/bfs/face/member/noface.jpg',wbi_img:{img_url:'',sub_url:''}}};
 await r.fulfill({headers:{'Access-Control-Allow-Origin':'https://www.bilibili.com','Access-Control-Allow-Credentials':'true'},json:{code:0,message:'0',ttl:1,data:{...guest.data,isLogin:true,mid:11223344,uname:'本地测试',money:0,level_info:{current_level:2,current_exp:10,next_exp:20},vip:{status:0,type:0,label:{}},official:{role:0},officialVerify:{type:-1},pendant:{pid:0},wallet:{bcoin_balance:0}}}});
});
await p.route('**/bfs/archive/qa-header-test.jpg*',r=>r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="128" height="72"><rect width="128" height="72" fill="#243942"/><path d="M58 24L78 36L58 48Z" fill="#b8cacf"/></svg>'}));
await p.route('**/x/web-interface/history/cursor**',r=>r.fulfill({json:{code:0,data:{list:Array.from({length:10},(_,i)=>({cover:'//i0.hdslb.com/bfs/archive/qa-header-test.jpg',title:'历史预览中的较长视频标题能否完整显示？布局测试 '+i,progress:281,duration:1893,author_name:'示例账号',view_at:Math.floor(Date.now()/1000)-i*80,history:{business:'archive',bvid:'BV1gA1LzxENZ',page:1,dt:2,oid:1}}))}},headers:{'Access-Control-Allow-Origin':'https://www.bilibili.com','Access-Control-Allow-Credentials':'true'}}));
await p.goto('https://www.bilibili.com/video/BV1gA1LzxENZ/?',{waitUntil:'domcontentloaded',timeout:25000});await p.waitForSelector('.bili-header__bar');await p.waitForTimeout(2800);
const prefix='.work/'+process.argv[2]+'-131-';
await p.locator('.history-entry').first().waitFor();
await require('./guest.cjs')(p);
const names=['history','dynamic','favorite','message'];
for(const width of [1440,1040,1280,1920,1660,900,768,640,520]){
 await p.setViewportSize({width,height:width===1040?690:930});await p.waitForTimeout(450);

 for(const name of names) {
  const item=p.locator('.bili-header__bar .'+name+'-entry').first();
  await item.locator('.right-entry__item-trigger').first().hover({timeout:5000});
  const panel=item.locator('.v-popover-content').first();
  await panel.waitFor({timeout:5500});await p.waitForTimeout(360);
  if(name==='history')await p.locator('.header-history-card__info--title').first().waitFor({timeout:4500});
  const result=await panel.evaluate(el=>{
   const r=el.getBoundingClientRect();
   const titles=[...el.querySelectorAll('.header-history-card__info--title')].map(t=>t.getBoundingClientRect());
   return {margin:Math.floor(document.documentElement.clientWidth-r.right),left:r.left,
    scroll:el.scrollWidth-el.clientWidth,cards:titles.length,inner:titles.every(t=>t.left>=r.left&&t.right<=r.right+0.5)};
  });

  console.log(width,name,result);
  if(name==='history'){
    assert.equal(result.cards,10);assert.ok(result.inner);
    if(width===1440)await p.screenshot({path:prefix+'history.png'});
  }
  assert.ok(result.left>=5 && result.margin>=10 && result.scroll<=1);
  await p.mouse.move(40,230);
 }
}
}finally{await ctx.close()}})()
