import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
const bridge=await readFile('dist/content/settings-bridge.js','utf8');

for(const failure of ['throw','reject','missing-id']) test(`invalidated bridge handles ${failure} without errors, defaults or repeated API calls`,async({page})=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('https://chatgpt.com/**',r=>r.fulfill({contentType:'text/html',body:'<button id="focus">Focus</button>'}));
  await page.goto('https://chatgpt.com/');await page.bringToFront();
  await page.evaluate(failure=>{
    window.failure=failure;window.invalidated=false;window.apiCalls=0;window.messages=[];
    const call=value=>{
      window.apiCalls++;
      if(window.invalidated){if(window.failure==='reject')return Promise.reject(new Error('Extension context invalidated.'));throw new Error('Extension context invalidated.');}
      return Promise.resolve(value);
    };
    const chrome={runtime:{get id(){return window.invalidated&&window.failure==='missing-id'?undefined:'fixture';},sendMessage:()=>call({commands:{}}),onMessage:{addListener(){}}},storage:{sync:{get:()=>call({'cgpt-ra-settings':{autoReadResponses:true,estimatedHighlight:true}})},local:{get:()=>call({}),set:()=>call()},onChanged:{addListener(){}}}};
    Object.defineProperty(window,'chrome',{value:chrome,configurable:true});
    window.addEventListener('message',e=>{if(e.source===window)window.messages.push(e.data);});
  },failure);
  await page.addScriptTag({content:bridge});
  await expect.poll(()=>page.evaluate(()=>window.messages.some(m=>m.type==='CGPT_RA_SETTINGS_UPDATE'&&m.settings.autoReadResponses))).toBe(true);
  await page.evaluate(()=>{window.invalidated=true;window.messages=[];});
  await page.locator('#focus').click();
  for(const type of ['CGPT_RA_SETTINGS_REQUEST','CGPT_RA_OPEN_SETTINGS','CGPT_RA_OPEN_TOUR','CGPT_RA_LAYOUT_REQUEST']) await page.evaluate(type=>window.postMessage({source:'chatgpt-audio-controls-settings-bridge',type},'*'),type);
  await page.evaluate(()=>{
    window.postMessage({source:'chatgpt-audio-controls-settings-bridge',type:'CGPT_RA_THEME_UPDATE',theme:{chatTheme:'blue',isDark:true,updatedAt:Date.now()}},'*');
    window.postMessage({source:'chatgpt-audio-controls-engagement',type:'request',id:'after-reload',action:{type:'read'}},'*');
  });
  await expect.poll(()=>page.evaluate(()=>window.messages.find(m=>m.id==='after-reload'&&m.type==='result')?.ok)).toBe(false);
  const calls=await page.evaluate(()=>window.apiCalls);
  await page.locator('#focus').click();await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  expect(await page.evaluate(()=>window.apiCalls)).toBe(calls);
  expect(await page.evaluate(()=>window.messages.some(m=>m.type==='CGPT_RA_SETTINGS_UPDATE'))).toBe(false);
  expect(errors).toEqual([]);
});
