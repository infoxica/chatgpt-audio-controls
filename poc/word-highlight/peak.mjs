import {execFileSync} from 'node:child_process';
export async function peakRendererBytes(context){
 if(process.platform!=='win32')return null;
 const cdp=await context.browser().newBrowserCDPSession();
 try{
  const {processInfo}=await cdp.send('SystemInfo.getProcessInfo');
  const ids=processInfo.filter(p=>p.type==='renderer'&&Number.isSafeInteger(p.id)).map(p=>p.id);
  if(!ids.length)return null;
  const command='(Get-Process -Id '+ids.join(',')+' -ErrorAction SilentlyContinue | Measure-Object PeakWorkingSet64 -Maximum).Maximum';
  return Number(execFileSync('powershell.exe',['-NoProfile','-Command',command],{encoding:'utf8'}).trim());
 }finally{await cdp.detach()}
}
