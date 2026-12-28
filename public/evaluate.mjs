import {spokenNumber,spokenDate,spokenDigit,spokenTime,dayHour} from './spoken.mjs';
import {evaluateMessage} from './message.mjs';
const zeroes=[0x966,0x9e6,0xa66,0xae6,0xb66,0xbe6,0xc66,0xce6,0xd66];
const english='zero one two three four five six seven eight nine'.split(' ');
const units={kilograms:['kg',3],kilogram:['kg',3],kg:['kg',3],grams:['kg',0],g:['kg',0],
  litres:['ml',3],litre:['ml',3],l:['ml',3],ml:['ml',0],millilitres:['ml',0],milliliters:['ml',0]};
function clean(input){
  return String(input??'').normalize('NFC').toLowerCase().replace(/\p{Nd}/gu,c=>{
    const n=c.codePointAt(0),base=zeroes.find(x=>n>=x && n<x+10);
    return base===undefined?c:String(n-base);
  }).trim();
}
export function decimal(input,shift=0){
  if(!/^(?:\d+|[1-9]\d{0,2}(?:,\d{3})+|[1-9]\d?(?:,\d{2})+,\d{3})(?:\.\d+)?$/.test(input))return null;
  const [whole,frac='']=input.replaceAll(',','').split('.');
  const digits=whole+frac+'0'.repeat(shift);
  const pos=whole.length+shift;
  const integer=digits.slice(0,pos).replace(/^0+(?=\d)/,'');
  const fraction=digits.slice(pos).replace(/0+$/,'');
  return integer+(fraction?'.'+fraction:'');
}
const ok=value=>({state:'ok',value});
const unknown={state:'unsupported',value:null}, ambiguous={state:'ambiguous',value:null};
export function normalize(input,type,{dayFirst=false}={}){
  const s=clean(input);
  if(!s)return {state:'missing',value:null};
  if(type==='name')return ok(s.replace(/[.!?।]+$/,'').trim().replace(/\s+/g,' '));
  if(type==='digits'){
    if(/[−+-]\s*\d|\d[.,]\d/.test(s))return unknown;
    const tokens=s.match(/\d+|[\p{L}\p{M}]+|[.,+%-]/gu)||[];
    let out='',repeat=1,ended=false,worded=false;
    for(const word of tokens){
      // A comma between digits written as words is a pause, not the end of the number.
      if(word===','&&worded&&repeat===1)continue;
      if(word==='double'||word==='triple'){if(repeat!==1||ended)return unknown;repeat=word==='double'?2:3;continue;}
      const digit=Math.max(english.indexOf(word),spokenDigit(word)),part=digit>=0?String(digit):/^\d+$/.test(word)?word:null;
      if(part!==null){if(ended||repeat>1&&part.length!==1)return ambiguous;out+=part.repeat(repeat);repeat=1;worded=digit>=0;}
      else {if(repeat!==1)return unknown;if(out)ended=true;worded=false;}
    }
    return out && repeat===1?ok(out):unknown;
  }
  const numbers=s.match(/\d+(?:[.,]\d+)*/g)||[];
  if(type==='date'){
    const m=s.match(/\b(\d{1,4})([-/])(\d{1,2})\2(\d{1,4})\b/);
    const named=m?null:spokenDate(s);
    if(!named&&(!m||numbers.length!==3))return unknown;
    const iso=named||m[1].length===4;
    const [y,mo,d]=named||(iso?[+m[1],+m[3],+m[4]]:[+m[4],+m[3],+m[1]]);
    const date=new Date(Date.UTC(y,mo-1,d));
    if(y<1000 || date.getUTCFullYear()!==y || date.getUTCMonth()+1!==mo || date.getUTCDate()!==d)return unknown;
    if(!iso && !dayFirst && d<=12 && d!==mo)return ambiguous;
    return ok(date.toISOString().slice(0,10));
  }
  if(type==='time'){
    if(!numbers.length){const spoken=spokenTime(s);return spoken?ok(spoken):unknown;}
    const m=s.match(/\b(\d{1,2}):(\d{2})\s*([ap]\.?m\.?)?/i);
    if(!m||numbers.length!==2||+m[2]>59||+m[1]>(m[3]?12:23)||m[3]&&+m[1]===0)return unknown;
    const h=m[3]?+m[1]%12+(m[3][0]==='p'?12:0):dayHour(+m[1],s);
    if(h===null)return ambiguous;
    return ok(String(h).padStart(2,'0')+':'+m[2]);
  }
  if(/[−+-]\s*(?:₹\s*)?\d|(?:^|[^\d])\.\d/.test(s))return unknown;
  if(!numbers.length && ['currency','percent','decimal'].includes(type)){
    if(/[$€£]/.test(s))return unknown;
    const spoken=spokenNumber(s,type);
    return !spoken?unknown:spoken.many?ambiguous:ok(spoken.value);
  }
  if(numbers.length!==1)return numbers.length?ambiguous:unknown;
  if(/\d[\d,.]*\s*(hundred|thousand|lakh|crore|million|हजार|लाख|వేల)/u.test(s))return unknown;
  const n=numbers[0];
  if(type==='measure'){
    const unit=s.slice(s.indexOf(n)+n.length).trim().match(/^[a-z]+/)?.[0];
    if(!Object.hasOwn(units,unit))return unknown;
    const [family,shift]=units[unit], value=decimal(n,shift);
    return value===null?unknown:ok(value+' '+(family==='kg'?'g':'ml'));
  }
  if(!['currency','percent','decimal'].includes(type)||type!=='percent'&&s.includes('%')||type==='currency'&&/[$€£]|\b(dollars?|euros?)\b/.test(s))return unknown;
  const value=decimal(n);
  return value===null?unknown:ok(value);
}
const words=s=>clean(s).match(/[\p{L}\p{M}\p{N}]+/gu)||[];
// Locate the spoken name using the words around it in the prompt. Never search for the
// expected name itself: that would score only the matches and hide misheard names.
function spokenName(item,transcript,accepted){
  const whole=normalize(transcript,'name');
  if(whole.state!=='ok'||accepted.includes(whole.value))return whole;
  const prompt=clean(item.text),target=clean(item.expected),at=prompt.lastIndexOf(target);
  const heard=words(transcript),size=words(target).length;
  let spoken=heard;
  if(heard.length>size){
    if(at<0)return unknown;
    const before=words(prompt.slice(0,at)).at(-1),after=words(prompt.slice(at+target.length))[0];
    const from=before===undefined?0:heard.lastIndexOf(before)+1;
    if(before!==undefined&&!from)return unknown;
    const to=after===undefined?heard.length:heard.indexOf(after,from);
    if(to<0)return unknown;
    spoken=heard.slice(from,to);
  }
  const value=spoken.join(' ');
  // A transliterated name needs a reader of that script, not a string comparison.
  if(!value||/^[\p{Script=Latin}\p{M}\p{N}\s\p{P}]+$/u.test(target)&&/[^\p{Script=Latin}\p{M}\p{N}\s]/u.test(value))return unknown;
  return ok(accepted.find(v=>words(v).join(' ')===value)??value);
}
export function evaluate(item,transcript,listeners=[]){
  if(item.details)return evaluateMessage(item,transcript,listeners);
  const expected=normalize(item.expected,item.valueType);
  const accepted=[item.expected,...item.acceptedVariants].map(v=>normalize(v,item.valueType)).filter(x=>x.state==='ok').map(x=>x.value);
  // The prompt can declare its date order, which resolves otherwise ambiguous slash dates.
  const options={dayFirst:/\bDD\/MM\/YYYY\b/i.test(item.text)};
  const machine=item.valueType==='name'?spokenName(item,transcript,accepted):normalize(transcript,item.valueType,options);
  const human=listeners.map(v=>normalize(v,item.valueType,options));
  const match=x=>x.state==='ok' && expected.state==='ok'?accepted.includes(x.value):null;
  const matched=match(machine), votes=human.map(match);
  let status='Awaiting listener',next='Collect an independent listening response.';
  if(machine.state==='missing')status='Transcription unavailable';
  else if(machine.state==='ambiguous')status='Ambiguous value';
  else if(matched===null)status='Unsupported normalization';
  else if(matched===false){status='Transcript discrepancy';next='Replay the audio and collect independent responses before attributing a cause.';}
  if(human.length && new Set(human.map(x=>JSON.stringify(x))).size>1){status='Multiple listeners disagree';next='Repeat the blind review with a new listener.';}
  else if(votes.includes(null)){status='Audio review required';next='Review the unclear response and replay the clip.';}
  else if(votes.includes(false)){status='Listener discrepancy';next=matched===false && human.every(x=>x.value===machine.value)?'Listeners and transcript agree on another value. Generate a fresh clip to investigate a possible speech discrepancy.':'Repeat with another listener and compare the raw responses.';}
  else if(votes.length && matched){status=item.valueType==='currency'?'All amounts agree':'All values agree';next='Repeat independently to assess reproducibility.';}
  return {expected,machine,human,matched,votes,status,next,flagged:!['Awaiting listener','All values agree','All amounts agree'].includes(status)};
}

