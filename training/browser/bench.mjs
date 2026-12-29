import {chromium} from 'playwright-core';
import {readFileSync,writeFileSync} from 'node:fs';
const inputs=JSON.parse(readFileSync('../artifacts/q4_predictions.json'));
const [warmup,...indices]=readFileSync('../artifacts/timing.txt','utf8').trim().split('\n').map(l=>Number(l.split(' ')[0]));
const sessions=[], runs=[];
for(let start=0;start<indices.length;start+=4){
 const b=await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true});
 try {
  const page=await b.newPage();
  page.on('pageerror',e=>console.log('ERROR',e.message));
  page.on('console',m=>{if(/offloaded|adapter_info|error|failed/i.test(m.text()))console.log(m.text().slice(0,400))});
  await page.goto('http://127.0.0.1:4179/?test');
  const load=await page.evaluate(async()=>{
   window.engine=await import('/engine.js');
   return window.engine.load(console.log);
  });
  sessions.push({load});
  await page.context().setOffline(true);
  for(const index of [warmup,...indices.slice(start,start+4)]){
   const row=inputs[index], [context,said]=row.context.split('\nAlready said: ');
   const result=await page.evaluate(async input=>window.engine.generate(input,43+6*input.index),
     {context,said,keys:row.keys.split(' '),index});
   if(index===warmup)sessions.at(-1).warmup=result.ms;
   else runs.push({index,...result});
   console.log(index,Math.round(result.ms),result.attempts.map(a=>a.text).join(' / '),result.attempts.map(a=>a.valid));
   writeFileSync('../artifacts/webgpu-bench.json',JSON.stringify({sessions,runs},null,2));
  }
 }finally{await b.close()}
}
