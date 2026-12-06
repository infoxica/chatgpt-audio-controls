import {expect} from '@playwright/test';
export async function checkIsolation(context,first){
 const second=await context.newPage();
 await second.goto('https://chatgpt.com/');await second.bringToFront();
 await expect(second.locator('#cgpt-ra-floating-toggle')).toBeVisible();
 const version=await context.newCDPSession(second);
 let workerVersion;
 version.on('ServiceWorker.workerVersionUpdated',({versions})=>{
  const active=versions.find(v=>v.scriptURL.endsWith('/background.js')&&v.runningStatus==='running');
  if(active)workerVersion=active.versionId;
 });
 await version.send('ServiceWorker.enable');
 for(const p of [first,second])await p.evaluate(()=>{
  window.trace=[];
  window.addEventListener('message',e=>{if(e.data?.channel?.startsWith('word-poc'))trace.push([e.data.channel,e.data.type,e.data.id])});
 });
 const start=async p=>{
  await p.bringToFront();
  await p.evaluate(()=>{trace.length=0});
  await p.locator('#read').click();
  await p.waitForFunction(()=>trace.some(e=>e[1]==='audio'));
  return p.evaluate(()=>trace.find(e=>e[1]==='audio')[2]);
 };
 const older=await start(first),newer=await start(second);
 await second.waitForFunction(()=>document.querySelector('audio').currentTime>.4);
 await second.evaluate(()=>{history.pushState({},'','/c/fiction-next');document.querySelector('[data-message-id="focus"]').dataset.messageId='another'});
 await expect.poll(()=>second.evaluate(()=>CSS.highlights.get('cgpt-word-poc')?.size||0)).toBe(0);
 if(await first.evaluate(id=>trace.some(e=>e[2]===id),newer)||await second.evaluate(id=>trace.some(e=>e[2]===id),older))throw Error('Timing messages crossed documents');
 await start(first);
 await expect.poll(()=>workerVersion).toBeTruthy();
 await version.send('ServiceWorker.stopWorker',{versionId:workerVersion});
 await first.waitForFunction(()=>document.querySelector('audio').currentTime>.5);
 await first.evaluate(()=>{history.pushState({},'','/c/fiction-restarted')});
 await expect.poll(()=>first.evaluate(()=>CSS.highlights.get('cgpt-word-poc')?.size||0)).toBe(0);
 await start(first);
 await first.waitForFunction(()=>trace.some(e=>e[1]==='done'),null,{timeout:30000});
 const errorId=await first.evaluate(()=>{
  const id=crypto.randomUUID();
  window.postMessage({channel:'word-poc-page',type:'audio',id,session:9393,blob:new Blob(['fictional invalid audio'])},location.origin);
  return id;
 });
 await first.waitForFunction(id=>trace.some(e=>e[1]==='error'&&e[2]===id),errorId);
 await first.waitForFunction(()=>document.querySelector('audio').ended);
 await second.close();
 console.log('Passed packaged two-tab transfer, navigation cancellation, service worker restart, failed decode and uninterrupted native playback.');
}
