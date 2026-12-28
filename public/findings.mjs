import {findings,report,secondText,fixText} from './findings-core.mjs';
const $=id=>document.getElementById(id),element=(tag,text='')=>Object.assign(document.createElement(tag),{textContent:text});
const language=code=>new Intl.DisplayNames('en',{type:'language'}).of(code.split('-')[0]);
const guard=fn=>async()=>{$('message').textContent='';try{await fn();}catch(e){$('message').textContent=e.message;}};
let data,rows=[];
async function api(action='',body){
  const r=await fetch('/api/bench'+(action?'/'+action:''),body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});
  const out=await r.json();if(!r.ok)throw Error(out.error);return out;
}
function voice(v){
  const box=element('article');
  box.append(element('h3',v.label),element('p',v.missed+' of '+v.takes+' transcripts differ from the prompt'));
  const verdict=element('p',v.verdict.label);verdict.className='verdict '+v.verdict.level;box.append(verdict);
  box.append(element('p','Transcripts: '+v.heard.map(h=>(h.value??'not scored')+' ×'+h.count).join(', ')));
  if(v.second)box.append(element('p',secondText(v.second)));
  box.append(element('p',v.answers.length?'Listeners: '+v.answers.map(a=>(a.value??'couldn’t tell')+' ×'+a.count).join(', '):'No listener answers yet.'));
  for(const w of v.warnings)box.append(element('p','Service warning on '+w.count+' of '+v.takes+' takes: '+w.text));
  const clips=element('details');clips.append(element('summary','Play '+v.clips.length+(v.clips.length===1?' take':' takes')));
  v.clips.forEach((c,i)=>{const audio=element('audio');audio.controls=true;audio.preload='none';audio.src='/api/clip/'+c.id;audio.setAttribute('aria-label',v.label+' take '+(i+1));clips.append(element('p','Take '+(i+1)+' · '+(c.transcript||'No transcript')),...(c.verbatim?[element('p','Word for word: '+c.verbatim)]:[]),audio);});
  box.append(clips);return box;
}
async function load(){
  data=await api();const tasks=data.batches.flatMap(b=>b.tasks);rows=findings(tasks);
  const tested=new Set(tasks.filter(t=>t.state==='completed').map(t=>t.item.id)).size,settled=rows.filter(r=>r.voices.some(v=>v.verdict.settled)).length;
  $('summary').textContent=tested?rows.length+' of '+tested+' tested cases need a closer look. Listeners have settled '+settled+'.':'No results yet. Run a benchmark first.';
  $('cases').replaceChildren(...rows.map((r,i)=>{
    const s=element('section');s.append(element('p',language(r.item.language)+' · '+r.item.category),element('h2',(i+1)+'. '+r.title),element('p',r.item.text),element('p','Expected: '+r.item.expected));
    s.firstChild.className='eyebrow';const grid=element('div');grid.className='panels';grid.append(...r.voices.map(voice));s.append(grid);
    if(r.fix){
      const box=element('article');box.className='fix';box.append(element('h3','Suggested fix: '+r.fix.why),element('p',r.fix.text),element('p',fixText(r.fix)),...r.fix.others.map(o=>element('p','Other wording tried: '+o.text+' '+fixText(o))));
      if(data.live){const test=element('button',r.fix.takes?'Test 3 more takes':'Test this fix with 3 takes');test.onclick=guard(async()=>{
        if(!confirm('Generate 3 clips with Voice A? This uses three speech and three transcription requests.'))return;
        test.disabled=true;test.textContent='Testing…';
        try{const b=await api('testFix',{caseId:r.item.id,confirm:true});while((await api()).batches.find(x=>x.id===b.id)?.state==='running')await new Promise(done=>setTimeout(done,1000));}finally{await load();}
      });box.append(test);}
      s.append(box);
    }
    const shown=data.showcase.find(x=>x.id===r.item.id),publish=element('button',shown?'Remove from public challenge':'Publish as public challenge');
    publish.onclick=guard(async()=>{
      if(!shown&&!confirm('Publish this prompt, its results and up to two recordings on the public page?'))return;
      try{await api(shown?'unpublish':'publish',{caseId:r.item.id,confirm:true});}finally{await load();}
    });
    if(shown)s.append(element('p','Public visitors: '+shown.correct+' heard the requested value, '+shown.other+' heard something else, '+shown.unsure+' unsure or unclear.'));
    s.append(publish);
    const left=r.voices.reduce((n,v)=>n+v.takes-(v.second?.checked||0),0);
    if(left&&data.live){
      const check=element('button','Check '+left+(left===1?' take':' takes')+' word for word');
      check.onclick=guard(async()=>{
        if(!confirm('Send '+left+' recordings to Sarvam? Each uses one transcription and one Prism request.'))return;
        check.disabled=true;check.textContent='Checking…';
        const result=await api('recheck',{caseId:r.item.id,confirm:true}).finally(load);
        $('message').textContent=result.checked+' takes checked.'+(result.stopped?' Stopped: '+result.stopped:'');
      });
      s.append(check);
    }
    return s;
  }));
  const codes=[...new Set(tasks.filter(t=>t.hasAudio).map(t=>t.item.language))].sort(),selected=$('language').value;
  $('language').replaceChildren(...codes.map(c=>new Option(language(c),c)));if(codes.includes(selected))$('language').value=selected;
  $('session').disabled=!codes.length;$('copy').disabled=$('save').disabled=!rows.length;
}
$('session').onclick=guard(async()=>{
  const {token}=await api('invite',{kind:'session',language:$('language').value});
  const url=new URL('/shared/view',data.reviewOrigin||location.origin);url.hash=token;
  $('link').href=url;$('link').textContent='Open '+language($('language').value)+' listening session';
  $('linkHelp').textContent=data.reviewOrigin?'Copy this link address for one listener. It expires in 48 hours.':'This link only opens on this computer. Set PUBLIC_ORIGIN for remote listeners.';$('linkBox').hidden=false;
});
$('copy').onclick=guard(async()=>{await navigator.clipboard.writeText(report(rows));$('message').textContent='Report copied.';});
$('save').onclick=()=>{const a=element('a');a.download='voiceproof-findings.md';a.href=URL.createObjectURL(new Blob([report(rows)],{type:'text/markdown'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);};
window.addEventListener('focus',guard(async()=>{if(![...document.querySelectorAll('audio')].some(a=>!a.paused)&&!document.querySelector('#cases details[open]'))await load();}));
guard(load)();
