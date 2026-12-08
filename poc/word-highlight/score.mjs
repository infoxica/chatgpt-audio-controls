import fs from 'node:fs';
import {align,normalize} from './alignment.js';
// Independently match reference and ASR sequences using edit distance, then
// compare the indices selected by the live aligner, including repeated words.
function referencePairs(ref,heard){
 const d=Array.from({length:ref.length+1},()=>new Uint16Array(heard.length+1));
 for(let i=0;i<=ref.length;i++)d[i][0]=i;
 for(let j=0;j<=heard.length;j++)d[0][j]=j;
 for(let i=1;i<=ref.length;i++)for(let j=1;j<=heard.length;j++)
 d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+Number(ref[i-1]!==heard[j-1]));
 let i=ref.length,j=heard.length;const pairs=new Map();
 while(i||j){
  if(i&&j&&d[i][j]===d[i-1][j-1]+Number(ref[i-1]!==heard[j-1])){
   if(ref[i-1]===heard[j-1])pairs.set(j-1,i-1);
   i--;j--;
  }else if(i&&d[i][j]===d[i-1][j]+1)i--;else j--;
 }
 return pairs;
}
const result=[];
for(const channel of ['chrome','msedge'])for(const size of ['short','long']){
 const path='build/word-demo-'+channel+'/results-'+size+'.json';
 const {first:f,replay:r}=JSON.parse(fs.readFileSync(path));
 const short=size==='short';
 const ref=fs.readFileSync(short?new URL('./short-reference.tsv',import.meta.url):'build/word-fixtures/long.wav.tsv','utf8').trim().split(/\r?\n/).map(line=>line.split('\t'));
 const expected=ref.map(row=>normalize(row[1]));
 const actual=f.words.map(w=>normalize(w.text)),source=short?expected:fs.readFileSync('build/word-fixtures/long.txt','utf8').trim().split(/\s+/).map(normalize);
 if(source.join(' ')!==expected.join(' '))throw Error('Fixture text and reference transcript differ');
 const mapped=align(source,actual),gold=referencePairs(expected,actual),errors=[];
 let correct=0,wrong=0;
 for(const [j,i] of mapped){
  if(i!==gold.get(j)){wrong++;continue}
  correct++;
  if(short)errors.push(Math.abs(Number(ref[i][0])-f.words[j].timestamp[0])*1000);
 }
 errors.sort((a,b)=>a-b);
 const round=n=>n==null?null:Math.round(n);
 result.push({channel,size,clipSeconds:f.duration,referenceWords:source.length,correct,skipped:source.length-correct-wrong,wrong,medianOnsetMs:short?round(errors[Math.floor(errors.length/2)]):null,
 retainedMs:round(f.retained-f.request),firstMs:f.first===null?null:round(f.first-f.request),completeMs:round(f.complete-f.request),firstCoveragePct:round(100*f.active/f.duration),replayCoveragePct:round(100*r.active/r.duration)});
}
console.table(result);
fs.writeFileSync('build/word-highlight-measurements.json',JSON.stringify(result,null,2));
