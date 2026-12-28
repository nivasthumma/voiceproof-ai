const $=id=>document.getElementById(id);
const el=(tag,text)=>Object.assign(document.createElement(tag),{textContent:text});
const wrap=fn=>async()=>{try{await fn();}catch(e){$('message').textContent=e.message;}};
function button(text,fn){const b=el('button',text);b.onclick=wrap(fn);return b;}
let data,plan,batchId,taskId,timer,closeReview;
async function api(action='',body){
  const res=await fetch('/api/bench'+(action?'/'+action:''),body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});
  const result=await res.json();if(!res.ok)throw Error(result.error);return result;
}
function download(name,obj){
  const a=document.createElement('a');a.download=name+'.json';a.href=URL.createObjectURL(new Blob([JSON.stringify(obj,null,2)],{type:'application/json'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
function filtered(){
  const key=$('sort').value;
  return data.cases.filter(c=>[['language','language'],['category','category'],['script','scriptType']].every(([id,k])=>!$(id).value||c[k]===$(id).value)&&[c.id,c.text,c.expected].join(' ').toLowerCase().includes($('query').value.toLowerCase())).sort((a,b)=>a[key].localeCompare(b[key])||a.id.localeCompare(b.id));
}
function library(){const rows=filtered();$('count').textContent=rows.length+' of '+data.cases.length+' cases';$('rows').replaceChildren(...rows.map(c=>el('p',[c.id,c.category,c.text,'Expected '+c.expected].join(' · '))));}
function invalidate(){plan=null;$('start').disabled=true;$('estimate').textContent='';}
async function preview(body){
  invalidate();const e=await api('preview',body);plan={id:e.id,confirm:true};
  $('estimate').textContent=e.generations+' generations · up to '+e.transcriptions+' transcriptions · '+e.characters+' characters. '+e.pricing+'.';
  $('start').disabled=!data.live;$('estimate').scrollIntoView({block:'nearest'});
}
const active=()=>data.batches.find(b=>b.id===batchId);
const label=t=>[t.item.id,t.profile,'repeat '+t.rep,t.evaluation?.status||t.state].join(' · ');
function choose(b,t){batchId=b.id;taskId=t.id;$('batch').value=batchId;runs();evidence();$('investigator').scrollIntoView();}
function runs(){
  const box=$('run'),b=active();box.replaceChildren();if(!b){box.textContent='No results yet.';return;}
  const count=s=>b.tasks.filter(t=>t.state===s).length,remaining=count('queued')+count('running');
  const bar=el('progress','');bar.max=b.tasks.length;bar.value=b.tasks.length-remaining;bar.setAttribute('aria-label','Batch progress');
  const durations=b.tasks.filter(t=>t.state==='completed'&&Number.isFinite(t.elapsedMs)).map(t=>t.elapsedMs);
  const eta=remaining&&durations.length&&b.state==='running'?'estimated '+Math.ceil(remaining*durations.reduce((a,n)=>a+n,0)/durations.length/b.concurrency/1000)+' s remaining':'';
  box.append(el('p',[b.state,count('completed')+' completed',count('failed')+' failed',remaining+' remaining',eta].filter(Boolean).join(' · ')),bar);
  if(['running','paused'].includes(b.state))for(const action of [b.state==='running'?'pause':'resume','cancel'])box.append(button(action,async()=>{await api('control',{id:b.id,action});await refresh();}));
  if(count('failed'))box.append(button('Estimate retry of failed cases',()=>preview({retry:b.id,concurrency:b.concurrency})));
  box.append(button('Download batch JSON',()=>download('voiceproof-batch-'+b.id,b)));
  for(const t of b.tasks)box.append(button(label(t),()=>choose(b,t)));
}
function pattern(t){
  const e=t.evaluation;if(!e)return 'API request failed';
  if(e.matched===false){const a=e.expected.value,b=e.machine.value;if(b===a+'0')return 'Extra zero';if(a===b+'0')return 'Missing zero';
    if(t.item.valueType==='date')return 'Date interpretation';
    if(t.item.valueType==='measure')return 'Measurement discrepancy';
    if(a.includes('.')||b.includes('.'))return 'Decimal discrepancy';
    if(/^\d+$/.test(a)&&/^\d+$/.test(b))return a.length===b.length?'Digit substitution':a.length>b.length?'Digit omission':'Additional digits';}
  return e.status;
}
function flags(){
  const groups=new Map(),box=$('flags');box.replaceChildren();
  for(const b of data.batches)for(const t of b.tasks){
    if(!t.evaluation?.flagged&&t.state!=='failed')continue;
    const tags={...t.item,review:t.annotations.at(-1)?.value||'Unreviewed',profile:t.profile,pattern:pattern(t)};
    if(![...Object.values(tags),t.transcript,t.error].join(' ').toLowerCase().includes($('search').value.toLowerCase()))continue;
    const key=tags[$('group').value];if(!groups.has(key))groups.set(key,[]);groups.get(key).push([b,t]);
  }
  if(!groups.size)box.textContent='No matching flagged cases.';
  for(const [key,rows] of groups){box.append(el('h3',key+' ('+rows.length+')'));for(const [b,t] of rows)box.append(button(label(t),()=>choose(b,t)));}
}
function listen(b,t){
  closeReview?.();const token=crypto.randomUUID(),ch=new BroadcastChannel('vp-'+token),w=window.open('/listen#'+token,'_blank');
  if(!w){ch.close();throw Error('Allow this site to open the listener tab.');}
  w.opener=null;closeReview=()=>{ch.close();w.close();};
  ch.onmessage=({data:m})=>wrap(async()=>{
    if(m.type==='ready'){const r=await fetch('/api/clip/'+t.id);if(!r.ok)throw Error('Recording unavailable.');ch.postMessage({type:'clip',typed:true,clip:await r.blob()});}
    if(m.type==='answer'){await api('evidence',{id:b.id,taskId:t.id,action:'response',value:m.value,token});ch.postMessage({type:'saved'});await refresh();evidence();}
    if(m.type==='finish')closeReview();
  })();
}
function evidence(){
  const b=active(),t=b?.tasks.find(t=>t.id===taskId),box=$('evidence');box.replaceChildren();
  if(!t){box.textContent='Choose a run result to examine its evidence.';return;}
  for(const line of [label(t),t.item.text,'Expected: '+t.item.expected,'Raw transcript: '+(t.transcript||'Unavailable'),'Normalized: '+(t.evaluation?.machine.value??'Unscored'),
    'Listeners: '+(t.responses.map(r=>r.value??'Unclear').join(', ')||'Awaiting listener'),'Reproduce: '+t.item.language+' · '+t.profile+' · '+t.item.id+' · dataset '+t.item.datasetVersion, t.evaluation?.next,t.error,t.warning,t.apiWarnings&&'Service warnings: '+t.apiWarnings.join(' | '),'Review history: '+(t.annotations.map(a=>a.value).join(' → ')||'Unreviewed')].filter(Boolean))box.append(el('p',line));
  if(t.hasAudio){
    const audio=document.createElement('audio');audio.controls=true;audio.src='/api/clip/'+t.id;box.append(audio,button('Start blind review',()=>listen(b,t)));
    const field=el('label','Investigation status'),s=document.createElement('select');for(const v of ['Unreviewed','Reproduced','Pending investigation','Human verified','Dismissed'])s.add(new Option(v,v));s.value=t.annotations.at(-1)?.value||'Unreviewed';field.append(s);
    box.append(field,button('Save annotation',async()=>{await api('evidence',{id:b.id,taskId:t.id,action:'annotate',value:s.value});await refresh();evidence();}));
  }
  box.append(button('Estimate independent repeat',()=>preview({ids:[t.item.id],profiles:[t.profile],repetitions:1,concurrency:1})));
}
async function refresh(){
  clearTimeout(timer);data=await api();$('status').textContent=data.live?'Live requests enabled':'Offline planning';
  $('batch').replaceChildren(...data.batches.map(b=>new Option(new Date(b.created).toLocaleString()+' · '+b.id.slice(0,8),b.id)));
  batchId=batchId||data.batches[0]?.id;if(batchId)$('batch').value=batchId;runs();flags();
  if(data.batches.some(b=>['running','paused'].includes(b.state)))timer=setTimeout(wrap(refresh),1500);
}
wrap(async()=>{
  await refresh();
  for(const [id,k] of [['language','language'],['category','category'],['script','scriptType']])$(id).replaceChildren(new Option('All',''),...[...new Set(data.cases.map(c=>c[k]))].sort().map(v=>new Option(v,v)));
  $('parallel').value=Math.min(2,data.maxConcurrency);$('limit').value=Math.min(5,data.maxSize);
  for(const id of ['language','category','script','query','sort','limit','parallel','profile','reps'])$(id).oninput=()=>{invalidate();library();};
  $('preview').onclick=wrap(async()=>{
    const n=$('limit').valueAsNumber;if(!Number.isInteger(n)||n<1||n>data.maxSize)throw Error('Choose a valid case count.');
    await preview({ids:filtered().slice(0,n).map(c=>c.id),profiles:$('profile').value==='both'?['configured','baseline']:[$('profile').value],repetitions:$('reps').valueAsNumber,concurrency:$('parallel').valueAsNumber});
  });
  $('start').onclick=wrap(async()=>{if(!plan)return;$('start').disabled=true;try{const b=await api('start',plan);batchId=b.id;invalidate();await refresh();}catch(e){$('start').disabled=false;throw e;}});
  $('batch').onchange=()=>{batchId=$('batch').value;taskId=null;runs();evidence();};
  $('group').onchange=$('search').oninput=flags;
  $('dataset').onclick=()=>download('voiceproof-cases',filtered());
  $('import').onclick=wrap(async()=>{const f=$('file').files[0];if(!f||f.size>900000)throw Error('Choose a JSON or CSV file under 900 KB.');const r=await api('import',{format:f.name.split('.').pop().toLowerCase(),text:await f.text()});await refresh();invalidate();library();$('message').textContent=r.count+' cases imported.';});
  library();
})();

