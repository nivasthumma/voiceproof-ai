export function quantile(values,p){
  const sorted=values.filter(Number.isFinite).sort((a,b)=>a-b);
  if(!sorted.length)return null;
  const index=(sorted.length-1)*p,lo=Math.floor(index);
  return sorted[lo]+(sorted[Math.ceil(index)]-sorted[lo])*(index-lo);
}
function rate(values){const valid=values.filter(v=>typeof v==='boolean');return {hits:valid.filter(Boolean).length,total:valid.length};}
function distance(left,right){
  let row=Array.from({length:right.length+1},(_,i)=>i);
  for(let i=0;i<left.length;i++){
    const next=[i+1];
    for(let j=0;j<right.length;j++)next.push(Math.min(next[j]+1,row[j+1]+1,row[j]+Number(left[i]!==right[j])));
    row=next;
  }
  return row[right.length];
}
function errors(rows,select){
  let edits=0,units=0;
  for(const row of rows){
    const pair=select(row);
    if(!pair)continue;
    const [left,right]=pair;edits+=distance(left,right);units+=left.length;
  }
  return {edits,units};
}
export function metrics(tasks){
  const done=tasks.filter(t=>t.state==='completed'), responses=done.flatMap(t=>t.responses),ev=done.map(t=>t.evaluation).filter(Boolean);
  const disagree=[];
  for(const e of ev)for(const h of e.human)if(e.machine.state==='ok'&&h.state==='ok')disagree.push(h.value!==e.machine.value);
  const timings=key=>{const xs=tasks.map(t=>t[key]).filter(Number.isFinite);return {n:xs.length,median:quantile(xs,.5),p95:quantile(xs,.95)};};
  const digitError=errors(done,t=>{
    const e=t.evaluation;if(e?.expected.state!=='ok'||e.machine.state!=='ok')return null;
    const a=e.expected.value,b=e.machine.value;
    return /^\d+$/.test(a)&&/^\d+$/.test(b)?[a,b]:null;
  });
  const pairs=done.filter(t=>t.item.valueType==='name'&&t.evaluation?.machine.state==='ok');
  const nameCharacters=errors(pairs,t=>[Array.from(t.evaluation.expected.value),Array.from(t.evaluation.machine.value)]);
  const nameWords=errors(pairs,t=>[t.evaluation.expected.value.split(' '),t.evaluation.machine.value.split(' ')]);
  return {digitError,nameCharacters,nameWords,completed:done.length,unique:new Set(done.map(t=>t.item.id)).size,languages:new Set(done.map(t=>t.item.language)).size,
    clips:tasks.filter(t=>t.hasAudio).length,responses:responses.length,machine:rate(ev.map(e=>e.matched)),listeners:rate(ev.flatMap(e=>e.votes)),
    unclear:rate(responses.map(r=>r.value===null)),disagreement:rate(disagree),flagged:tasks.filter(t=>t.evaluation?.flagged||t.state==='failed').length,
    tts:timings('ttsMs'),stt:timings('sttMs'),elapsed:timings('elapsedMs')};
}
export function group(tasks,key){
  const groups=new Map();
  for(const t of tasks){const k=key(t);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(t);}
  return [...groups].sort(([a],[b])=>String(a).localeCompare(String(b))).map(([label,rows])=>({label,...metrics(rows)}));
}
export const ratio=r=>r.total?Math.round(100*r.hits/r.total)+'% ('+r.hits+'/'+r.total+')':'Unscored (0/0)';
export function publicReport(tasks){
  // Public tables use controlled dimensions only. Raw evidence stays in the workspace.
  return {project:'VoiceProof AI',generated:new Date().toISOString(),method:'One observation per stored benchmark generation. Exact matches use scorable normalized values. Unclear responses are counted separately.',
    overview:metrics(tasks),languages:group(tasks,t=>t.item.language),categories:group(tasks,t=>t.item.category),
    voices:group(tasks,t=>t.profile==='baseline'?'Voice B':'Voice A'),datasetVersions:[...new Set(tasks.map(t=>t.item.datasetVersion).filter(v=>/^\d+(\.\d+){0,2}$/.test(v)))],
    limitation:'Agreement does not establish pronunciation accuracy. Repetitions and listener responses may be correlated.'};
}
export function csv(report){
  return ['dimension,label,completed,transcript_matches,scored_transcripts,listener_matches,scored_listeners',...['languages','categories','voices'].flatMap(key=>report[key].map(r=>[key,r.label,r.completed,r.machine.hits,r.machine.total,r.listeners.hits,r.listeners.total].join(',')))].join('\r\n');
}
