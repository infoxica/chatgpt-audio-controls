import {test,expect} from '@playwright/test';
import {execFileSync} from 'node:child_process';
const source=execFileSync('bun',['-e',`const result=await Bun.build({entrypoints:['src/content/dictation.ts'],target:'browser',format:'esm'});console.log(await result.outputs[0].text());`],{encoding:'utf8'});
async function setup(page) {
  await page.route('https://chatgpt.com/**',r=>r.fulfill({contentType:'text/html',body:'<form><div contenteditable></div><button type="button" data-dictation-button="idle">Dictate</button><button type="button" id="voice">Voice mode</button><button id="send">Send</button></form>'}));
  await page.goto('https://chatgpt.com/');await page.bringToFront();
  await page.addScriptTag({type:'module',content:source.replace(/export\s*\{[^}]*\};?\s*$/,'')+'\nwindow.toggleDictation=toggleDictation;window.dictationState=dictationState;'});
  await page.waitForFunction(()=>window.toggleDictation);
  await page.evaluate(()=>{window.voice=0;window.sent=0;window.clicks=0;document.querySelector('#voice').onclick=()=>window.voice++;document.querySelector('form').onsubmit=e=>{e.preventDefault();window.sent++;};});
}
test('dictation toggles only native microphone and acknowledges state without submitting',async({page})=>{
  await setup(page);await page.evaluate(()=>document.querySelector('[data-dictation-button]').onclick=e=>{window.clicks++;e.currentTarget.dataset.dictationButton=e.currentTarget.dataset.dictationButton==='idle'?'recording':'idle';});
  expect(await page.evaluate(()=>Promise.all([window.toggleDictation(),window.toggleDictation()]))).toEqual([{ok:true,state:'recording'},{ok:false,state:'recording'}]);
  expect(await page.evaluate(()=>window.toggleDictation())).toEqual({ok:true,state:'idle'});
  expect(await page.evaluate(()=>({voice:window.voice,sent:window.sent,clicks:window.clicks}))).toEqual({voice:0,sent:0,clicks:2});
});
test('dictation fails closed for modal, unknown native state, permission denial and missing mic',async({page})=>{
  await setup(page);await page.evaluate(()=>{const d=document.createElement('dialog');d.innerText='Permission';document.body.append(d);d.showModal();});
  expect((await page.evaluate(()=>window.toggleDictation())).ok).toBe(false);
  await page.evaluate(()=>{document.querySelector('dialog').remove();document.querySelector('[data-dictation-button]').dataset.dictationButton='processing';});
  expect((await page.evaluate(()=>window.toggleDictation())).ok).toBe(false);
  await page.evaluate(()=>{document.querySelector('[data-dictation-button]').dataset.dictationButton='idle';});
  expect((await page.evaluate(()=>window.toggleDictation())).ok).toBe(false);
  await page.evaluate(()=>document.querySelector('[data-dictation-button]').remove());
  expect(await page.evaluate(()=>window.toggleDictation())).toEqual({ok:false,state:'unavailable'});
  expect(await page.evaluate(()=>window.voice+window.sent)).toBe(0);
});
