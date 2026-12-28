import {ratio} from './metrics.mjs';
import {startChallenges} from './challenge.mjs';
const $=id=>document.getElementById(id),token=location.hash.slice(1),practice=location.pathname!=='/shared/view';
const questions={message:'Type every amount, number, date and time you heard.',digits:'Type every digit you heard, in order.',currency:'Type the amount you heard.',time:'Type the time exactly as you heard it.',date:'Type the date you heard, using the month’s name.',name:'Type the name you heard.',measure:'Type the amount and the unit you heard.',percent:'Type the percentage you heard.',decimal:'Type the number you heard.'};
let kind='listen',index,plays=0,busy=false,started=Date.now();
window.addEventListener('hashchange',()=>location.reload());
async function post(route,extra={}){
  const r=await fetch('/shared/'+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,...extra})});
  if(!r.ok)throw Error((await r.json()).error);return r;
}
const element=(tag,text='')=>Object.assign(document.createElement(tag),{textContent:text});
function showReport(report){
  const box=$('clips'),o=report.overview,language=new Intl.DisplayNames('en',{type:'language'});
  document.title='VoiceProof AI · Benchmark report';box.parentElement.classList.add('report');
  $('title').textContent='Benchmark report';$('guide').textContent='Snapshot from '+new Date(report.generated).toLocaleString()+(report.datasetVersions.length?' · dataset '+report.datasetVersions.join(', '):'');
  if(!o.completed)box.append(element('p','No benchmark results were available when this summary was shared.'));
  const cards=element('div');cards.className='cards';
  const time=t=>t.n?Math.round(t.median)+' ms (n='+t.n+')':'No timings';
  for(const [name,value] of [['Completed tests',o.completed],['Listener responses',o.responses],['Transcript match',ratio(o.machine)],['Listener match',ratio(o.listeners)],['Unclear answers',ratio(o.unclear)],['Flagged for review',o.flagged],['Median speech time',time(o.tts)],['Median transcription time',time(o.stt)]]){
    const card=element('article');card.append(element('small',name),element('strong',String(value)));cards.append(card);
  }
  box.append(cards);
  const name=s=>s[0].toUpperCase()+s.slice(1);
  for(const [title,rows,label] of [['Languages',report.languages,s=>language.of(s.split('-')[0])],['Categories',report.categories,name],['Voices',report.voices,name]]){
    if(!rows.length)continue;
    const wrap=element('div'),table=element('table'),head=table.createTHead().insertRow(),body=table.createTBody();wrap.className='tableWrap';wrap.tabIndex=0;wrap.setAttribute('role','region');wrap.setAttribute('aria-label',title);
    for(const h of [title.replace(/ies$/,'y').replace(/s$/,''),'Completed','Transcript match','Listener match','Flagged']){const th=element('th',h);th.scope='col';head.append(th);}
    for(const r of rows){const tr=body.insertRow(),th=element('th',label(r.label));th.scope='row';tr.append(th,...[r.completed,ratio(r.machine),ratio(r.listeners),r.flagged].map(v=>element('td',String(v))));}
    wrap.append(table);box.append(element('h2',title),wrap);
  }
  box.append(element('h2','How to read this'),element('p',report.method),element('p',report.limitation));
  const save=element('button','Download report data (JSON)');
  save.onclick=()=>{const a=element('a');a.download='voiceproof-summary.json';a.href=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);};
  box.append(save);
}
async function init(){
  let report,session;if(!practice)({kind,report,...session}=await (await post('open')).json());
  $('clips').replaceChildren();plays=0;started=Date.now();index=session?.index;$('answer').value='';$('rating').value='';$('submit').disabled=$('unclear').disabled=true;
  if(kind==='report'){
    showReport(report);return;
  }
  const pair=kind==='pair',heard=new Set();$('title').textContent=pair?'Which voice sounds clearer?':practice?'Can you hear the right amount?':'What detail did you hear?';
  $('guide').textContent=practice?'Play the English practice clip, then enter the amount in digits. This offline recording is a demonstration.':'Listen to each recording before answering. Your response is anonymous.';
  if(kind==='session'){$('title').textContent='Clip '+(index+1)+' of '+session.total;$('guide').textContent='Play the whole clip, then answer. '+(questions[session.valueType]||'Type the detail you heard.')+' Clips may or may not contain mistakes. Your answers are anonymous.';}
  $('field').hidden=pair;$('answer').required=!pair;$('voteField').hidden=!pair;$('unclear').hidden=pair;
  for(let i=0;i<(pair?2:1);i++){
    const audio=document.createElement('audio');audio.controls=true;audio.setAttribute('aria-label',pair?'Recording '+('AB'[i]):'Recording');
    audio.src=practice?'/shared/practice':URL.createObjectURL(await (await post('audio',{index:kind==='session'?index:i})).blob());
    audio.onplay=()=>plays++;audio.onended=()=>{heard.add(i);if(heard.size===(pair?2:1))$('submit').disabled=$('unclear').disabled=false;};
    if(pair)$('clips').append(document.createTextNode('Recording '+('AB'[i])));$('clips').append(audio);
  }
  $('form').hidden=false;
}
async function save(value){
  if(busy||$('submit').disabled)return;busy=true;
  try{
    let result;if(!practice)result=await (await post('answer',{index,value,rating:Number($('rating').value)||null,replays:Math.max(0,plays-(kind==='pair'?2:1)),durationMs:Date.now()-started})).json();
    if(kind==='session'&&!result.complete){await init();$('title').tabIndex=-1;$('title').focus();return;}
    $('form').hidden=true;$('clips').replaceChildren();$('title').textContent='Thank you for listening';
    $('guide').textContent=practice?'The practice amount was ₹1,500. '+(String(value).replace(/[₹,\s]/g,'')==='1500'?'Your answer matched.':'Listen again to compare.'):'Your response has been saved.';
    $('again').hidden=!practice;
  }catch(e){$('guide').textContent=e.message;}finally{busy=false;}
}
$('form').onsubmit=e=>{e.preventDefault();save(kind==='pair'?$('vote').value:$('answer').value.trim());};
$('unclear').onclick=()=>save(null);$('again').onclick=()=>location.reload();
(async()=>{
  // The public home page shows published findings, or the practice clip when there are none.
  if(practice&&!location.hash&&await startChallenges({post,questions}).catch(()=>false))return;
  await init();
})().catch(e=>{$('guide').textContent=e.message;});
