const start=require('./start.cjs'),assert=require('node:assert/strict');
const channel=process.argv[2]||'chrome',prefix='.work/'+channel+'-13-';
(async()=>{const ctx=await start();try{
const p=ctx.pages()[0],blocked=[],loaded=[],faceBlocked=[],faceLoaded=[];
const avatars=process.argv.includes('--avatars');
const pref=await ctx.newPage();
await pref.goto(ctx.popupURL);await pref.waitForSelector('#avatars:enabled');
assert.equal(await pref.locator('#avatars').isChecked(),false);
if(avatars){await pref.locator('#avatars').check();await pref.waitForSelector('#avatars:enabled')}
await pref.close();await p.bringToFront();
p.on('requestfailed',r=>{if(r.url().includes('/bfs/face/'))faceBlocked.push(r.url().split('@').at(-1))});
p.on('response',r=>{
 if(!r.url().includes('/bfs/face/'))return;
 const size=r.url().split('@').at(-1);
 const location=r.headers().location;
 if(r.status()===307 && location===ctx.placeholderURL) {
   console.log('local substitution',r.status(),size);
   return;
 }
 console.log('remote image',r.status(),size,location?.split('?')[0]);
 faceLoaded.push(size);
});
p.on('requestfailed',r=>{if(r.url().includes('bfs/garb/'))blocked.push(r.url().split('@').at(-1))});
p.on('response',r=>{
 if(!r.url().includes('bfs/garb/'))return;
 const size=r.url().split('@').at(-1);
 const location=r.headers().location;
 if(r.status()===307 && location===ctx.placeholderURL) {
   console.log('local substitution',r.status(),size);
   return;
 }
 console.log('remote image',r.status(),size,location?.split('?')[0]);
 loaded.push(size);
});
await p.goto('https://www.bilibili.com/video/BV1J2CBzqEo8/',{waitUntil:'domcontentloaded',timeout:28000});
await p.locator('bili-comments').waitFor({state:'attached',timeout:14000});await p.waitForTimeout(1500);
await p.waitForTimeout(2200);
const header=await p.locator('.bili-header__bar,.bl-compact-header').first().innerText({timeout:6000});console.log(header.replace(/\n/g,' '));
for(const label of ['直播','会员购','漫画','赛事','大会员','创作中心','投稿'])assert.ok(!header.split('\n').includes(label));
for(const label of ['动态','收藏','历史'])assert.ok(header.includes(label));
assert.equal(await p.locator('.new-charge-btn:visible,.bili-avatar-pendent-dom:visible').count(),0);
await p.screenshot({path:prefix+'clean-video.png'});
await p.locator('.bl-jump button').click({timeout:6000});
await p.waitForTimeout(600);
await p.locator('bili-comment-renderer #content').first().waitFor({timeout:13000});
await p.evaluate(()=>{const e=document.querySelector('bili-comments');window.scrollTo({top:scrollY+e.getBoundingClientRect().top-90,behavior:'instant'})});
await p.waitForTimeout(900);
await p.evaluate(()=>{const e=document.querySelector('bili-comments');window.scrollTo({top:scrollY+e.getBoundingClientRect().top-90,behavior:'instant'})});
await p.waitForTimeout(1400);
console.log('comment y',await p.locator('bili-comments').first().boundingBox());
const info=await p.evaluate(()=>{
 const root=document.querySelector('bili-comments').shadowRoot;
 const thread=root.querySelector('bili-comment-thread-renderer');
 const comment=thread.shadowRoot.querySelector('bili-comment-renderer').shadowRoot;
 const avatar=comment.querySelector('bili-avatar')?.shadowRoot;
 const tag=comment.querySelector('bili-comment-user-info').shadowRoot;
 const visible=e=>!!e&&!!e.getClientRects().length;
 return {css:[root,comment,tag,avatar].map(t=>t?.adoptedStyleSheets.length),thread:getComputedStyle(thread).contentVisibility,
 faceVisible:visible(comment.querySelector("#user-avatar")),ornament:visible(comment.querySelector('#ornament')),level:visible(tag.querySelector('#user-level')),up:visible(tag.querySelector('#user-up')),
 layers:[...avatar.querySelectorAll('.layer')].map(visible),face:avatar.querySelector('img')?.naturalWidth,
 reply:visible(comment.querySelector('bili-comment-action-buttons-renderer').shadowRoot.querySelector('#reply button')),
 text:comment.querySelector('bili-rich-text').shadowRoot.textContent.length};
});
console.log({info,blocked,loaded,faceLoaded,faceBlocked});
await p.screenshot({path:prefix+(avatars?'with-faces':'comments')+'.png'});
assert.equal(info.thread,'auto');assert.equal(info.ornament,false);assert.equal(info.level,false);assert.ok(info.text>0 && info.reply);
assert.equal(info.faceVisible,avatars);
if (avatars) assert.ok(info.face>0 && info.layers[0] && !info.layers.slice(1).some(Boolean));
else assert.equal(faceLoaded.filter(x=>/^(48w_48h_1s|[0-9]+w_[0-9]+h_1c_1s)[.]/.test(x)).length,0);
assert.equal(await p.locator('bili-comment-user-sailing-card:visible').count(),0);
assert.equal(loaded.filter(s=>/^(96h\.|\d+w_\d+h_)/.test(s)).length,0);
await p.evaluate(()=>window.scrollBy(0,480));await p.waitForTimeout(420);
await p.screenshot({path:prefix+(avatars?'thread-faces':'thread')+'.png'});
console.log('replies',await p.locator('bili-comment-reply-renderer').count(),'expanders',await p.locator('bili-comment-replies-renderer #view-more').count());
// Use the real rendered thread styles but substitute a one-line test post locally.
const compact=await p.evaluate(async()=>{
 const thread=document.querySelector('bili-comments').shadowRoot.querySelector('bili-comment-thread-renderer');
 const tr=thread.shadowRoot, root=tr.querySelector('bili-comment-renderer').shadowRoot;
 const expander=tr.querySelector('bili-comment-replies-renderer')?.shadowRoot.querySelector('#expander-contents');
 if(expander) expander.replaceChildren();
 root.querySelector('#content').textContent='单行评论高度测试';
 thread.scrollIntoView({block:'center',behavior:'instant'});
 await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
 const bounds=thread.getBoundingClientRect();
 const author=root.querySelector('#header').getBoundingClientRect();
 const footer=root.querySelector('#footer').getBoundingClientRect();
 return {row:bounds.height,authorBottom:author.bottom-bounds.top,footerBottom:footer.bottom-bounds.top};
});
console.log('short thread',compact);
assert.ok(compact.row<=82 && compact.authorBottom<=compact.row && compact.footerBottom<=compact.row);
}finally{await ctx.close()}})()
