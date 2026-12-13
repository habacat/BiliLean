const start=require('./start.cjs'),assert=require('node:assert/strict');
(async()=>{const ctx=await start();try{
 const p=ctx.pages()[0];p.setDefaultTimeout(16000);
 const pop=await ctx.newPage();await pop.goto(ctx.popupURL);
 await pop.waitForSelector('#enabled:enabled');await p.bringToFront();
 await p.goto('https://www.bilibili.com/video/BV1gA1LzxENZ/?',{waitUntil:'domcontentloaded',timeout:30000});
 await p.waitForSelector('bili-comments',{state:'attached'});
 await p.evaluate(()=>document.querySelector('bili-comments').scrollIntoView());
 const item=p.locator('bili-comment-renderer').first();
 await item.locator('#content').first().waitFor();
 // Render fixture data through the site's own component, without posting anything.
 await item.evaluate(el=>{
  const tags=['UP主觉得很赞','UP主回复过'].map(text_content=>({type:2,text_content,
   label_color_day:'#f2f3f4',text_color_day:'#767676',label_color_night:'#323334',text_color_night:'#a4a4a4'}));
  el.data={...el.data,card_label:tags};
 });
 const labels=item.locator('#tags > .tag:not(:empty)');
 await labels.first().waitFor();assert.equal(await labels.count(),2);
 for(const theme of ['night','day','gray','night']){
  await pop.locator('input[value='+theme+']').check();await p.waitForSelector('html[data-bl-theme='+theme+']',{state:'attached'});
  const tags=item.locator('#tags');await tags.scrollIntoViewIfNeeded();await p.waitForTimeout(260);
  const colors=await labels.evaluateAll(els=>els.map(e=>{let s=getComputedStyle(e);return [e.innerText.trim(),s.backgroundColor,s.color]}));
  console.log(theme,colors);
  for(const [,bg,fg] of colors){
   assert.equal(bg,theme==='day'?'rgb(242, 243, 244)':'rgb(32, 35, 39)');
   assert.equal(fg,theme==='day'?'rgb(118, 118, 118)':'rgb(160, 165, 171)');
  }
  assert.equal(await tags.locator('.tag:empty:visible').count(),0);
  await tags.screenshot({path:'.work/'+process.argv[2]+'-131-label-'+theme+'.png'});
 }
}finally{await ctx.close()}})()
