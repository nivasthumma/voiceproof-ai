// Finds the details that must survive speech in a free-form message, then looks for each one in a transcript.
import {normalize} from './evaluate.mjs';
import {spokenValues,spokenDate,spokenTime,dayHour,beforeScale} from './spoken.mjs';
const zeroes=[0x966,0xbe6,0xc66,0xce6,0xd66];
const plain=s=>String(s??'').normalize('NFC').replace(/\p{Nd}/gu,c=>{const n=c.codePointAt(0),base=zeroes.find(z=>n>=z&&n<z+10);return base===undefined?c:String(n-base);});
const money='(?:rupees?|rs|inr|रुपये|रुपए|रूपये|रुपीज़|రూపాయలు|రూపాయల|రూపీస్|ரூபாய்|ரூபாய்கள்|ರೂಪಾಯಿ|ರೂಪಾಯಿಗಳು|രൂപ)',number='\\d+(?:,\\d+)*(?:\\.\\d+)?';
// Earlier patterns claim their text first, so a date is never also read as a number.
const patterns=[
  ['date',/\d{1,4}([-/])\d{1,2}\1\d{1,4}/g],['date',/\d{1,2}(?:st|nd|rd|th)?\s+[\p{L}\p{M}]+,?\s+\d{4}|[\p{L}\p{M}]+\s+\d{1,2}(?:st|nd|rd|th)?,?\s+\d{4}/gu],
  ['time',/\d{1,2}:\d{2}(?:\s*[ap]\.?m\b\.?)?/gi],['currency',new RegExp('(?:₹|\\brs\\.?|\\binr)\\s*'+number+'|'+number+'\\s*'+money,'giu')],
  ['percent',new RegExp(number+'\\s*(?:%|percent\\b|प्रतिशत|శాతం)','giu')],['measure',new RegExp(number+'\\s*(?:kilograms?|kg|grams?|g|litres?|l|ml|millilitres?)\\b','gi')],
  ['decimal',/\d+(?:,\d+)+(?:\.\d+)?|\d+\.\d+/g],['digits',/\d{2,}(?:[ -]\d{2,})+|\d{3,}/g]
];
function read(type,raw,text,index){
  if(type==='time'){
    const m=raw.match(/^(\d{1,2}):(\d{2})\s*([ap])?/i);if(+m[1]>23||+m[2]>59)return null;
    if(m[3])return normalize(raw,'time').value;
    const hour=dayHour(+m[1],text.slice(Math.max(0,index-24),index+raw.length+16));
    return hour===null?null:String(hour).padStart(2,'0')+':'+m[2];
  }
  if(type==='date')return normalize(raw,'date',{dayFirst:true}).value;
  if(type==='digits')return raw.replace(/\D/g,'');
  return normalize(raw,type).value;
}
function scan(input){
  const text=plain(input),taken=[],found=[];
  for(const [type,pattern] of patterns)for(const m of text.matchAll(pattern)){
    const end=m.index+m[0].length;
    if(taken.some(([a,b])=>m.index<b&&end>a)||/\d/.test(text[m.index-1]||'')||/\d/.test(text[end]||''))continue;
    const value=read(type,m[0],text,m.index);
    if(value===null&&type==='date'&&!/^\d/.test(m[0].replace(/[^\d/-]/g,''))||value===null&&type==='date'&&!/[-/]/.test(m[0]))continue;
    taken.push([m.index,end]);found.push({type,raw:m[0],value,index:m.index});
  }
  return {text,found:found.sort((a,b)=>a.index-b.index)};
}
export function detect(text){return scan(text).found.filter(d=>d.value!==null).map(({type,raw,value})=>({type,raw,value})).slice(0,10);}
export function guessLanguage(text){
  for(const [script,code] of [['Telugu','te-IN'],['Devanagari','hi-IN'],['Tamil','ta-IN'],['Kannada','kn-IN'],['Malayalam','ml-IN']])if(new RegExp('\\p{Script='+script+'}','u').test(text))return code;
  return 'en-IN';
}
const kind=type=>['time','date'].includes(type)?type:'number';
const number_=v=>v===null?null:v.replace(/^0+(?=\d)/,'');
export function compare(details,transcript){
  if(!transcript?.trim())return details.map(d=>({...d,status:'unread',heard:null}));
  const {text,found}=scan(transcript),words=spokenValues(text);
  // An unfamiliar phrase may hide the right value, so nothing is called wrong when one is present.
  const unsure=words.unsure||found.some(f=>f.value===null)||beforeScale(text);
  const pool=[...found.filter(f=>f.value!==null),...words.values];
  if(!found.some(f=>f.type==='date')){const d=spokenDate(text);if(d)pool.push({type:'date',value:normalize(text,'date').value});}
  if(!found.some(f=>f.type==='time')){const t=spokenTime(text);if(t)pool.push({type:'time',value:t});}
  const same=(d,c)=>{
    if(kind(d.type)!==kind(c.type)||c.value===null)return false;
    if(d.type==='digits')return c.type!=='measure'&&(c.digits??c.value)===d.value;
    if(d.type==='measure')return c.value===d.value;
    return number_(c.value)===number_(d.value);
  };
  const results=details.map(d=>{const at=pool.findIndex(c=>same(d,c));if(at<0)return null;pool.splice(at,1);return {...d,status:'ok',heard:d.value};});
  return results.map((r,i)=>{
    if(r)return r;
    const d=details[i],at=unsure?-1:pool.findIndex(c=>kind(c.type)===kind(d.type)&&c.value!==null&&(c.type===d.type||kind(d.type)!=='number'||c.type==='digits'||d.type==='digits'));
    if(at<0)return {...d,status:'unread',heard:null};
    const [c]=pool.splice(at,1);return {...d,status:'changed',heard:c.digits??c.value};
  });
}
export const passed=details=>details.some(d=>d.status==='changed')?false:details.every(d=>d.status==='ok')?true:null;
export function evaluateMessage(item,transcript,listeners){
  const details=compare(item.details,transcript),matched=passed(details),human=listeners.map(v=>({v,details:compare(item.details,v)})),votes=human.map(h=>passed(h.details));
  const show=list=>list.map(d=>d.heard??'?').join(' · '),side=(list,ok)=>({state:ok===null?'unsupported':'ok',value:ok===null?null:show(list)});
  let status=!transcript?.trim()?'Transcription unavailable':matched===null?'Unsupported normalization':matched?'Awaiting listener':'Transcript discrepancy';
  if(votes.includes(false))status='Listener discrepancy';else if(votes.includes(null))status='Audio review required';else if(votes.length&&matched)status='All values agree';
  return {expected:{state:'ok',value:item.details.map(d=>d.value).join(' · ')},machine:side(details,matched),human:human.map((h,i)=>side(h.details,votes[i])),matched,votes,details,status,
    next:status==='All values agree'?'Repeat independently to assess reproducibility.':'Collect independent listening responses before attributing a cause.',flagged:!['Awaiting listener','All values agree'].includes(status)};
}
// Result for each detail across fresh takes. The word-for-word transcript decides when it exists.
export function summarize(item,takes){
  const reads=takes.map(t=>compare(item.details,t.second?.verbatim||t.transcript));
  return item.details.map((d,i)=>{
    const all=reads.map(r=>r[i]),count=s=>all.filter(r=>r.status===s).length;
    return {...d,takes:all.length,ok:count('ok'),changed:count('changed'),unread:count('unread'),heard:[...new Set(all.filter(r=>r.status==='changed').map(r=>r.heard))],
      level:count('changed')?'risky':!all.length||count('unread')?'listener':'clear'};
  });
}
