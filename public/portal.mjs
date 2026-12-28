const $=id=>document.getElementById(id),token=location.hash.slice(1),practice=location.pathname!=='/shared/view';
let kind='listen',plays=0,busy=false,started=Date.now();
window.addEventListener('hashchange',()=>location.reload());
async function post(route,extra={}){
  const r=await fetch('/shared/'+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,...extra})});
  if(!r.ok)throw Error((await r.json()).error);return r;
}
async function init(){
  let report;if(!practice)({kind,report}=await (await post('open')).json());
  if(kind==='report'){
    $('title').textContent='Benchmark report';$('guide').textContent=report.method;
    const pre=document.createElement('pre');pre.textContent=JSON.stringify(report,null,2);$('clips').append(pre);return;
  }
  const pair=kind==='pair',heard=new Set();$('title').textContent=pair?'Which voice sounds clearer?':practice?'Can you hear the right amount?':'What detail did you hear?';
  $('guide').textContent=practice?'Play the English practice clip, then enter the amount in digits. This offline recording is a demonstration.':'Listen to each recording before answering. Your response is anonymous.';
  $('field').hidden=pair;$('answer').required=!pair;$('voteField').hidden=!pair;$('unclear').hidden=pair;
  for(let i=0;i<(pair?2:1);i++){
    const audio=document.createElement('audio');audio.controls=true;audio.setAttribute('aria-label',pair?'Recording '+('AB'[i]):'Recording');
    audio.src=practice?'/shared/practice':URL.createObjectURL(await (await post('audio',{index:i})).blob());
    audio.onplay=()=>plays++;audio.onended=()=>{heard.add(i);if(heard.size===(pair?2:1))$('submit').disabled=$('unclear').disabled=false;};
    if(pair)$('clips').append(document.createTextNode('Recording '+('AB'[i])));$('clips').append(audio);
  }
  $('form').hidden=false;
}
async function save(value){
  if(busy||$('submit').disabled)return;busy=true;
  try{
    if(!practice)await post('answer',{value,rating:Number($('rating').value)||null,replays:Math.max(0,plays-(kind==='pair'?2:1)),durationMs:Date.now()-started});
    $('form').hidden=true;$('clips').replaceChildren();$('title').textContent='Thank you for listening';
    $('guide').textContent=practice?'The practice amount was ₹1,500. '+(String(value).replace(/[₹,\s]/g,'')==='1500'?'Your answer matched.':'Listen again to compare.'):'Your response has been saved.';
    $('again').hidden=!practice;
  }catch(e){$('guide').textContent=e.message;}finally{busy=false;}
}
$('form').onsubmit=e=>{e.preventDefault();save(kind==='pair'?$('vote').value:$('answer').value.trim());};
$('unclear').onclick=()=>save(null);$('again').onclick=()=>location.reload();
init().catch(e=>{$('guide').textContent=e.message;});
