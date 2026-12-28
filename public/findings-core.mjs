import {suggestFix} from './fixes.mjs';
// Turns repeated takes and blind answers into findings. Pure functions shared by the page and tests.
const tally=values=>{const m=new Map();for(const v of values)m.set(v,(m.get(v)||0)+1);return [...m].map(([value,count])=>({value,count})).sort((a,b)=>b.count-a.count);};
export const missed=t=>t.evaluation.matched===false;
// Only answers about takes with a wrong transcript can say which side was wrong.
export function verdict(takes){
  const wrong=takes.filter(missed),voice=new Set(),transcript=new Set();let unsure=0,other=0;
  for(const t of takes)t.responses.forEach((r,i)=>{
    const vote=r.value===null?null:t.evaluation.votes[i];
    if(!missed(t)){if(vote===false)other++;return;}
    if(vote===false)voice.add(r.token);else if(vote===true)transcript.add(r.token);else unsure++;
  });
  if(!wrong.length)return other?{label:'Transcript matches, but '+other+(other===1?' listener':' listeners')+' heard something else',level:'flag',settled:false}:{label:'No problem found',level:'ok',settled:false};
  if(voice.size&&transcript.size)return {label:'Listeners disagree. Ask more people.',level:'flag',settled:false};
  const n=voice.size||transcript.size;
  if(!n)return {label:unsure?'Listeners were unsure. Ask more people.':'Needs listeners',level:'wait',settled:false};
  const side=voice.size?'voice':'transcription';
  return n>1?{label:'Problem is in the '+side+' ('+n+' listeners agree)',level:'flag',settled:true,side}:{label:'Points to the '+side+' (1 listener, needs another)',level:'wait',settled:false,side};
}
function difference(expected,heard,type){
  if(heard===undefined||heard===null)return 'Value differs';
  if(type==='digits'&&/^\d+$/.test(expected)&&/^\d+$/.test(heard)&&expected.length!==heard.length){const n=Math.abs(expected.length-heard.length);return n+(n===1?' digit':' digits')+(heard.length<expected.length?' missing':' added');}
  if(/^\d\d:\d\d$/.test(expected)&&/^\d\d:\d\d$/.test(heard)&&expected.slice(3)===heard.slice(3)&&Math.abs(parseInt(expected)-parseInt(heard))===12)return 'AM or PM lost';
  return 'transcript says '+heard;
}
function second(takes){
  const done=takes.filter(t=>t.second);if(!done.length)return null;
  const wrong=done.filter(t=>t.second.matched===false),scored=done.filter(t=>t.second.matched!==null&&t.second.matched!==undefined);
  return {checked:done.length,scored:scored.length,missed:wrong.length,heard:tally(done.map(t=>t.second.value)),
    // Takes where exact comparison found a change but the language model judged the value unchanged.
    overlooked:wrong.filter(t=>t.second.prism>=.5).length};
}
// Both transcripts must agree. A take stays unscored when one says right and the other wrong.
const final=t=>{const a=t.evaluation.matched,b=t.second?.matched??null;return a===null?b:b===null||a===b?a:null;};
const score=takes=>({takes:takes.length,correct:takes.filter(t=>final(t)===true).length,wrong:takes.filter(t=>final(t)===false).length});
export const fixText=f=>!f.takes?'Not tested yet.':f.correct+' of '+f.takes+' fresh takes came back correct.'+(f.takes-f.correct-f.wrong?' '+(f.takes-f.correct-f.wrong)+' could not be scored.':'');
export const secondText=s=>'Word-for-word check: '+(s.scored?s.missed+' of '+s.scored+' differ':'needs a reader')+' ('+s.heard.map(h=>(h.value??'not scored')+' ×'+h.count).join(', ')+').'+
  (s.overlooked?' Sarvam Prism judged the value unchanged in '+s.overlooked+' of those '+s.missed+'.':'');
