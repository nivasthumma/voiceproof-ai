import {metrics,group,ratio,publicReport,csv} from './metrics.mjs';
import {library} from './dataset.mjs';
const $=id=>document.getElementById(id),element=(tag,text)=>Object.assign(document.createElement(tag),{textContent:text});
let data,tasks,clips;
const guard=fn=>async()=>{try{await fn();}catch(e){$('message').textContent=e.message;}};
async function api(action='',body){
  const r=await fetch('/api/bench'+(action?'/'+action:''),body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});
  const out=await r.json();if(!r.ok)throw Error(out.error);return out;
}
function options(id,rows){$(id).replaceChildren(...rows.map(([value,text])=>new Option(text,value)));}
const label=t=>[t.item.id,t.profile==='configured'?'Voice A':'Voice B',t.rep,t.id.slice(0,8)].join(' · ');
const byId=id=>tasks.find(t=>t.id===id);
function table(target,title,headers,rows){
  target.append(element('h3',title));if(!rows.length){target.append(element('p','No results yet.'));return;}
  const box=element('div','');box.className='tableWrap';const t=element('table',''),head=t.createTHead().insertRow();
  for(const h of headers)head.append(element('th',h));
  const body=t.createTBody();for(const row of rows){const tr=body.insertRow();for(const v of row)tr.append(element('td',String(v)));}
  box.append(t);target.append(box);
}
function breakdown(target,title,rows){table(target,title,['Group','Completed','Transcript match','Human match','Flagged'],rows.map(r=>[r.label,r.completed,ratio(r.machine),ratio(r.listeners),r.flagged]));}
function counts(title,key,rows){
  const g=new Map();for(const t of rows){const k=key(t);g.set(k,(g.get(k)||0)+1);}
  if(!g.size)return;const chart=element('div','');chart.append(element('h3',title));
  for(const [k,n] of g){const p=element('p',k+' · '+n+' / '+rows.length+' '),bar=element('progress','');bar.max=rows.length;bar.value=n;bar.setAttribute('aria-label',k);p.append(bar);chart.append(p);}
  $('charts').append(chart);
}
function showComparison(){
  const a=byId($('left').value),b=byId($('right').value);$('compare').replaceChildren();
  for(const t of [a,b].filter(Boolean)){
    const box=element('article',''),audio=document.createElement('audio');audio.controls=true;audio.src='/api/clip/'+t.id;
    const ratings=t.responses.map(r=>r.rating).filter(Number.isFinite);
    box.append(element('h3',label(t)),element('p','Expected '+t.item.expected),audio,element('p',t.transcript||'Transcript unavailable'),
      element('p','Normalized: '+(t.evaluation.machine.value??'Unscored')+' · Human matches '+ratio(metrics([t]).listeners)),
      element('p','Generation: '+(t.ttsMs??'Unknown')+' ms · Naturalness '+(ratings.length?(ratings.reduce((n,x)=>n+x,0)/ratings.length).toFixed(1)+'/5 ('+ratings.length+' ratings)':'unrated')));
    $('compare').append(box);
  }
  $('pair').disabled=!a||!b;
  const prefs=(data.preferences||[]).filter(p=>a&&b&&p.ids.includes(a.id)&&p.ids.includes(b.id));
  $('preferences').textContent='Independent preferences: '+prefs.length+(prefs.length?' · first recording '+prefs.filter(p=>p.value===a.id).length+' · second '+prefs.filter(p=>p.value===b.id).length+' · equal '+prefs.filter(p=>p.value==='equal').length+' · neither '+prefs.filter(p=>p.value==='neither').length:'')+'. Small samples can vary substantially.';
}
function pairOptions(){const a=byId($('left').value);options('right',clips.filter(t=>a&&t.id!==a.id&&t.item.text===a.item.text&&t.item.language===a.item.language).map(t=>[t.id,label(t)]));showComparison();}
function feedback(){
  const t=byId($('issue').value);if(!t){$('draft').textContent='No evidence yet. Complete a benchmark before preparing feedback.';return;}
  const repeats=tasks.filter(v=>v.fingerprint===t.fingerprint&&v.state==='completed'),same=repeats.filter(v=>v.evaluation.status===t.evaluation?.status);
  const c=library.find(c=>c.id===t.item.id&&c.text===t.item.text);
  const numeric=t.evaluation?.machine.value;
  const observed=numeric&&/^[0-9:.%-]{1,30}(?: (?:g|ml))?$/.test(numeric)&&c?numeric:null;
  $('draft').textContent=['VoiceProof AI · Sarvam speech evaluation', 'Issue: '+(t.evaluation?.flagged?t.evaluation.status:t.state==='failed'?'API request failed':'No discrepancy observed in the available evidence'),
    'Language: '+t.item.language,'Input: '+(c?.text||'Imported prompt withheld from public feedback'),'Expected: '+(c?.expected||'See private evidence'),
    'Observed: '+(t.evaluation?.status||t.state)+(observed?' · normalized value '+observed:''),'Reproduction: '+same.length+' / '+repeats.length+' completed generations with this request fingerprint.',
    'Human review: '+t.responses.length+' responses · '+(t.annotations.at(-1)?.value||'Unreviewed'),'Evidence reference: '+t.id,
    'Steps: select the same case, language and neutral voice profile. Generate a fresh clip, transcribe, then collect a blind response.',
    'Impact: '+(t.evaluation?.flagged?'This critical value needs review before use.':'Impact has not been established.'),
    'Suggested follow-up: '+(t.evaluation?.next||'Inspect the request status before repeating.')].join('\n');
}
function report(){const id=$('scope').value;return publicReport(id?data.batches.find(b=>b.id===id).tasks:tasks);}
function download(name,body,type){const a=document.createElement('a');a.download=name;a.href=URL.createObjectURL(new Blob([body],{type}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);}
async function invitations(){
  const kinds={session:'Listening session',listen:'Listening review',pair:'Blind A/B',report:'Benchmark summary'},box=$('invitations');
  const {invitations:rows}=await api();box.replaceChildren();
  if(!rows.length)box.append(element('p','No open links.'));
  for(const r of rows){
    const about=[kinds[r.kind],...(r.kind==='session'?[r.done+' of '+r.ids.length+' answered']:r.ids.slice(0,1).map(id=>byId(id)?.item.id)),'expires '+new Date(r.expires).toLocaleString()].filter(Boolean).join(' · ');
    const line=element('p',about+' '),revoke=element('button','Revoke');revoke.setAttribute('aria-label','Revoke '+about);
    revoke.onclick=guard(async()=>{if(!confirm('Revoke this link? The recipient will no longer be able to open or answer it.'))return;try{await api('revoke',{id:r.id});}finally{await invitations();}});
    line.append(revoke);box.append(line);
  }
}
async function invite(kind,ids){
  const {token}=await api('invite',{kind,ids});
  const url=new URL('/shared/view',data.reviewOrigin||location.origin);url.hash=token;
  $('link').href=url;$('link').textContent='Open '+kind+' link';$('linkHelp').textContent=data.reviewOrigin?'Copy the link address for the recipient.':'This link opens on this device. Configure the public origin for remote listeners.';
  $('linkDialog').showModal();await invitations();
}
async function load(){
  data=await api();tasks=data.batches.flatMap(b=>b.tasks.map(t=>({...t,day:b.created.slice(0,10)})));clips=tasks.filter(t=>t.hasAudio);
  const m=metrics(tasks);$('empty').textContent=tasks.length?'Stored benchmark evidence · '+data.batches.length+' batches':'No results yet. Run a benchmark to populate these views.';
  const latency=x=>x.n?Math.round(x.median)+' / '+Math.round(x.p95)+' ms (n='+x.n+')':'No timings';
  for(const [k,v] of Object.entries({'Completed tests':m.completed,'Unique cases':m.unique,'Languages':m.languages,'Audio clips':m.clips,'Responses':m.responses,'Transcript match':ratio(m.machine),'Human match':ratio(m.listeners),'Unclear':ratio(m.unclear),'Transcript / human disagreement':ratio(m.disagreement),'Digit edits / reference digits':m.digitError.edits+' / '+m.digitError.units,'Name character edits / characters':m.nameCharacters.edits+' / '+m.nameCharacters.units,'Name word edits / words':m.nameWords.edits+' / '+m.nameWords.units,'Flagged':m.flagged,'TTS median / p95':latency(m.tts),'STT median / p95':latency(m.stt)})){
    const box=element('article','');box.append(element('small',k),element('strong',String(v)));$('metrics').append(box);
  }
  breakdown($('languageTable'),'Accuracy by language',group(tasks,t=>t.item.language));
  breakdown($('languageTable'),'Language × category',group(tasks,t=>t.item.language+' / '+t.item.category));
  breakdown($('charts'),'Accuracy by category',group(tasks,t=>t.item.category));
  breakdown($('charts'),'Daily benchmark trend (UTC)',group(tasks,t=>t.day));
  counts('Flagged outcomes',t=>t.evaluation?.status||t.state,tasks.filter(t=>t.evaluation?.flagged||t.state==='failed'));
  counts('Run latency',t=>t.elapsedMs<2000?'Under 2 s':t.elapsedMs<10000?'2–10 s':'10 s or more',tasks.filter(t=>Number.isFinite(t.elapsedMs)));
  table($('charts'),'Recent activity',['Case','Date (UTC)','Result'],tasks.slice(0,8).map(t=>[t.item.id,t.day,t.evaluation?.status||t.state]));
  breakdown($('voiceTable'),'Voice profiles',group(tasks,t=>t.profile==='configured'?'Voice A':'Voice B'));
  for(const id of ['left','recording'])options(id,clips.map(t=>[t.id,label(t)]));pairOptions();$('invite').disabled=!clips.length;await invitations();
  options('scope',[['','All stored batches'],...data.batches.filter(b=>b.state!=='deleted').map(b=>[b.id,b.created])]);options('issue',tasks.filter(t=>['completed','failed'].includes(t.state)).map(t=>[t.id,label(t)]));feedback();
  const account=data.account,planned=data.batches.reduce((n,b)=>n+b.estimate.characters,0);
  $('usage').textContent=planned+' TTS input characters planned across submitted batches. '+data.labRuns+' Speech Lab requests. Pricing requires verification.';
  if(account){const held=data.heldCredits;$('usage').textContent+=' Reconciled '+account.balance+' credits on '+account.date+'. Estimated remaining after reservations: '+(account.balance-held)+'. Demo reserve: '+account.reserve+'.';}
}
$('left').onchange=pairOptions;$('right').onchange=showComparison;$('issue').onchange=feedback;
$('invite').onclick=guard(()=>invite('listen',[$('recording').value]));$('pair').onclick=guard(()=>invite('pair',[$('left').value,$('right').value]));$('share').onclick=guard(()=>invite('report',[]));$('closeDialog').onclick=()=>$('linkDialog').close();
$('purge').disabled=true;
$('scope').onchange=()=>{$('purge').disabled=!$('scope').value;};
$('purge').onclick=guard(async()=>{
  const id=$('scope').value;
  if(!id||!confirm('Delete recordings and responses for this batch and revoke shared summary links? This cannot be undone.'))return;
  await api('purge',{id,confirm:true});location.reload();
});
$('json').onclick=()=>download('voiceproof-summary.json',JSON.stringify(report(),null,2),'application/json');$('csv').onclick=()=>download('voiceproof-summary.csv',csv(report()),'text/csv');
$('print').onclick=()=>{const r=report(),p=$('paper');p.replaceChildren(element('h1','VoiceProof AI · Benchmark report'),element('p',r.generated),element('p',r.method),element('p',r.overview.completed+' completed runs · '+r.overview.responses+' listener responses'),element('p',r.limitation));for(const k of ['languages','categories','voices'])breakdown(p,k,r[k]);window.print();};
$('copy').onclick=guard(async()=>{await navigator.clipboard.writeText($('draft').textContent);$('message').textContent='Feedback copied.';});$('saveFeedback').onclick=()=>download('voiceproof-feedback.txt',$('draft').textContent,'text/plain');
$('budget').onsubmit=e=>{e.preventDefault();guard(async()=>{await api('reconcile',{balance:$('balance').valueAsNumber,reserve:$('reserve').valueAsNumber});location.reload();})();};
$('theme').onclick=()=>{document.body.classList.toggle('dark');localStorage.setItem('vp.dark',String(document.body.classList.contains('dark')));};document.body.classList.toggle('dark',localStorage.getItem('vp.dark')==='true');
guard(load)();
