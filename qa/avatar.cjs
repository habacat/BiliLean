const start=require('./start.cjs'),assert=require('node:assert/strict');
(async()=>{const ctx=await start();try{
const p=ctx.pages()[0]; p.setDefaultTimeout(16000);p.on('pageerror',e=>console.log('web',e.message.slice(0,130)));
await p.route('https://api.bilibili.com/x/web-interface/nav**',async r=>{
 const u=new URL(r.request().url());if(!u.pathname.endsWith('/nav'))return r.continue();
 const guest={data:{face:'//i0.hdslb.com/bfs/face/member/noface.jpg',wbi_img:{img_url:'',sub_url:''}}};
 await r.fulfill({headers:{'Access-Control-Allow-Origin':'https://www.bilibili.com','Access-Control-Allow-Credentials':'true'},json:{code:0,message:'0',ttl:1,data:{...guest.data,isLogin:true,mid:11223344,uname:'本地测试',money:0,level_info:{current_level:2,current_exp:10,next_exp:20},vip:{status:0,type:0,label:{}},official:{role:0},officialVerify:{type:-1},pendant:{pid:0},wallet:{bcoin_balance:0}}}});
});
await p.goto('https://www.bilibili.com/video/BV1gA1LzxENZ/?',{waitUntil:'domcontentloaded',timeout:25000});await p.waitForSelector('.bili-header__bar');await p.waitForTimeout(2800);
const prefix='.work/'+process.argv[2]+'-134-';
await p.locator('.history-entry').first().waitFor();
await require('./guest.cjs')(p);

const header=await p.locator('.bili-header__bar').first().innerText();
for(const text of ['大会员','投稿','创作中心'])assert.ok(!header.split('\n').includes(text));
const pop=await ctx.newPage();await pop.goto(ctx.popupURL);await pop.waitForSelector('#enabled:enabled');
await p.bringToFront();
const avatar=p.locator('.bili-header__bar .header-avatar-wrap .header-entry-mini img').first();
const inspect=async()=>avatar.evaluate(el=>{const s=getComputedStyle(el),r=el.getBoundingClientRect();return {border:s.borderWidth,round:s.borderRadius,shadow:s.boxShadow,width:r.width,height:r.height}});
for(const theme of ['night','day','gray']){
 await pop.locator('input[value='+theme+']').check();await p.waitForSelector('html[data-bl-theme='+theme+']',{state:'attached'});
 await p.bringToFront();await p.waitForTimeout(380);
 const info=await inspect();console.log(theme,info);assert.equal(info.border,'0px');assert.equal(info.shadow,'none');assert.equal(info.round,'50%');assert.equal(info.width,info.height);
 const b=await avatar.boundingBox();await p.screenshot({path:prefix+'avatar-'+theme+'.png',clip:{x:b.x-8,y:b.y-8,width:b.width+16,height:b.height+16}});
 await p.mouse.move(b.x+b.width/2,b.y+b.height/2);await p.waitForTimeout(760);
 await p.screenshot({path:prefix+'hover-'+theme+'.png',clip:{x:b.x-170,y:0,width:345,height:230}});
 await p.locator('.header-avatar-wrap .v-popover-content').first().waitFor({timeout:3000});
 await p.waitForTimeout(420);
 const hover=await p.locator('.header-avatar-wrap img:visible').evaluateAll(els=>els.map(e=>[e.parentElement.parentElement.className,getComputedStyle(e).borderWidth,e.getBoundingClientRect().width]));
 console.log('hovered',hover);assert.ok(hover.length===1 && hover[0][1]==='0px' && hover[0][2]>info.width);
 await p.mouse.move(25,280);await p.waitForTimeout(650);
}
}finally{await ctx.close()}})()