const names={message:'Message',phone:'Phone number',code:'Code',similar:'Similar amount',currency:'Amount',mixed:'Amount'};
export function findings(tasks){
  const cases=new Map();
  for(const t of tasks){
    if(t.state!=='completed'||!t.evaluation)continue;
    const key=t.item.id+'\n'+t.item.text;if(!cases.has(key))cases.set(key,[]);cases.get(key).push(t);
  }
  const rows=[];
  for(const all of cases.values()){
    if(!all.some(t=>missed(t)||t.evaluation.votes.includes(false)))continue;
    // Takes that test a fix are reported with the finding they belong to.
    if(all[0].item.id.endsWith('-fix'))continue;
    const item=all[0].item,voices=['configured','baseline'].map(profile=>{
      const takes=all.filter(t=>t.profile===profile);if(!takes.length)return null;
      return {label:profile==='configured'?'Voice A':'Voice B',takes:takes.length,missed:takes.filter(missed).length,verdict:verdict(takes),
        heard:tally(takes.map(t=>t.evaluation.machine.value)),answers:tally(takes.flatMap(t=>t.responses.map(r=>r.value))),
        warnings:tally(takes.flatMap(t=>[...new Set(t.apiWarnings||[])])).map(w=>({text:w.value,count:w.count})),
        second:second(takes),
        clips:takes.map(t=>({id:t.id,transcript:t.transcript,verbatim:t.second?.verbatim}))};
    }).filter(Boolean);
    const wrong=tally(all.filter(missed).map(t=>t.evaluation.machine.value))[0];
    const fix=suggestFix(item);
    if(fix){const tried=[...cases.values()].flat().filter(t=>t.item.language===item.language&&t.item.text===fix.text&&t.profile==='configured');const others=[...cases.values()].filter(a=>a[0].item.id.endsWith('-fix')&&a[0].item.language===item.language&&a[0].item.valueType===item.valueType&&a[0].item.expected===item.expected&&a[0].item.text!==fix.text);
      Object.assign(fix,score(tried),{others:others.map(a=>({text:a[0].item.text,...score(a.filter(t=>t.profile==='configured'))}))});}
    rows.push({item,voices,fix,misses:all.filter(missed).length,takes:all.length,
      title:(names[item.category]||item.category[0].toUpperCase()+item.category.slice(1))+': '+(wrong?difference(all[0].evaluation.expected.value,wrong.value,item.details?.length===1?item.details[0].type:item.valueType):'listeners heard something else')});
  }
  return rows.sort((a,b)=>b.misses-a.misses||b.misses/b.takes-a.misses/a.takes||a.item.id.localeCompare(b.item.id));
}
export function report(rows){
  const line=s=>String(s).replace(/\s+/g,' ').trim();
  return ['# VoiceProof AI findings','','Each take is a fresh generation of the same prompt. A verdict needs two independent blind listeners. A transcript difference alone does not show that the voice is wrong.',
    ...rows.flatMap((r,i)=>['','## '+(i+1)+'. '+r.title,'','- Language: '+r.item.language,'- Prompt: '+line(r.item.text),'- Expected: '+line(r.item.expected),
      ...r.voices.flatMap(v=>['- '+v.label+': '+v.missed+' of '+v.takes+' transcripts differ. '+v.verdict.label+'.','  - Transcripts: '+v.heard.map(h=>(h.value??'not scored')+' ×'+h.count).join(', '),
        ...(v.second?['  - '+secondText(v.second)]:[]),
        '  - Listeners: '+(v.answers.map(a=>line(a.value??'couldn’t tell')+' ×'+a.count).join(', ')||'none yet'),...v.warnings.map(w=>'  - Service warning on '+w.count+' of '+v.takes+' takes: '+line(w.text)),
        '  - Evidence: '+v.clips.map(c=>c.id.slice(0,8)).join(', ')]),...(r.fix?['- Suggested fix: '+r.fix.why+'. '+line(r.fix.text),'  - '+fixText(r.fix),...r.fix.others.map(o=>'  - Other wording tried: '+line(o.text)+' '+fixText(o))]:[])])].join('\n').replace(/\.\.$/gm,'.')+'\n';
}
