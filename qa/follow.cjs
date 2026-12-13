const start=require('./start.cjs'),assert=require('node:assert/strict');
const prefix='.work/'+process.argv[2]+'-134-';
(async()=>{const ctx=await start();try{
 const p=ctx.pages()[0];p.setDefaultTimeout(13000);
 await p.goto('https://www.bilibili.com/video/BV1PUCHzwE2x/',{waitUntil:'domcontentloaded',timeout:26000});
 await p.waitForSelector('.upinfo-btn-panel .follow-btn-inner[data-bl-label]');await p.waitForTimeout(950);await require('./guest.cjs')(p);
 const panel=p.locator('.up-panel-container').first(),label=p.locator('.upinfo-btn-panel .follow-btn-inner:visible').first();
 const snap=async name=>panel.screenshot({path:prefix+name+'.png'});
 await snap('natural');
 console.log('native',await label.innerText(),await label.getAttribute('title'));
 for(const width of [1440,1100,1280,1660,1920,2560]){
  await p.setViewportSize({width,height:890});await p.waitForTimeout(350);
  for(const [name,status] of [['李永乐老师官方','关注 349.4万'],['这是一个特别特别长的名字用来测试省略','已关注']]){
   await panel.evaluate((e,[name,status])=>{
    e.querySelector('.up-name').firstChild.textContent=name;
    e.querySelector('.up-detail-top').dataset.blRegion='属地 海南';
    e.querySelector('.up-detail-bottom').textContent='当了很多年中学老师，一个理想主义者';
    const el=e.querySelector('.follow-btn-inner');el.lastChild.textContent=status;
   },[name,status]);await p.waitForTimeout(125);
   const info=await panel.evaluate(panel=>{
     const rect=s=>panel.querySelector(s).getBoundingClientRect();
     const r=rect('.up-info--right'),row=rect('.up-detail-top'),btn=rect('.follow-btn-inner').toJSON(),msg=rect('.send-msg'),bio=rect('.up-detail-bottom');
     const label=panel.querySelector('.follow-btn-inner'),b=label.closest('.follow-btn').getBoundingClientRect();
     const hit=document.elementFromPoint(btn.x+btn.width/2,btn.y+btn.height/2);
     return {width:innerWidth,right:r.right-b.right,align:b.y+b.height/2-row.y-row.height/2,gap:b.x-msg.right,gapBio:bio.y-b.bottom,title:label.title,
       h:r.height,overflow:panel.querySelector('.up-info--right').scrollWidth-r.width,buttonWidth:b.width,
       text:label.dataset.blLabel,hit:!!hit?.closest('.follow-btn'),delta:panel.getBoundingClientRect().bottom-document.querySelector('.video-info-container').getBoundingClientRect().bottom};
   });
   console.log(JSON.stringify(info));
   if(width===1440||width===1920)await snap(width+'-'+(status==='已关注'?'following':'follow'));
   assert.ok(info.hit&&Math.abs(info.right)<1 && Math.abs(info.align)<1 && info.gap>0&&info.gapBio>=0&&info.h<60&&info.overflow<1&&Math.abs(info.delta)<1.1);
   assert.equal(info.text,status.split(' ')[0]);assert.equal(info.title,status==='已关注'?'':status);
  }
 }
}finally{await ctx.close()}})()
