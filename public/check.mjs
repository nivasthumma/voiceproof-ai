import {detect,skipped,guessLanguage,summarize} from './message.mjs';
import {suggestFix} from './fixes.mjs';
const $=id=>document.getElementById(id),element=(tag,text='',cls='')=>Object.assign(document.createElement(tag),{textContent:text,className:cls});
const names={date:'date',time:'time',currency:'amount',percent:'percentage',measure:'measurement',decimal:'number',digits:'number or code',code:'code'};
const languages={'te-IN':'Telugu','hi-IN':'Hindi','ta-IN':'Tamil','kn-IN':'Kannada','ml-IN':'Malayalam','en-IN':'English'};
const levels={risky:'Risky',listener:'Needs a listener',clear:'No problem found'};
let live=false,busy=false,picked=false;
async function api(action='',body){
  const r=await fetch('/api/bench'+(action?'/'+action:''),body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});
  const out=await r.json();if(!r.ok)throw Error(out.error);return out;
}
function preview(){
  const text=$('text').value,details=detect(text),missed=skipped(text);if(!picked)$('language').value=guessLanguage(text);
  $('found').replaceChildren(...(details.length?[element('p','We will check:'),...details.map(d=>element('span',d.raw+' · '+names[d.type],'chip'))]:text.trim()?[element('p','No amount, number, date or time found yet. Names and one or two digit numbers are not checked.')]:[]),
    ...(missed.length?[element('p','Not checked: '+missed.join(', ')+'. Listen for these yourself.','fine')]:[]));
  $('run').disabled=busy||!live||!details.length;$('write').disabled=busy||!live;
}
async function finished(id){
  for(;;){const b=(await api()).batches.find(b=>b.id===id);if(!b||!['running','paused'].includes(b.state))return b;$('progress').textContent='Generating take '+Math.min(3,b.tasks.filter(t=>t.state!=='queued').length)+' of 3…';await new Promise(r=>setTimeout(r,700));}
}
// Generate the takes, then listen again word for word. A failed second check still leaves usable results.
async function takes(batch){
  const done=await finished(batch.id),id=done.tasks[0].item.id;
  $('progress').textContent='Checking each take word for word…';
  let note='';try{const r=await api('recheck',{caseId:id,confirm:true});if(r.stopped)note=r.stopped;}catch(e){note=e.message;}
  const now=(await api()).batches.find(b=>b.id===batch.id),good=now.tasks.filter(t=>t.state==='completed'&&t.hasAudio);
  if(!good.length)throw Error(now.tasks[0].error||'No recording was generated.');
  if(good.length<now.tasks.length)note=(note+' '+(now.tasks.length-good.length)+' takes failed.').trim();
  return {item:good[0].item,good,note};
}
function show(title,{item,good,note}){
  const box=element('section'),rows=summarize(item,good),worst=['risky','listener','clear'].find(l=>rows.some(r=>r.level===l));
  box.append(element('p',title,'eyebrow'),element('h2',{risky:'Risky: a detail came back different',listener:'A person should listen to this',clear:'No problem found in '+good.length+(good.length===1?' take':' takes')}[worst]),element('p',item.text));
  for(const r of rows){
    const line=element('div','','detail '+r.level);line.append(element('strong',r.raw),element('span',levels[r.level]),
      element('p',r.level==='risky'?'Came back as '+r.heard.join(' or ')+' in '+r.changed+' of '+r.takes+' takes.':r.level==='listener'?[r.disputed&&'The two transcripts disagree in '+r.disputed+' of '+r.takes+' takes.',r.unread&&'Could not be read reliably in '+r.unread+' of '+r.takes+' takes.'].filter(Boolean).join(' '):'Correct in '+r.ok+' of '+r.takes+' takes.'));box.append(line);
  }
  if(note)box.append(element('p','Note: '+note));
  const clips=element('details');clips.append(element('summary','Listen to the takes'));
  good.forEach((t,i)=>{const a=element('audio');a.controls=true;a.preload='none';a.src='/api/clip/'+t.id;a.setAttribute('aria-label',title+' take '+(i+1));clips.append(element('p','Take '+(i+1)+' · '+(t.second?.verbatim||t.transcript||'No transcript')),a);});
  box.append(clips,element('p','Speech recognition can also be wrong. Confirm a risky detail with two listeners on the Findings page.','fine'));$('result').append(box);return worst;
}
function offer(item,worst){
  const fix=suggestFix(item);if(!fix)return;
  const box=element('section');box.append(element('p','Safer wording','eyebrow'),element('h2',fix.why),element('p',fix.text));
  const copy=element('button','Copy wording');copy.type='button';copy.onclick=()=>guard(async()=>{await navigator.clipboard.writeText(fix.text);$('progress').textContent='Wording copied.';});box.append(copy);
  const test=element('button','Test this wording with 3 takes');test.onclick=()=>guard(async()=>{
    if(!confirm('Generate 3 more clips? This uses 3 speech, 6 transcription and 3 Prism requests.'))return;
    test.disabled=true;try{show('Safer wording result',await takes(await api('testFix',{caseId:item.id,profile:$('profile').value,confirm:true})));test.remove();}finally{test.disabled=false;}
  });
  if(worst!=='clear')test.className='primary';box.append(test);$('result').append(box);
}
async function guard(fn){
  if(busy)return;busy=true;$('message').textContent='';$('profile').disabled=true;preview();
  try{await fn();if($('progress').textContent!=='Wording copied.')$('progress').textContent='';}catch(e){$('progress').textContent='';$('message').textContent=e.message;}finally{busy=false;$('profile').disabled=false;preview();}
}
$('text').oninput=preview;$('language').onchange=()=>{picked=true;};
for(const b of document.querySelectorAll('.sample'))b.onclick=()=>{$('text').value=b.textContent;picked=false;preview();$('text').focus();};
$('write').onclick=()=>guard(async()=>{
  const language=$('language').value;
  if(!confirm('Ask Sarvam 105B for up to 5 '+languages[language]+' messages? This uses 1 chat request.'))return;
  $('progress').textContent='Writing messages…';
  const {messages}=await api('draft',{industry:$('industry').value,language,confirm:true});
  $('drafts').replaceChildren(...messages.map(text=>{
    const card=element('div','','draft'),use=element('button','Use this message');use.type='button';
    use.onclick=()=>{$('text').value=text;$('language').value=language;picked=true;preview();$('text').focus();};
    card.append(element('p',text),...detect(text).map(d=>element('span',d.raw+' · '+names[d.type],'chip')),use);return card;
  }),element('p','Ask a native speaker to read these before using them with customers.','fine'));
});
$('form').onsubmit=e=>{e.preventDefault();guard(async()=>{
  const body={text:$('text').value.trim(),language:$('language').value,profile:$('profile').value};
  if(!confirm('Generate 3 clips? This uses 3 speech, 6 transcription and 3 Prism requests.'))return;
  $('result').replaceChildren();const result=await takes(await api('checkMessage',{...body,confirm:true}));offer(result.item,show('Your message',result));
});};
$('language').replaceChildren(...Object.entries(languages).map(([v,t])=>new Option(t,v)));$('language').value='en-IN';
api().then(d=>{live=d.live;$('cost').textContent=live?'Each check uses 3 speech, 6 transcription and 3 Prism requests.':'Live checks are off. Add your Sarvam key and ENABLE_LIVE_API=true to .env, then restart. You can still see which details would be checked.';preview();}).catch(e=>{$('message').textContent=e.message;});
