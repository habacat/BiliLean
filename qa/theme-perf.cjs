const start=require('./start.cjs'),fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
 const ctx=await start();
 try{
 const p=ctx.pages()[0],cdp=await ctx.newCDPSession(p);
 await cdp.send('Performance.enable');
 const hd=process.argv.includes('--hd');
 if(hd){
   await p.setViewportSize({width:1920,height:1080});
   await p.route('https://www.bilibili.com/video/**',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><style>body{margin:0} video{width:100%;display:block}</style><div id="bilibili-player"><div class="bpx-player-video-area"><div class="bpx-player-video-wrap"><video autoplay muted loop src="/qa-hd.mp4"></video></div></div></div>'}));
   const file=fs.readFileSync('.work/chart13.mp4');
   await p.route('https://www.bilibili.com/qa-hd.mp4',r=>{
     const start=Number(r.request().headers().range?.match(/bytes=(\d+)/)?.[1]||0);
     return r.fulfill({status:206,headers:{'content-type':'video/mp4','accept-ranges':'bytes','content-range':'bytes '+start+'-'+(file.length-1)+'/'+file.length},body:file.subarray(start)});
   });
 }
 await p.goto('https://www.bilibili.com/video/BV1J2CBzqEo8/',{waitUntil:'domcontentloaded',timeout:26000});
 await p.waitForFunction(()=>document.querySelector('video')?.readyState>=2,null,{timeout:20000});
 const metrics=async()=>Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value]));
 const sample=()=>p.evaluate(()=>{const v=document.querySelector('video'),q=v.getVideoPlaybackQuality();return {at:v.currentTime,frames:q.totalVideoFrames,drops:q.droppedVideoFrames,width:v.videoWidth,height:v.videoHeight,filter:getComputedStyle(document.documentElement).filter}});
 const reset=async()=>{await p.evaluate(async()=>{const v=document.querySelector('video');v.currentTime=1;await v.play()});await p.waitForFunction(()=>{const v=document.querySelector('video');return v.currentTime>1.5&&!v.paused&&!v.seeking},null,{timeout:9000})};
 await reset();await p.waitForTimeout(5000);
 const rows=[];
 for(const theme of ['night','gray','day','gray','day','night','day','night','gray']){
  const sw=ctx.serviceWorkers()[0];
  await sw.evaluate(theme=>chrome.storage.local.set({theme}),theme);
  await p.waitForSelector('html[data-bl-theme='+theme+']',{state:'attached',timeout:3000});
  await reset();const a=await sample(),m=await metrics();
  await p.waitForTimeout(4600);
  const b=await sample(),n=await metrics();
  assert.equal(a.filter,theme==='gray'?'grayscale(1)':'none');
  const row={theme,pixels:[a.width,a.height],seconds:+(b.at-a.at).toFixed(3),frames:b.frames-a.frames,dropped:b.drops-a.drops,scriptMs:Math.round(1000*(n.ScriptDuration-m.ScriptDuration)),taskMs:Math.round(1000*(n.TaskDuration-m.TaskDuration))};
  console.log(row);rows.push(row);
  fs.writeFileSync(hd?'.work/perf13hd.json':'.work/perf13.json',JSON.stringify(rows,null,2));
  assert.ok(row.seconds>4.2 && row.seconds<5.2 && row.frames>60);
 }
 }finally{await ctx.close()}
})()
