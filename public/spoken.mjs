// Numbers and months written as words, for English, Hindi and Telugu. Other wording stays unscored.
const key=w=>w.normalize('NFC').replace(/[\u093c\u200b-\u200d]/g,'').replace(/ँ/g,'ं');
const lexicon=new Map(), months=new Map();
const put=(words,entry)=>{for(const w of words.split(/[ |]/))lexicon.set(key(w),entry);};
'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ').forEach((w,n)=>put(w,{n}));
'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ').forEach((w,i)=>put(w,{n:20+10*i,tens:true}));
('शून्य एक दो तीन चार पाँच छह|छः|छे|छ सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह|पन्द्रह सोलह सत्रह अठारह|अट्ठारह उन्नीस '+
 'बीस इक्कीस बाईस|बाइस तेईस|तेइस चौबीस पच्चीस छब्बीस सत्ताईस|सत्ताइस अट्ठाईस|अठ्ठाईस|अट्ठाइस उनतीस|उन्तीस '+
 'तीस इकतीस|इकत्तीस बत्तीस तैंतीस|तेंतीस चौंतीस पैंतीस छत्तीस सैंतीस अड़तीस उनतालीस|उन्तालीस '+
 'चालीस इकतालीस बयालीस तैंतालीस चौवालीस|चवालीस पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास '+
 'पचास इक्यावन बावन तिरपन|तिरेपन चौवन पचपन छप्पन सत्तावन अट्ठावन|अठावन उनसठ '+
 'साठ इकसठ बासठ तिरसठ चौंसठ पैंसठ छियासठ सड़सठ अड़सठ उनहत्तर '+
 'सत्तर इकहत्तर बहत्तर तिहत्तर चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर उन्यासी|उनासी '+
 'अस्सी इक्यासी बयासी तिरासी चौरासी पचासी छियासी सत्तासी|सतासी अट्ठासी|अठासी नवासी '+
 'नब्बे इक्यानवे|इक्यानबे बानवे|बानबे तिरानवे|तिरानबे चौरानवे|चौरानबे पचानवे|पंचानवे|पचानबे छियानवे|छियानबे सत्तानवे|सत्तानबे अट्ठानवे|अठानवे निन्यानवे|निन्यानबे')
  .split(' ').forEach((w,n)=>put(w,{n}));
'సున్నా|సున్న ఒకటి|ఒక|ఒక్క రెండు మూడు నాలుగు ఐదు|అయిదు ఆరు ఏడు ఎనిమిది తొమ్మిది పది పదకొండు పన్నెండు పదమూడు పద్నాలుగు|పధ్నాలుగు పదిహేను పదహారు పదిహేడు పద్దెనిమిది పంతొమ్మిది'.split(' ').forEach((w,n)=>put(w,{n}));
'ఇరవై ముప్పై నలభై యాభై అరవై డెబ్బై|డెబ్భై ఎనభై తొంభై'.split(' ').forEach((w,i)=>put(w,{n:20+10*i,tens:true}));
// "alone" marks words that already mean one hundred, one thousand and so on.
put('hundred सौ వందలు వందల',{hundred:true});put('వంద నూట నూరు',{hundred:true,alone:true});
put('thousand हज़ार వేలు వేల',{scale:1000});put('వెయ్యి',{scale:1000,alone:true});
put('lakh lakhs लाख లక్షలు లక్షల',{scale:100000});put('లక్ష',{scale:100000,alone:true});
put('crore crores करोड़ కోట్లు కోట్ల',{scale:10000000});put('కోటి',{scale:10000000,alone:true});
put('point दशमलव पॉइंट पॉइन्ट పాయింట్',{point:true});
const set=words=>new Set(words.split(' ').map(key));
const units={currency:set('rupee rupees rs inr रुपये रुपए रुपया रूपये रूपए रुपीज़ రూపాయలు రూపాయల రూపాయి రూపీస్'),percent:set('percent percentage प्रतिशत परसेंट पर्सेंट శాతం పర్సెంట్'),decimal:new Set()};
const paise=set('paise paisa पैसे पैसा పైసలు పైసా పైసల'), joins=set('and और');
// These change the value of the number beside them, so guessing would be wrong.
const unsafe=set('minus negative million billion half quarter dollar dollars euro euros pound pounds डेढ़ ढाई साढ़े सवा पौने आधा');
export const monthWords=[];
['jan|january|जनवरी|జనవరి','feb|february|फ़रवरी|ఫిబ్రవరి','mar|march|मार्च|మార్చి|మార్చ్','apr|april|अप्रैल|ఏప్రిల్','may|मई|మే','jun|june|जून|జూన్','jul|july|जुलाई|జులై|జూలై','aug|august|अगस्त|ఆగస్టు|ఆగస్ట్',
 'sep|sept|september|सितंबर|सितम्बर|సెప్టెంబర్|సెప్టెంబరు','oct|october|अक्टूबर|अक्तूबर|అక్టోబర్|అక్టోబరు','nov|november|नवंबर|नवम्बर|నవంబర్|నవంబరు','dec|december|दिसंबर|दिसम्बर|డిసెంబర్|డిసెంబరు'].forEach((row,i)=>row.split('|').forEach(w=>{months.set(key(w),i+1);monthWords.push(w.normalize('NFC'),key(w));}));

