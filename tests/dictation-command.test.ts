import { expect, test } from 'bun:test';
import { runInNewContext } from 'node:vm';
const build = await Bun.build({entrypoints:['src/background/dictation-command.ts'],target:'browser',format:'cjs'});
const source = await build.outputs[0].text();
function fixture() {
  const handlers:Record<string,Function>={}, calls:any[]=[];
  const data:any={}; let state='idle', allowed=true;
  const event=(key:string)=>({addListener:(fn:Function)=>handlers[key]=fn});
  const chrome={runtime:{id:'test',getManifest:()=>({name:'Audio Controls'}),onMessage:event('message')},commands:{onCommand:event('command')},
    storage:{session:{get:async()=>data,set:async(v:any)=>Object.assign(data,v)},sync:{get:async()=>({'cgpt-ra-settings.enableShortcuts':allowed})}},
    tabs:{get:async(id:number)=>({id,windowId:1,active:true}),update:async(...args:any[])=>calls.push(['tab',...args]),onRemoved:event('removed'),
      sendMessage:async(id:number,m:any,options:any)=>{calls.push([m.type,id,options]); if(m.type==='dictation-probe')return{eligible:true};state=state==='idle'?'recording':'idle';return{ok:true,state};}},
    windows:{get:async()=>({focused:true}),update:async(...args:any[])=>calls.push(['window',...args])},
    action:{setBadgeText:async(v:any)=>calls.push(['badge',v]),setTitle:async()=>{}}};
  const module={exports:{} as any};
  runInNewContext(source,{module,exports:module.exports,chrome,URL,navigator:{language:'en'},console});
  module.exports.installDictationRouting();
  const settle=()=>new Promise(r=>setTimeout(r,10));
  const focus=async(tab:number)=>{let reply:any;handlers.message({type:'dictation-focus'},{id:'test',frameId:0,tab:{id:tab},documentId:`doc${tab}`,url:'https://chatgpt.com/c/test'},(value:any)=>reply=value);await settle();return reply;};
  return{chrome,handlers,calls,data,settle,focus,disable:()=>allowed=false};
}
test('global dictation focuses a validated document, deduplicates, and pins the recording tab',async()=>{
  const f=fixture();await f.focus(1);f.handlers.command('toggle-dictation');f.handlers.command('toggle-dictation');await f.settle();
  expect(f.calls.filter(c=>c[0]==='dictation-toggle')).toEqual([['dictation-toggle',1,{documentId:'doc1'}]]);
  await f.focus(2);f.handlers.command('toggle-dictation');await f.settle();
  expect(f.calls.filter(c=>c[0]==='dictation-toggle').map(c=>c[1])).toEqual([1,1]);
  f.handlers.command('toggle-dictation');await f.settle();expect(f.calls.filter(c=>c[0]==='dictation-toggle').map(c=>c[1])).toEqual([1,1,2]);
});
test('closed documents fail explicitly without clicking another tab; focus errors always acknowledge',async()=>{
  const f=fixture();await f.focus(1);f.chrome.tabs.get=async()=>{throw Error('closed');};
  f.handlers.command('toggle-dictation');await f.settle();expect(f.calls.some(c=>c[0]==='dictation-toggle')).toBe(false);
  expect(f.calls).toContainEqual(['badge',{text:'!'}]);expect(await f.focus(2)).toEqual({ok:false});
});
test('disabled shortcuts never focus or invoke native dictation',async()=>{
  const f=fixture();await f.focus(1);f.disable();f.handlers.command('toggle-dictation');await f.settle();expect(f.calls).toEqual([]);
});

test('late startup and an unavailable probe keep the shortcut pinned to the recording document',async()=>{
  const f=fixture(), toggles:number[]=[];
  const key='cgpt-ra-dictation-targets';
  let state='idle';
  f.chrome.tabs.sendMessage=async(id,m)=>{
    if(m.type==='dictation-probe')return {eligible:state!=='unavailable',state};
    toggles.push(id);
    expect(f.data[key].recording).toEqual({tab:id,document:'doc'+id});
    if(toggles.length===1)return {ok:false,state:'busy'};
    return {ok:true,state:'idle'};
  };
  const shortcut=async()=>{f.handlers.command('toggle-dictation');await f.settle();};
  await f.focus(1);await shortcut();await f.focus(2);
  state='unavailable';await shortcut();
  expect(toggles).toEqual([1]);
  state='recording';await shortcut();
  expect(toggles).toEqual([1,1]);
  state='idle';await shortcut();
  expect(toggles).toEqual([1,1,2]);
});
