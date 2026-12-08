type Widget = {render(el:string,options:Record<string,unknown>):string;reset(id:string):void;remove(id:string):void};
const state = JSON.parse(document.getElementById('feedback-state')!.textContent!);
const el = <T extends HTMLElement = HTMLElement>(id:string) => document.getElementById(id) as T;
const form = el<HTMLFormElement>('form'), note = el<HTMLTextAreaElement>('note'), area=el<HTMLSelectElement>('area');
const send=el<HTMLButtonElement>('send'), skip=el<HTMLButtonElement>('skip'), error=el('error');
const reason=()=>form.querySelector<HTMLInputElement>('input[name="reason"]:checked')?.value;
let token='', requestId=crypto.randomUUID(), previous='', busy=false, widgetId:string|undefined;
let widget:Widget|undefined;
function followUp() {
  const selected=reason(), bug=selected==='bug'||selected==='broken', suggestion=selected==='suggestion'||selected==='missing';
  el('follow-up').hidden=!(bug||suggestion);
  el('area-label').textContent=bug?state.questions.bug:state.questions.goal;
  note.placeholder=bug?state.questions.result:suggestion?state.questions.goal:'';
  for(const option of area.querySelectorAll<HTMLOptionElement>('[data-bug]')) {option.hidden=!bug; option.disabled=!bug;}
  area.value='';
}
form.addEventListener('change',e=>{if((e.target as HTMLInputElement).name==='reason')followUp()});
followUp();

// Carry only the form fields across this tab's language navigation. A fresh
// page still obtains its own Turnstile token and submission ID.
const draftKey = 'feedback:language-draft:v1';
try {
  const raw = sessionStorage.getItem(draftKey);
  if (raw) {
    sessionStorage.removeItem(draftKey);
    const draft = JSON.parse(raw);
    if (draft.destination === location.pathname + location.search) {
      const selected = Array.from(form.querySelectorAll<HTMLInputElement>('input[name="reason"]')).find(input => input.value === draft.reason);
      if (selected) selected.checked = true;
      followUp();
      if (!el('follow-up').hidden && Array.from(area.options).some(o => !o.disabled && o.value === draft.area)) area.value = draft.area;
      if (typeof draft.note === 'string') note.value = draft.note.slice(0, note.maxLength);
      el<HTMLInputElement>('agreement').checked = draft.agreement === true;
    }
  }
} catch { /* A fresh form also works with tab storage disabled. */ }

document.addEventListener('click',e=>{
  const link=(e.target as Element)?.closest<HTMLAnchorElement>('a[href^="/feedback?lang="]');
  if (!link) return;
  const url=new URL(link.href);
  for (const key of ['source','version','browser','os'] as const) url.searchParams.set(key,state[key]);
  if(reason()) url.searchParams.set('intent',reason()!);
  link.setAttribute('href', url.pathname + url.search + url.hash);
  if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || link.target === '_blank') return;
  if (busy) { e.preventDefault(); return; }
  try {
    sessionStorage.setItem(draftKey, JSON.stringify({destination:url.pathname+url.search,
      reason:reason(), area:area.value, note:note.value, agreement:el<HTMLInputElement>('agreement').checked}));
  } catch {
    // Keep an unfinished draft visible if the browser blocks the handoff.
    if (reason() || note.value || el<HTMLInputElement>('agreement').checked) { e.preventDefault(); error.textContent=state.error; }
  }
},true);
function renderChallenge(){
  if(!widget)return;
  if(widgetId!==undefined)widget.remove(widgetId);
  token='';
  widgetId=widget.render('#challenge',{sitekey:state.siteKey,action:'feedback',theme:document.documentElement.dataset.theme || 'auto',size:'flexible',
    callback:(v:string)=>{token=v},'expired-callback':()=>{token=''},'error-callback':()=>{token='';error.textContent=state.error}});
}
const script=document.createElement('script');
script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
script.onload=()=>{widget=(window as unknown as {turnstile:Widget}).turnstile;renderChallenge()};
script.onerror=()=>{error.textContent=state.error};
document.head.append(script);
new MutationObserver(renderChallenge).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
skip.onclick=()=>{if(busy)return;el('survey').hidden=true;const done=el('done'); done.hidden=false;done.textContent=state.goodbye;done.focus()};
form.onsubmit=async e=>{
  e.preventDefault();if(busy)return;
  const selected=reason();
  if(!selected){error.textContent=state.choose;form.querySelector<HTMLInputElement>('input[name=reason]')?.focus();return}
  if(!form.reportValidity())return;
  const {width,height}=window.screen,screenResolution=[width,height].every(v=>Number.isInteger(v)&&v>0&&v<100000)?width+'x'+height:undefined;
  const data={source:state.source,locale:state.locale,version:state.version,browser:state.browser,os:state.os,reason:selected,comment:note.value,
    area:el('follow-up').hidden?undefined:area.value||undefined,acceptedTerms:el<HTMLInputElement>('agreement').checked,screenResolution};
  const serial=JSON.stringify(data);
  if(previous&&serial!==previous)requestId=crypto.randomUUID();
  previous=serial;busy=true;error.textContent='';send.textContent=state.sending;
  const fields=form.querySelectorAll<HTMLInputElement|HTMLButtonElement|HTMLSelectElement|HTMLTextAreaElement>('input,textarea,select,button');
  fields.forEach(field=>field.disabled=true);
  try{
    const res=await fetch('/api/feedback',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({...data,id:requestId,token,website:el<HTMLInputElement>('website').value}),signal:AbortSignal.timeout(15000)});
    const result=await res.json();
    if(!res.ok||result.saved!==true||result.id!==requestId)throw Error();
    location.assign(state.base+'#support');
  }catch{
    error.textContent=state.error;token='';if(widgetId!==undefined)widget?.reset(widgetId);
    busy=false;send.textContent=state.send;fields.forEach(field=>field.disabled=false);
  }
};
export {};