function whole(tokens){
  let total=0,hundreds=0,small=null,open=false,used=false,last=Infinity;
  for(const t of tokens){
    if(t.n!==undefined){
      if(small===null){small=t.n;open=Boolean(t.tens);}
      else if(open&&t.n>=1&&t.n<=9){small+=t.n;open=false;}
      else return null;
    }else if(t.hundred){
      if(used||small===0||small===null&&!t.alone)return null;
      hundreds=(small??1)*100;small=null;open=false;used=true;
    }else{
      const part=hundreds+(small??0);
      if(t.scale>=last||part>=last/t.scale||part===0&&(small===0||!t.alone))return null;
      total+=(part||1)*t.scale;last=t.scale;hundreds=0;small=null;open=false;used=false;
    }
  }
  const rest=hundreds+(small??0);
  if(rest>=last||small===0&&tokens.length>1)return null;
  return total+rest;
}
function amount(tokens){
  const at=tokens.findIndex(t=>t.point);
  if(at<0){const n=whole(tokens);return n===null?null:String(n);}
  const n=whole(tokens.slice(0,at)),digits=tokens.slice(at+1);
  if(!at||n===null||!digits.length||digits.some(t=>!(t.n<=9)))return null;
  const fraction=digits.map(t=>t.n).join('').replace(/0+$/,'');
  return n+(fraction?'.'+fraction:'');
}
// Telugu often joins a number to its scale, as in "aiduvelu". Split those, and refuse a number whose joined part is unknown.
const scales=[...lexicon].filter(([w,t])=>(t.scale||t.hundred)&&/\p{Script=Telugu}/u.test(w)).map(([w])=>w).sort((a,b)=>b.length-a.length);
function split(word){
  if(lexicon.has(word))return [word];
  const scale=scales.find(s=>word.endsWith(s));
  if(!scale)return [word];
  const head=word.slice(0,-scale.length);
  return lexicon.has(head)?[head,scale]:null;
}
// Returns {value} for exactly one number phrase, {many:true} for several, or null.
export function spokenNumber(text,type){
  const parts=(text.match(/[\p{L}\p{M}\u200c\u200d]+/gu)||[]).map(w=>split(key(w)));
  if(parts.includes(null))return null;
  const words=parts.flat();
  if(words.some(w=>unsafe.has(w)))return null;
  const runs=[];
  for(let i=0;i<words.length;i++){
    const token=lexicon.get(words[i]);if(!token)continue;
    let run=runs.at(-1);
    const joined=run&&(run.end===i||run.end===i-1&&joins.has(words[i-1]));
    if(!joined){run={start:i,tokens:[]};runs.push(run);}
    run.tokens.push(token);run.end=i+1;
  }
  if(!runs.length)return null;
  const [a,b]=runs, unit=units[type];
  if(runs.length===2&&type==='currency'&&paise.has(words[b.end])&&words.slice(a.end,b.start).some(w=>unit.has(w))&&words.slice(a.end,b.start).every(w=>unit.has(w)||joins.has(w))){
    const n=whole(a.tokens),p=whole(b.tokens);
    if(n===null||p===null||p>99||[...a.tokens,...b.tokens].some(t=>t.point))return null;
    return {value:p?n+'.'+String(p).padStart(2,'0').replace(/0$/,''):String(n)};
  }
  if(runs.length>1)return {many:true};
  if(paise.has(words[a.end]))return null;
  // Short number words double as ordinary words, for example "do" in Hindi. Require supporting context.
  if(a.tokens.length<2&&words.length>1&&!unit.has(words[a.end])&&!unit.has(words[a.start-1]))return null;
  const value=amount(a.tokens);
  return value===null?null:{value};
}
// Every number phrase in a longer message. "unsure" means some wording could not be interpreted safely.
const doubled=set('double triple डबल ट्रिपल డబుల్ ట్రిపుల్');
export function spokenValues(text){
  const parts=(text.match(/[\p{L}\p{M}\u200c\u200d]+|\d+/gu)||[]).map(w=>split(key(w)));
  let unsure=parts.includes(null);
  const words=parts.map(p=>p??['?']).flat(),runs=[],values=[];
  if(words.some(w=>unsafe.has(w)||doubled.has(w)))unsure=true;
  words.forEach((w,i)=>{
    const token=lexicon.get(w);if(!token)return;
    const run=runs.at(-1),scaled=t=>t.scale||t.hundred;
    if(run&&(run.end===i||run.end===i-1&&joins.has(words[i-1])&&scaled(run.tokens.at(-1)))){run.tokens.push(token);run.end=i+1;}
    else runs.push({start:i,end:i+1,tokens:[token]});
  });
  const between=(a,b)=>words.slice(a,b).every(w=>units.currency.has(w)||joins.has(w))&&words.slice(a,b).some(w=>units.currency.has(w));
  for(let i=0;i<runs.length;i++){
    const r=runs[i],coins=runs[i+1];
    if(coins&&paise.has(words[coins.end])&&between(r.end,coins.start)){
      const n=whole(r.tokens),p=whole(coins.tokens);i++;
      if(n===null||p===null||p>99)unsure=true;else values.push({type:'currency',value:p?n+'.'+String(p).padStart(2,'0').replace(/0$/,''):String(n)});
      continue;
    }
    const money=units.currency.has(words[r.end])||units.currency.has(words[r.start-1]),percent=units.percent.has(words[r.end]);
    if(r.tokens.length===1&&!money&&!percent)continue;
    if(r.tokens.length>2&&r.tokens.every(t=>t.n<=9)){values.push({type:'digits',value:r.tokens.map(t=>t.n).join(''),digits:r.tokens.map(t=>t.n).join('')});continue;}
    const value=amount(r.tokens);
    if(value===null||paise.has(words[r.end]))unsure=true;else values.push({type:percent?'percent':money?'currency':'decimal',value});
  }
  return {values,unsure};
}
// "5 lakh" mixes a digit with a scale word, which the number patterns cannot read.
export const beforeScale=text=>[...text.matchAll(/\d\s*([\p{L}\p{M}]+)/gu)].some(m=>{const t=lexicon.get(key(m[1]));return t?.scale||t?.hundred;});
export const spokenDigit=word=>{const n=lexicon.get(key(word))?.n;return n<=9?n:-1;};
// Apply a Hindi or Telugu part of the day to a 12-hour clock. Returns null when the combination is unclear.
const night=set('रात రాత్రి'),morning=set('सुबह सवेरे ఉదయం'),noon=set('दोपहर మధ్యాహ్నం'),evening=set('शाम సాయంత్రం');
export function dayHour(hour,text){
  const words=(text.match(/[\p{L}\p{M}\u200c\u200d]+/gu)||[]).map(key),found=[night,morning,noon,evening].filter(s=>words.some(w=>s.has(w)));
  if(!found.length)return hour;
  if(found.length>1||hour<1||hour>12)return null;
  const [part]=found;
  if(part===night)return hour===12?0:hour<4?hour:hour>7?hour+12:null;
  if(part===morning)return hour>3&&hour<12?hour:null;
  if(part===noon)return hour===12?12:hour<5?hour+12:null;
  return hour>3&&hour<9?hour+12:null;
}
// Hindi clock wording.
export function spokenTime(text){
  const words=(text.match(/[\p{L}\p{M}\u200c\u200d]+/gu)||[]).map(key),at=words.findIndex(w=>w==='बजकर'||w==='बजे');
  if(at<1||words.filter(w=>w==='बजकर'||w==='बजे').length!==1||words.some(w=>/^(आधी|साढे|सवा|पौने|डेढ|ढाई|एएम|पीएम|am|pm)$/.test(w)))return null;
  const said=lexicon.get(words[at-1])?.n;let minute=0;
  if(said===undefined)return null;
  const hour=dayHour(said,text);
  if(words[at]==='बजकर'){minute=lexicon.get(words[at+1])?.n;if(words[at+2]!=='मिनट')return null;}
  return hour!==null&&hour>=0&&hour<=23&&minute>=0&&minute<=59?String(hour).padStart(2,'0')+':'+String(minute).padStart(2,'0'):null;
}
export const monthOf=word=>months.get(key(word.toLowerCase()))??null;
// English clock wording that ends in AM or PM, for example "eleven forty five PM".
const halves=[set('am एएम ఏఎం'),set('pm पीएम పీఎం')];
export function spokenClock(text){
  const words=(text.replace(/\b([ap])\.?\s?m\b\.?/gi,'$1m').match(/[\p{L}\p{M}\u200c\u200d]+/gu)||[]).map(w=>key(w.toLowerCase())),at=words.findIndex(w=>halves.some(h=>h.has(w)));
  if(at<1||words.filter(w=>halves.some(h=>h.has(w))).length!==1)return null;
  let from=at;while(from>0&&lexicon.get(words[from-1])?.n!==undefined)from--;
  const tokens=words.slice(from,at).map(w=>lexicon.get(w)),hour=tokens[0]?.n,minute=tokens.length>1?whole(tokens.slice(1)):0;
  if(!(hour>=1&&hour<=12)||minute===null||minute>59||tokens.length>1&&minute<10)return null;
  return String(hour%12+(halves[1].has(words[at])?12:0)).padStart(2,'0')+':'+String(minute).padStart(2,'0');
}
// Day, month name and four-digit year in either usual order.
export function spokenDate(text){
  const words=(text.match(/\d+|[\p{L}\p{M}\u200c\u200d]+/gu)||[]).map(key).filter((w,i,all)=>!(/^(st|nd|rd|th)$/.test(w)&&/^\d+$/.test(all[i-1]||''))&&w!=='of');
  if(words.filter(w=>/^\d+$/.test(w)).length!==2)return null;
  const found=[];
  words.forEach((w,i)=>{
    if(!months.has(w))return;
    const day=/^\d{1,2}$/,year=/^\d{4}$/;
    if(day.test(words[i-1]||'')&&year.test(words[i+1]||''))found.push([+words[i+1],months.get(w),+words[i-1]]);
    else if(day.test(words[i+1]||'')&&year.test(words[i+2]||''))found.push([+words[i+2],months.get(w),+words[i+1]]);
  });
  return found.length===1?found[0]:null;
}
