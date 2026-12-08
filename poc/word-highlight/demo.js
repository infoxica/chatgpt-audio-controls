import {createWordPlayer} from './player.js';
const audio = document.querySelector('audio');
const output = document.querySelector('output');
const root = document.querySelector('article');
const notify = (type,extra={})=>window.postMessage({channel:'word-poc-bridge',type,...extra},location.origin);
let enabled=false;
const player=createWordPlayer(()=>({
  session:1, root, media:enabled?audio:null, time:audio.currentTime, paused:audio.paused,
  stop:false, ended:audio.ended, blob:async()=>(await fetch('focus.wav')).blob(),
}),message=>{output.textContent=message},()=>player.update());
window.addEventListener('message',async event=>{
 const m=event.data;
 if(event.source!==window||m?.channel!=='word-poc-page'||m.type!=='audio')return;
 try{
  const result=await chrome.runtime.sendMessage({type:'word-poc-gate'});
  if(!result?.words)throw Error();
  notify('batch',{id:m.id,words:result.words});
  output.textContent='Word timings ready. Replay to follow from the beginning.';
 }catch{output.textContent='Word timings unavailable. You can continue listening.'}
});
for(const type of ['play','pause','seeked','ended','ratechange']){
 audio.addEventListener(type,()=>{enabled=true;player.update()});
}
notify('enabled',{value:true});
