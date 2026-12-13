const start=require('./start.cjs'),fs=require('node:fs'),assert=require('node:assert/strict');
async function trial(enabled){
 const ctx=await start(enabled);
 try{
  const p=ctx.pages()[0],cdp=await ctx.newCDPSession(p);
  await cdp.send('Performance.enable');await cdp.send('Network.enable');
  const responses=new Map(),done=new Map();
  cdp.on('Network.responseReceived',r=>{if(r.response.url.startsWith('https://'))responses.set(r.requestId,r)});
  cdp.on('Network.loadingFinished',r=>done.set(r.requestId,r.encodedDataLength));
  const metrics=async()=>Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]));
  const before=await metrics();
  const r=await p.goto('https://www.bilibili.com/',{waitUntil:'domcontentloaded',timeout:25000});
  assert.equal(r.status(),200);
  await p.waitForTimeout(5000);
  const after=await metrics();
  const ids=[...responses.keys()].filter(id=>done.has(id));
  const stats={enabled,completed:ids.length,bytes:ids.reduce((s,id)=>s+done.get(id),0),
    jsMs:Math.round((after.ScriptDuration-before.ScriptDuration)*1000),
    taskMs:Math.round((after.TaskDuration-before.TaskDuration)*1000),
    nodes:after.Nodes, scripts:ids.filter(id=>responses.get(id).type==='Script').length,
    images:ids.filter(id=>responses.get(id).type==='Image').length};
  const card=p.locator(enabled?'#bl-home article .cover':'.bili-video-card:visible .bili-video-card__image').first();
  assert.equal(await card.count(),1);
  await card.hover({timeout:3500});
  await p.waitForTimeout(2700);
  stats.media=[...responses.values()].filter(x=>x.response.url.includes('.m4s')).length;
  console.log(stats);return stats;
 }finally{await ctx.close()}
}
(async()=>{
 const rows=[];
 for(const active of [false,true,true,false,false,true]){
  rows.push(await trial(active));
  fs.writeFileSync('.work/bench.json',JSON.stringify(rows,null,2));
 }
})()
