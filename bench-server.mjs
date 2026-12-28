import {DatabaseSync} from 'node:sqlite';
import {mkdirSync} from 'node:fs';
import {randomUUID,createHash} from 'node:crypto';
import {library,importCases} from './public/dataset.mjs';
import {evaluate,normalize} from './public/evaluate.mjs';

const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status});};
const bounded=(value,max)=>Number.isInteger(value)&&value>=1&&value<=max;
const configuredLimit=(value,fallback,cap)=>bounded(Number(value),cap)?Number(value):fallback;
export function benchmark(config,perform,{path,env=process.env}={}){
  if(!path){mkdirSync(new URL('./local/',import.meta.url),{recursive:true});path=new URL('./local/benchmark.sqlite',import.meta.url);}
  const db=new DatabaseSync(path);
  db.exec(`PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS batches(id TEXT PRIMARY KEY,data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS clips(id TEXT PRIMARY KEY,data BLOB NOT NULL);
    CREATE TABLE IF NOT EXISTS imports(id TEXT PRIMARY KEY,data TEXT NOT NULL);`);
  const batches=new Map(db.prepare('SELECT data FROM batches ORDER BY rowid DESC').all().map(r=>{const b=JSON.parse(r.data);return [b.id,b];}));
  const cases=[...library,...db.prepare('SELECT data FROM imports').all().map(r=>JSON.parse(r.data))];
  const workers=new Map(), previews=new Map();
  const save=b=>db.prepare('INSERT OR REPLACE INTO batches VALUES (?,?)').run(b.id,JSON.stringify(b));
  for(const b of batches.values()){
    if(['running','paused'].includes(b.state)){
      b.state='interrupted';
      for(const t of b.tasks)if(['queued','running'].includes(t.state))t.state='interrupted';
      save(b);
    }
  }
  const maxSize=configuredLimit(env.MAX_BATCH_SIZE,25,100),maxConcurrency=configuredLimit(env.MAX_CONCURRENCY,2,8);
  function estimate(tasks){
    return {generations:tasks.length,transcriptions:tasks.length,characters:tasks.reduce((n,t)=>n+t.item.text.length,0),pricing:'Pricing requires verification'};
  }
  function prepare(body){
    if(body.retry){
      const old=get(body.retry);
      const failed=old.tasks.filter(t=>t.state==='failed');
      if(!failed.length||failed.length>maxSize||!bounded(body.concurrency,maxConcurrency))fail('No eligible failures or invalid concurrency.');
      return failed.map(t=>({...prepare({ids:[t.item.id],profiles:[t.profile],repetitions:1,concurrency:1})[0],rep:t.rep,retryOf:t.id}));
    }
    const {ids,repetitions,concurrency,profiles}=body;
    if(!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length||!bounded(repetitions,maxSize)||
      !bounded(concurrency,maxConcurrency)||!Array.isArray(profiles)||!profiles.length||new Set(profiles).size!==profiles.length||
      profiles.some(v=>!['configured','baseline'].includes(v))||ids.length*repetitions*profiles.length>maxSize)fail('Invalid selection or batch limit exceeded.');
    const tasks=[];
    for(const id of ids){
      const item=cases.find(c=>c.id===id);if(!item)fail('Unknown case.');
      for(const profile of profiles)for(let rep=1;rep<=repetitions;rep++){
        const fingerprint=createHash('sha256').update(JSON.stringify([item.text,item.language,profile,profile==='configured'?config.model:'bulbul:v3',profile==='configured'?config.speaker:'shubh',config.stt])).digest('hex');
        tasks.push({id:randomUUID(),item,profile,rep,fingerprint,state:'queued',responses:[],annotations:[]});
      }
    }
    return tasks;
  }
  function pump(b){
    const active=workers.get(b.id);
    if(!active)return;
    while(b.state==='running'&&active.size<b.concurrency){
      const t=b.tasks.find(t=>t.state==='queued');if(!t)break;
      const ctrl=new AbortController();active.set(t.id,ctrl);t.state='running';save(b);
      const cfg=t.profile==='baseline'?{...config,model:'bulbul:v3',speaker:'shubh',profile:'Baseline voice'}:config;
      const started=Date.now();
      Promise.resolve().then(()=>perform(t.item,cfg,ctrl.signal)).then(result=>{
        if(ctrl.signal.aborted)return;
        if(result.error){t.state='failed';t.error=result.error;return;}
        const bytes=Buffer.from(result.audio,'base64');
        db.prepare('INSERT INTO clips VALUES (?,?)').run(t.id,bytes);
        t.hasAudio=true;t.transcript=result.transcript;t.warning=result.warning;t.state='completed';
        t.evaluation=evaluate(t.item,t.transcript);
      }).catch(()=>{t.state='failed';t.error='Run failed. Check local storage and service availability.';}).finally(()=>{
        if(ctrl.signal.aborted)t.state='cancelled';
        t.elapsedMs=Date.now()-started;active.delete(t.id);save(b);pump(b);
      });
    }
    if(!active.size&&!b.tasks.some(t=>t.state==='queued')){
      if(b.state==='running'||b.state==='paused')b.state='finished';
      workers.delete(b.id);save(b);
    }
  }
  const get=id=>batches.get(id)||fail('Unknown batch.',404);
  return {
    close(){db.close();},
    catalog(){return {cases,maxSize,maxConcurrency,live:Boolean(config.live&&config.key),batches:[...batches.values()].sort((a,b)=>b.created.localeCompare(a.created))};},
    import(body){
      if(typeof body.text!=='string'||!['json','csv'].includes(body.format))fail('Expected JSON or CSV.');
      let rows;try{rows=importCases(body.text,body.format,cases);}catch(e){fail(e.message);}
      if(rows.some(r=>normalize(r.expected,r.valueType).state!=='ok'))fail('Expected values must be canonical and unambiguous.');
      db.exec('BEGIN');try{for(const row of rows)db.prepare('INSERT INTO imports VALUES (?,?)').run(row.id,JSON.stringify(row));db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}
      cases.push(...rows);return {count:rows.length};
    },
    preview(body){
      const tasks=prepare(body),id=randomUUID();
      for(const [key,p] of previews)if(p.expires<Date.now())previews.delete(key);
      if(previews.size>=100)previews.delete(previews.keys().next().value);
      previews.set(id,{tasks,concurrency:body.concurrency,expires:Date.now()+600000});
      return {...estimate(tasks),id};
    },
    start(body){
      if(!config.live||!config.key)fail('Live requests are disabled.',403);
      if(body.confirm!==true||typeof body.id!=='string'||!/^[a-f\d-]{36}$/.test(body.id))fail('Confirm a preview first.');
      if(batches.has(body.id))return get(body.id);
      if(workers.size)fail('Another batch is active.',409);
      const p=previews.get(body.id);
      if(!p||p.expires<Date.now())fail('Preview expired. Estimate again.');
      const tasks=p.tasks;
      if(env.DAILY_CREDIT_LIMIT){
        const limit=Number(env.DAILY_CREDIT_LIMIT), ceiling=Number(env.CREDITS_PER_RUN_CAP);
        if(!(limit>0 && Number.isFinite(limit) && ceiling>0 && Number.isFinite(ceiling)))fail('Set a verified per-run credit ceiling before using a daily limit.');
        const day=new Date().toISOString().slice(0,10);
        const reserved=[...batches.values()].filter(b=>b.created.startsWith(day)).reduce((sum,b)=>sum+(b.reservedCredits??b.tasks.length*ceiling),0);
        if(reserved+tasks.length*ceiling>limit)fail('Daily batch credit reservation limit exceeded.');
      }
      previews.delete(body.id);
      const b={id:body.id,created:new Date().toISOString(),state:'running',concurrency:p.concurrency,reservedCredits:env.DAILY_CREDIT_LIMIT?tasks.length*Number(env.CREDITS_PER_RUN_CAP):null,estimate:estimate(tasks),tasks};
      batches.set(b.id,b);save(b);workers.set(b.id,new Map());pump(b);return b;
    },
    control({id,action}){
      const b=get(id);
      if(action==='pause'&&b.state==='running')b.state='paused';
      else if(action==='resume'&&b.state==='paused')b.state='running';
      else if(action==='cancel'&&['paused','running'].includes(b.state)){b.state='cancelled';for(const t of b.tasks)if(t.state==='queued')t.state='cancelled';for(const c of workers.get(id).values())c.abort();}
      else fail('Action unavailable for this batch.',409);
      save(b);pump(b);return b;
    },
    evidence({id,taskId,action,value,token}){
      const b=get(id),t=b.tasks.find(t=>t.id===taskId);
      if(!t?.hasAudio)fail('Recording unavailable.');
      if(action==='response'){
        if(typeof token!=='string'||!/^[a-f\d-]{36}$/.test(token)||t.responses.some(r=>r.token===token))fail('Invalid or duplicate response.');
        if(value!==null&&(typeof value!=='string'||!value.trim()||value.length>150))fail('Invalid response.');
        t.responses.push({token,value});t.evaluation=evaluate(t.item,t.transcript,t.responses.map(r=>r.value));
      }else if(action==='annotate'&&['Unreviewed','Reproduced','Pending investigation','Human verified','Dismissed'].includes(value))t.annotations.push({value,date:new Date().toISOString()});
      else fail('Invalid evidence update.');
      save(b);return t;
    },
    clip(id){return db.prepare('SELECT data FROM clips WHERE id=?').get(id)?.data;}
  };
}

