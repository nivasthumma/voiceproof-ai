// Finds the details that must survive speech in a free-form message, then looks for each one in a transcript.
import {normalize,decimal} from './evaluate.mjs';
import {spokenValues,spokenDate,spokenTime,spokenClock,monthOf,monthWords,dayHour,beforeScale} from './spoken.mjs';
const zeroes=[0x966,0xbe6,0xc66,0xce6,0xd66];
const plain=s=>String(s??'').normalize('NFC').replace(/\p{Nd}/gu,c=>{const n=c.codePointAt(0),base=zeroes.find(z=>n>=z&&n<z+10);return base===undefined?c:String(n-base);});
const words=s=>s.normalize('NFC').split(' ').sort((a,b)=>b.length-a.length).join('|');
const money='(?:'+words('rupees rupee rs inr रुपये रुपए रूपये रुपीज़ రూపాయలు రూపాయల రూపీస్ ரூபாய்கள் ரூபாய் ರೂಪಾಯಿಗಳು ರೂಪಾಯಿ രൂപ')+')';
const paise='(?:'+words('paise paisa पैसे पैसा పైసలు పైసల పైసా')+')',number='\\d+(?:,\\d+)*(?:\\.\\d+)?';
const powers=new Map(Object.entries({hundred:2,'सौ':2,'వందలు':2,'వందల':2,thousand:3,'हजार':3,'हज़ार':3,'వేలు':3,'వేల':3,'వెయ్యి':3,lakh:5,lakhs:5,lac:5,'लाख':5,'లక్ష':5,'లక్షలు':5,'లక్షల':5,million:6,crore:7,crores:7,'करोड़':7,'కోటి':7,'కోట్లు':7,'కోట్ల':7,billion:9}).map(([w,p])=>[w.normalize('NFC'),p]));
const scale='(?:'+words([...powers.keys()].join(' '))+')(?![\\p{L}\\p{M}])',scaled=number+'\\s*'+scale+'(?:\\s*'+number+'\\s*'+scale+')*';
const ordinal='(?:st|nd|rd|th)?',letters='(?<![\\p{L}\\p{M}])(?:'+words(monthWords.join(' '))+')(?![\\p{L}\\p{M}])';
// Earlier patterns claim their text first, so a date is never also read as a number.
const patterns=[
  ['date',/\d{1,4}([-/])\d{1,2}\1\d{1,4}/g],
  ['date',new RegExp('\\d{1,2}'+ordinal+'\\s+(?:of\\s+)?'+letters+',?\\s+\\d{4}|'+letters+'\\s+\\d{1,2}'+ordinal+',?\\s+\\d{4}','giu')],
  ['time',/\d{1,2}(?:[:.]\d{2})?\s*[ap]\.?m\b\.?/gi],['time',/\d{1,2}:\d{2}/g],
  ['time',/\d{1,2}\s*बजकर\s*\d{1,2}\s*मिनट|\d{1,2}\s*(?:बजे|గంటలకు|గంటలు)/g],
  ['date',new RegExp('\\d{1,2}'+ordinal+'\\s+(?:of\\s+)?'+letters+'|'+letters+'\\s+\\d{1,2}'+ordinal+'(?![\\p{L}\\p{M}])','giu')],
  ['paise',new RegExp('(?:₹\\s*'+number+'(?:\\s*'+money+')?|'+number+'\\s*'+money+')\\s*(?:,|and|और)?\\s*\\d{1,2}\\s*'+paise,'giu')],
  ['scaled',new RegExp('(?:(?:₹|\\brs\\.?|\\binr)\\s*)?'+scaled+'(?:\\s*'+number+'(?=\\s*'+money+'))?(?:\\s*'+money+')?','giu')],
  ['currency',new RegExp('(?:₹|\\brs\\.?|\\binr)\\s*'+number+'(?!\\d*[a-z]|[.,]?\\d)|'+number+'\\s*'+money,'giu')],
  ['percent',new RegExp(number+'\\s*(?:%|percent\\b|per cent\\b|प्रतिशत|శాతం)','giu')],
  ['measure',new RegExp(number+'\\s*(?:kilograms?|kg|grams?|g|litres?|l|ml|millilitres?)\\b','gi')],
  ['code',/(?<![a-z\d])(?=[a-z\d-]*\d)(?=[a-z\d-]*[a-z])[a-z\d]+(?:-[a-z\d]+)*(?![a-z\d])/gi],
  ['decimal',/\d+(?:,\d+)+(?:\.\d+)?|\d+\.\d+/g],['digits',/\d{2,}(?:[ -]\d{2,})+|\d{3,}/g]
];
const pad=n=>String(n).padStart(2,'0');
function read(type,raw,text,index){
  if(type==='time'){
    const m=raw.match(/^(\d{1,2})(?:\s*बजकर\s*(\d{1,2})|[:.](\d{2}))?/),minute=+(m[2]??m[3]??0),half=raw.match(/([ap])\.?m\b\.?$/i)?.[1].toLowerCase();let hour=+m[1];
    if(minute>59||hour>23)return null;
    if(half){if(hour<1||hour>12)return null;hour=hour%12+(half==='p'?12:0);}
    else hour=dayHour(hour,text.slice(Math.max(0,index-24),index+raw.length+16));
    return hour===null?null:pad(hour)+':'+pad(minute);
  }
  if(type==='date'){
    if(/[-/]/.test(raw)||/\d{4}/.test(raw))return normalize(raw.replace(/\bof\b/i,''),'date',{dayFirst:true}).value;
    // Day and month without a year.
    const day=+raw.match(/\d+/)[0],month=raw.replace(/\d+(?:st|nd|rd|th)?/i,'').split(/\s+/).map(monthOf).find(Boolean);
    return month&&day>0&&day<=new Date(Date.UTC(2024,month,0)).getUTCDate()?pad(month)+'-'+pad(day):null;
  }
  if(type==='paise'){const [n,p]=raw.match(new RegExp(number,'g'));return decimal(decimal(n)?.replace(/\..*/,'')+'.'+pad(+p));}
  if(type==='scaled'){
    let total=0,last=Infinity;
    for(const m of raw.matchAll(new RegExp('('+number+')(?:\\s*('+scale+'))?','giu'))){
      const n=decimal(m[1]),size=m[2]?10**powers.get(m[2].toLowerCase()):1;
      if(n===null||size>=last||+n*size>=last)return null;
      total+=+n*size;last=size;
    }
    return Number.isSafeInteger(Math.round(total*100))?String(Math.round(total*100)/100):null;
  }
  if(type==='code'){const value=raw.replaceAll('-','').toUpperCase();return value.length>4&&!/^\d+(?:ST|ND|RD|TH)$/.test(value)?value:null;}
  if(type==='digits')return raw.replace(/\D/g,'');
  if(type==='percent')return normalize(raw.replace(/per cent/i,'percent'),type).value;
  return normalize(raw,type).value;
}
function scan(input){
  const text=plain(input),taken=[],found=[];
  for(const [type,pattern] of patterns)for(const m of text.matchAll(pattern)){
    const end=m.index+m[0].length;
    if(taken.some(([a,b])=>m.index<b&&end>a)||/\d/.test(text[m.index-1]||'')||/\d/.test(text[end]||''))continue;
    const value=read(type,m[0],text,m.index);
    // Word patterns are broad, so text that is not really a date is left for the later patterns.
    if(value===null&&(type==='date'&&!/[-/]/.test(m[0])))continue;
    taken.push([m.index,end]);
    found.push({type:type==='paise'?'currency':type==='scaled'?(new RegExp('₹|'+money+'|\\brs|\\binr','iu').test(m[0])?'currency':'decimal'):type,raw:m[0],value,index:m.index});
  }
  return {text,rest:text.split('').map((c,i)=>taken.some(([a,b])=>i>=a&&i<b)?' ':c).join(''),found:found.sort((a,b)=>a.index-b.index)};
}
const usable=found=>found.filter(d=>d.value!==null);
export function detect(text){return usable(scan(text).found).map(({type,raw,value})=>({type,raw,value})).slice(0,10);}
// Numbers in the message that are not checked, so the page can say so.
export function skipped(text){
  const {rest,found}=scan(text);
  return [...found.filter(d=>d.value===null).map(d=>d.raw),...usable(found).slice(10).map(d=>d.raw),...[...rest.matchAll(/[\p{L}\p{M}\d]*\d[\p{L}\p{M}\d]*/gu)].map(m=>m[0])];
}
export function guessLanguage(text){
  for(const [script,code] of [['Telugu','te-IN'],['Devanagari','hi-IN'],['Tamil','ta-IN'],['Kannada','kn-IN'],['Malayalam','ml-IN']])if(new RegExp('\\p{Script='+script+'}','u').test(text))return code;
  return 'en-IN';
}
const kind=type=>['time','date','code'].includes(type)?type:'number';
const number_=v=>v===null?null:v.replace(/^0+(?=\d)/,'');
export function compare(details,transcript){
  if(!transcript?.trim())return details.map(d=>({...d,status:'unread',heard:null}));
  const {text,rest,found}=scan(transcript),words=spokenValues(rest);
  // An unfamiliar phrase may hide the right value, so nothing is called wrong when one is present.
  const unsure=words.unsure||found.some(f=>f.value===null)||beforeScale(rest);
  const pool=[...found.filter(f=>f.value!==null),...words.values];
  if(!found.some(f=>f.type==='date')){const d=spokenDate(text);if(d)pool.push({type:'date',value:normalize(text,'date').value});}
  if(!found.some(f=>f.type==='time')){const t=spokenTime(text)??spokenClock(text);if(t)pool.push({type:'time',value:t});}
  const same=(d,c)=>{
    if(kind(d.type)!==kind(c.type)||c.value===null)return false;
    // A date without a year matches the same day in any year.
    if(d.type==='date')return c.value===d.value||d.value.length===5&&c.value.endsWith('-'+d.value);
    if(d.type==='digits')return c.type!=='measure'&&(c.digits??c.value)===d.value;
    if(d.type==='measure')return c.value===d.value;
    return number_(c.value)===number_(d.value);
  };
  const compact=text.replace(/[^\p{L}\p{N}]/gu,'').toUpperCase(),stem=v=>v.replace(/\d/g,'');
  const results=details.map(d=>{if(d.type==='code'&&compact.includes(d.value))return {...d,status:'ok',heard:d.value};const at=pool.findIndex(c=>same(d,c));if(at<0)return null;pool.splice(at,1);return {...d,status:'ok',heard:d.value};});
  return results.map((r,i)=>{
    if(r)return r;
    const d=details[i],at=unsure?-1:pool.findIndex(c=>kind(c.type)===kind(d.type)&&c.value!==null&&(d.type!=='code'||stem(c.value)===stem(d.value))&&(c.type===d.type||kind(d.type)!=='number'||c.type==='digits'||d.type==='digits'));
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
// Combine both transcripts of one take. When one says right and the other wrong, only a person can decide.
function settle(first,second){
  if(!second||second.status==='unread')return first;
  if(first.status==='unread'||first.status===second.status)return second;
  return {...second,status:'disputed',heard:null};
}
// Result for each detail across fresh takes.
export function summarize(item,takes){
  const reads=takes.map(t=>{const first=compare(item.details,t.transcript),second=t.second?.verbatim?compare(item.details,t.second.verbatim):[];return first.map((d,i)=>settle(d,second[i]));});
  return item.details.map((d,i)=>{
    const all=reads.map(r=>r[i]),count=s=>all.filter(r=>r.status===s).length;
    return {...d,takes:all.length,ok:count('ok'),changed:count('changed'),unread:count('unread'),disputed:count('disputed'),heard:[...new Set(all.filter(r=>r.status==='changed').map(r=>r.heard))],
      level:count('changed')?'risky':!all.length||count('unread')||count('disputed')?'listener':'clear'};
  });
}
