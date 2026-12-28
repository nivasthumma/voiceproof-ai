import {randomBytes,randomInt,createHash} from 'node:crypto';
import {publicReport} from './public/metrics.mjs';
import {missed,findings} from './public/findings-core.mjs';
import {evaluate} from './public/evaluate.mjs';
const hash=token=>createHash('sha256').update(token).digest('hex');
const reject=()=>{throw Object.assign(Error('Link unavailable or already used.'),{status:404});};
export function sharing(db,lookup,all,record){
  db.exec('CREATE TABLE IF NOT EXISTS invitations (key TEXT PRIMARY KEY,expires INTEGER NOT NULL,data TEXT NOT NULL,answer TEXT)');
  // Preferences live only in answered pair rows. Other expired rows are unused or already copied to their run.
  function prune(){db.prepare("DELETE FROM invitations WHERE expires<=? AND (answer IS NULL OR json_extract(data,'$.kind')<>'pair')").run(Date.now());}
  prune();
  db.exec('CREATE TABLE IF NOT EXISTS showcase (id TEXT PRIMARY KEY,data TEXT NOT NULL,correct INTEGER NOT NULL DEFAULT 0,other INTEGER NOT NULL DEFAULT 0,unsure INTEGER NOT NULL DEFAULT 0)');
  const card=id=>{const row=typeof id==='string'&&db.prepare('SELECT * FROM showcase WHERE id=?').get(id);return row?{...row,...JSON.parse(row.data)}:reject();};
  function load(token){
    if(typeof token!=='string'||!/^[a-f0-9]{48}$/.test(token))return reject();
    const row=db.prepare('SELECT * FROM invitations WHERE key=? AND expires>?').get(hash(token),Date.now());
    if(!row||row.answer!==null)return reject();
    return JSON.parse(row.data);
  }
  const shuffle=list=>{const a=[...list];for(let i=a.length-1;i>0;i--){const j=randomInt(i+1);[a[i],a[j]]=[a[j],a[i]];}return a;};
  // One take per case, so a listener is never primed by hearing the same value twice.
  function sessionIds(language){
    const tasks=all().filter(t=>t.state==='completed'&&t.hasAudio&&t.evaluation&&t.item.language===language);
    if(!tasks.length)throw Object.assign(Error('No recordings in this language yet.'),{status:400});
    const waiting=new Map();
    for(const r of db.prepare('SELECT data FROM invitations WHERE answer IS NULL').all()){const d=JSON.parse(r.data);if(d.kind==='session')for(const id of d.ids.slice(d.done))waiting.set(id,(waiting.get(id)||0)+1);}
    const load=t=>t.responses.length+(waiting.get(t.id)||0),sum=rows=>rows.reduce((n,t)=>n+load(t),0);
    const cases=new Map();for(const t of tasks){if(!cases.has(t.item.id))cases.set(t.item.id,[]);cases.get(t.item.id).push(t);}
    // Balance voices first, then prefer takes whose transcript was wrong, then the least heard take.
    const pick=rows=>{
      const voices=shuffle(['configured','baseline'].map(p=>rows.filter(t=>t.profile===p)).filter(v=>v.length)).sort((a,b)=>sum(a)-sum(b));
      return shuffle(voices[0]).sort((a,b)=>missed(b)-missed(a)||load(a)-load(b))[0].id;
    };
    const suspect=rows=>rows.some(t=>missed(t)||t.evaluation.votes.includes(false)),groups=shuffle(cases.values());
    const suspects=groups.filter(suspect).sort((a,b)=>b.filter(missed).length-a.filter(missed).length).slice(0,5);
    return shuffle([...suspects,...groups.filter(g=>!suspect(g)).slice(0,3)].map(pick));
  }
  return {
    invite({kind,ids=[],language}){
      if(kind==='session'){
        prune();const token=randomBytes(24).toString('hex');
        db.prepare('INSERT INTO invitations VALUES(?,?,?,NULL)').run(hash(token),Date.now()+172800000,JSON.stringify({kind,ids:sessionIds(language),done:0}));return {token};
      }
      if(!Array.isArray(ids)||!['listen','pair','report'].includes(kind)||ids.length!==({listen:1,pair:2,report:0})[kind])return reject();
      const tasks=ids.map(lookup);
      if(tasks.some(t=>!t?.hasAudio)||new Set(ids).size!==ids.length)return reject();
      if(kind==='pair'&&(tasks[0].item.text!==tasks[1].item.text||tasks[0].item.language!==tasks[1].item.language))throw Object.assign(Error('Select two recordings of the same prompt and language.'),{status:400});
      if(kind==='pair'&&randomInt(2))ids=[ids[1],ids[0]];
      prune();
      const token=randomBytes(24).toString('hex');
      const payload={kind,ids,report:kind==='report'?publicReport(all()):undefined};
      db.prepare('INSERT INTO invitations VALUES(?,?,?,NULL)').run(hash(token),Date.now()+86400000,JSON.stringify(payload));return {token};
    },
    // Published findings are public. Everything else in the workspace stays private.
    publish({caseId,confirm}){
      const bad=message=>{throw Object.assign(Error(message),{status:400});};
      if(confirm!==true)bad('Confirm publishing first.');
      const row=findings(all()).find(r=>r.item.id===caseId);if(!row)bad('Only findings can be published.');
      const takes=all().filter(t=>t.item.id===caseId&&t.item.text===row.item.text&&t.hasAudio&&t.evaluation);
      const wrong=['configured','baseline'].map(p=>takes.filter(t=>t.profile===p&&missed(t)).sort((a,b)=>(b.second?.matched===false)-(a.second?.matched===false))[0]).find(Boolean);
      if(!wrong)bad('This finding has no recording whose transcript differs.');
      const right=takes.find(t=>t.profile!==wrong.profile&&t.evaluation.matched&&t.second?.matched!==false);
      db.prepare('INSERT INTO showcase(id,data) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').run(caseId,JSON.stringify({clips:[wrong.id,...(right?[right.id]:[])]}));
      return {published:true};
    },
    unpublish({caseId}){db.prepare('DELETE FROM showcase WHERE id=?').run(String(caseId));return {published:false};},
    withdraw(ids){for(const r of db.prepare('SELECT id,data FROM showcase').all())if(JSON.parse(r.data).clips.some(id=>ids.has(id)))db.prepare('DELETE FROM showcase WHERE id=?').run(r.id);},
    published(){return db.prepare('SELECT id,correct,other,unsure FROM showcase ORDER BY rowid').all().map(r=>({...r}));},
    // The list never reveals the prompt or expected value.
    challenges(){return db.prepare('SELECT id,data FROM showcase ORDER BY rowid').all().map(r=>{const t=lookup(JSON.parse(r.data).clips[0]);return t&&{id:r.id,language:t.item.language,valueType:t.item.valueType};}).filter(Boolean);},
    challengeAudio(id,index){const {clips}=card(id);if(!clips[index])return reject();return db.prepare('SELECT data FROM clips WHERE id=?').get(clips[index])?.data??reject();},
    challengeAnswer(id,value){
      const {clips}=card(id),t=lookup(clips[0]);
      if(!t||value!==null&&(typeof value!=='string'||!value.trim()||value.length>150))return reject();
      const vote=value===null?null:evaluate(t.item,t.transcript,[value]).votes[0];
      db.prepare('UPDATE showcase SET '+(vote===true?'correct=correct+1':vote===false?'other=other+1':'unsure=unsure+1')+' WHERE id=?').run(id);
      const row=findings(all()).find(r=>r.item.id===id),{correct,other,unsure}=card(id);
      const voices=(row?.voices||[]).map(v=>({label:v.label,takes:v.takes,missed:v.missed,verdict:v.verdict.label}));
      return {prompt:t.item.text,expected:t.item.expected,matched:vote,transcript:t.transcript,verbatim:t.second?.verbatim??null,voice:t.profile==='configured'?'Voice A':'Voice B',
        comparison:clips.length>1,voices,visitors:{correct,other,unsure},fix:row?.fix?.takes?row.fix:null};
    },
    pending(){
      prune();
      return db.prepare('SELECT key,expires,data FROM invitations WHERE answer IS NULL ORDER BY expires').all().map(r=>{const {kind,ids,done}=JSON.parse(r.data);return {id:r.key,kind,ids,done,expires:r.expires};});
    },
    revoke({id}){
      if(typeof id!=='string'||!db.prepare('DELETE FROM invitations WHERE key=? AND answer IS NULL').run(id).changes)throw Object.assign(Error('This link was already used, expired or revoked.'),{status:404});
      return {revoked:true};
    },
    read(token){const {kind,report,ids,done}=load(token);
      if(kind==='session')return {kind,total:ids.length,index:done,valueType:lookup(ids[done])?.item.valueType};
      return {kind,report};},
    audio(token,index){const {kind,ids,done}=load(token);if(!ids[index]||kind==='session'&&index!==done)return reject();return db.prepare('SELECT data FROM clips WHERE id=?').get(ids[index])?.data;},
    answer(token,{value,rating,replays,durationMs,index}){
      const payload=load(token),{kind,ids}=payload;
      if(kind==='session'&&index!==payload.done)return reject();
      if(kind==='report'||kind==='pair'&&!['A','B','equal','neither'].includes(value)||['listen','session'].includes(kind)&&value!==null&&(typeof value!=='string'||!value.trim()||value.length>150))return reject();
      if(rating!=null&&(!Number.isInteger(rating)||rating<1||rating>5))return reject();
      const answer={value:kind==='pair'&&['A','B'].includes(value)?ids[value==='A'?0:1]:value,rating:rating??null,
        replays:Number.isSafeInteger(replays)&&replays>=0?replays:null,durationMs:Number.isSafeInteger(durationMs)&&durationMs>=0?durationMs:null};
      if(kind==='session'){
        const next=payload.done+1,complete=next===ids.length;
        db.exec('BEGIN IMMEDIATE');
        try{
          db.prepare('UPDATE invitations SET data=?,answer=? WHERE key=?').run(JSON.stringify({...payload,done:next}),complete?JSON.stringify({complete}):null,hash(token));
          record(ids[payload.done],answer,hash(token));db.exec('COMMIT');
        }catch(e){db.exec('ROLLBACK');throw e;}
        return {saved:true,complete};
      }
      db.exec('BEGIN IMMEDIATE');
      try{
        const r=db.prepare('UPDATE invitations SET answer=? WHERE key=? AND answer IS NULL').run(JSON.stringify(answer),hash(token));
        if(!r.changes)return reject();
        if(kind==='listen')record(ids[0],answer,hash(token));
        db.exec('COMMIT');
      }catch(e){db.exec('ROLLBACK');throw e;}
      return {saved:true};
    },
    preferences(){return db.prepare('SELECT data,answer FROM invitations WHERE answer IS NOT NULL').all().map(r=>({...JSON.parse(r.data),...JSON.parse(r.answer)})).filter(r=>r.kind==='pair').map(({ids,value})=>({ids,value}));}
  };
}
