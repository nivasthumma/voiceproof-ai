import {sharing} from './sharing.mjs';
import {DatabaseSync} from 'node:sqlite';
import {mkdirSync} from 'node:fs';
import {randomUUID,createHash} from 'node:crypto';
import {library,importCases} from './public/dataset.mjs';
import {evaluate,normalize} from './public/evaluate.mjs';
import {suggestFix,fixId} from './public/fixes.mjs';
import {detect} from './public/message.mjs';

const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status});};
const bounded=(value,max)=>Number.isInteger(value)&&value>=1&&value<=max;
const configuredLimit=(value,fallback,cap)=>bounded(Number(value),cap)?Number(value):fallback;
export function benchmark(config,perform,{path,env=process.env,relisten,write}={}){
  if(!path){mkdirSync(new URL('./local/',import.meta.url),{recursive:true});path=new URL('./local/benchmark.sqlite',import.meta.url);}
  const db=new DatabaseSync(path);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA secure_delete=ON;
    CREATE TABLE IF NOT EXISTS batches(id TEXT PRIMARY KEY,data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS clips(id TEXT PRIMARY KEY,data BLOB NOT NULL);
    CREATE TABLE IF NOT EXISTS imports(id TEXT PRIMARY KEY,data TEXT NOT NULL);`);
  const batches=new Map(db.prepare('SELECT data FROM batches ORDER BY rowid DESC').all().map(r=>{const b=JSON.parse(r.data);return [b.id,b];}));
  const cases=[...library,...db.prepare('SELECT data FROM imports').all().map(r=>JSON.parse(r.data))];
  db.exec('CREATE TABLE IF NOT EXISTS preferences (id INTEGER PRIMARY KEY, data TEXT NOT NULL)');
  const all=()=>[...batches.values()].flatMap(b=>b.tasks);
  const ledger=()=>JSON.parse(db.prepare('SELECT data FROM preferences WHERE id=1').get()?.data||'null');
  db.exec('CREATE TABLE IF NOT EXISTS lab_runs (id INTEGER PRIMARY KEY, created TEXT NOT NULL, credits REAL)');
  const invitations=sharing(db,id=>all().find(t=>t.id===id),all,(id,answer,token)=>{
    const b=[...batches.values()].find(b=>b.tasks.some(t=>t.id===id));
    const t=b.tasks.find(t=>t.id===id);
    t.responses.push({...answer,token});t.evaluation=evaluate(t.item,t.transcript,t.responses.map(r=>r.value));save(b);
  });
  const workers=new Map(), previews=new Map();
  const save=b=>db.prepare('INSERT OR REPLACE INTO batches VALUES (?,?)').run(b.id,JSON.stringify(b));
  for(const b of batches.values()){
    if(['running','paused'].includes(b.state)){
      b.state='interrupted';
      for(const t of b.tasks)if(['queued','running'].includes(t.state))t.state='interrupted';
      save(b);
    }
  }
  // Batches and Speech Lab requests draw on the same limits. Runs made without a ceiling count at the current one.
  function held(since,cap){
    const lab=db.prepare('SELECT credits,1 AS count FROM lab_runs WHERE created>=?').all(since);
    const queued=[...batches.values()].filter(b=>b.created>=since).map(b=>({credits:b.reservedCredits,count:b.originalCount??b.tasks.length}));
    return [...lab,...queued].reduce((sum,r)=>sum+(r.credits??r.count*cap),0);
  }
  function admit(count){
    const account=ledger(),limited=Boolean(env.DAILY_CREDIT_LIMIT);
    if(!account&&!limited)return null;
    const cap=Number(env.CREDITS_PER_RUN_CAP);
    if(!Number.isFinite(cap)||cap<=0)fail('Set a verified per-run credit ceiling (CREDITS_PER_RUN_CAP) before using a daily limit or reserve.');
    if(account&&account.balance-held(account.date,cap)-count*cap<account.reserve)fail('This request would reach the demo reserve.');
    if(limited){
      const limit=Number(env.DAILY_CREDIT_LIMIT);
      if(!Number.isFinite(limit)||limit<=0)fail('Set a valid daily credit limit.');
      if(held(new Date().toISOString().slice(0,10),cap)+count*cap>limit)fail('Daily credit reservation limit exceeded.');
    }
    return count*cap;
  }
  const maxSize=configuredLimit(env.MAX_BATCH_SIZE,25,100),maxConcurrency=configuredLimit(env.MAX_CONCURRENCY,2,8);
  // Evaluations derive from stored transcripts and answers, so scorer fixes apply to earlier runs on restart.
  for(const b of batches.values()){
    let changed=false;
    for(const t of b.tasks)if(t.evaluation){
      if(t.second){const again=evaluate(t.item,t.second.verbatim);if(again.matched!==t.second.matched||again.machine.value!==t.second.value){Object.assign(t.second,{matched:again.matched,value:again.machine.value});changed=true;}}
      const next=evaluate(t.item,t.transcript,t.responses.map(r=>r.value));
      if(JSON.stringify(next)!==JSON.stringify(t.evaluation)){t.evaluation=next;changed=true;}
    }
    if(changed)save(b);
  }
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
        t.ttsMs=result.ttsMs;t.sttMs=result.sttMs;t.hasAudio=true;t.transcript=result.transcript;t.warning=result.warning;if(result.apiWarnings)t.apiWarnings=result.apiWarnings;t.state='completed';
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
  function remember(row){db.prepare('INSERT INTO imports VALUES (?,?)').run(row.id,JSON.stringify(row));cases.push(row);}
  let checking=false,writing=false;
  const get=id=>batches.get(id)||fail('Unknown batch.',404);
  return {
    sharing:invitations,
    invite(body){return invitations.invite(body);},
    revoke(body){return invitations.revoke(body);},
    publish(body){return invitations.publish(body);},
    unpublish(body){return invitations.unpublish(body);},
    async draft({industry,language,confirm}){
      if(!config.live||!config.key||!write)fail('Live requests are disabled.',403);
      if(confirm!==true)fail('Confirm the request first.');
      if(!['bank','clinic','delivery','utility','travel'].includes(industry)||!library.some(c=>c.language===language))fail('Choose a business and a language.');
      if(writing)fail('Messages are already being written.',409);
      this.reserveLab();writing=true;
      try{const result=await write({industry,language});if(result.error)fail(result.error,502);return result;}finally{writing=false;}
    },
    checkMessage({text,language,profile='configured',confirm}){
      if(!config.live||!config.key)fail('Live requests are disabled.',403);
      if(confirm!==true)fail('Confirm the check first.');
      if(typeof text!=='string'||!text.trim()||text.length>500||!library.some(c=>c.language===language))fail('Enter a message of up to 500 characters and choose a language.');
      text=text.trim();const details=detect(text);
      if(!details.length)fail('No amount, number, date or time was found in this message.');
      const id='msg-'+createHash('sha256').update(language+'|'+text).digest('hex').slice(0,12);
      if(!cases.some(c=>c.id===id))remember({id,language,label:library.find(c=>c.language===language).label,text,expected:details.map(d=>d.value).join(' · '),details,category:'message',valueType:'message',acceptedVariants:[],scriptType:'mixed',difficulty:'moderate',risk:'high',datasetVersion:'message',validation:'User provided'});
      return this.start({id:this.preview({ids:[id],profiles:[profile],repetitions:3,concurrency:1}).id,confirm});
    },
    testFix({caseId,confirm,profile='configured'}){
      if(!config.live||!config.key)fail('Live requests are disabled.',403);
      if(confirm!==true)fail('Confirm the test first.');
      const item=cases.find(c=>c.id===caseId),fix=item&&suggestFix(item);
      if(!fix)fail('No suggested fix for this case.');
      // Findings with the same value share one fix. A reworded suggestion gets its own ID so earlier takes keep their text.
      const known=cases.find(c=>c.language===item.language&&c.text===fix.text);
      let id=known?.id??fixId(item.id);
      for(let n=2;!known&&cases.some(c=>c.id===id);n++)id=fixId(item.id+'-'+n);
      if(!known&&item.details)remember({...item,id,text:fix.text});
      else if(!known)this.import({format:'json',text:JSON.stringify([{...item,id,text:fix.text,validation:'Suggested fix, requires native-speaker validation'}])});
      return this.start({id:this.preview({ids:[id],profiles:[profile],repetitions:3,concurrency:1}).id,confirm});
    },
    reserveLab(){
      const credits=admit(1);
      db.prepare('INSERT INTO lab_runs(created,credits) VALUES(?,?)').run(new Date().toISOString(),credits);
    },
    purge({id,confirm}){
      const b=get(id);
      if(confirm!==true||workers.has(id))fail('Confirm deletion after the batch has stopped.');
      const ids=new Set(b.tasks.map(t=>t.id));
      // A pasted message can hold personal details, so its text goes once no other batch uses it.
      const used=new Set([...batches.values()].filter(x=>x.id!==id).flatMap(x=>x.tasks.map(t=>t.item.id)));
      const forget=new Set(b.tasks.filter(t=>t.item.category==='message'&&!used.has(t.item.id)).map(t=>t.item.id));
      const kept={...b,state:'deleted',tasks:[],originalCount:b.originalCount??b.tasks.length};
      db.exec('BEGIN IMMEDIATE');
      try{
        for(const taskId of ids)db.prepare('DELETE FROM clips WHERE id=?').run(taskId);
        for(const row of db.prepare('SELECT key,data FROM invitations').all()){
          const invitation=JSON.parse(row.data);
          if(invitation.kind==='report'||invitation.ids.some(id=>ids.has(id)))db.prepare('DELETE FROM invitations WHERE key=?').run(row.key);
        }
        for(const caseId of forget)db.prepare('DELETE FROM imports WHERE id=?').run(caseId);
        invitations.withdraw(ids);
        save(kept);db.exec('COMMIT');batches.set(id,kept);previews.clear();
        for(let i=cases.length-1;i>=0;i--)if(forget.has(cases[i].id))cases.splice(i,1);
      }catch(e){db.exec('ROLLBACK');throw e;}
      // Deleted rows can otherwise remain readable in the write-ahead log.
      try{db.exec('PRAGMA wal_checkpoint(TRUNCATE)');}catch{}
      return {deleted:true};
    },
    reconcile({balance,reserve}){
      if(![balance,reserve].every(v=>Number.isFinite(v)&&v>=0)||reserve>balance)fail('Enter a valid balance and reserve.');
      const record={balance,reserve,date:new Date().toISOString()};
      db.prepare('INSERT OR REPLACE INTO preferences VALUES(1,?)').run(JSON.stringify(record));
      return record;
    },
    close(){db.close();},
    catalog(){const account=ledger();return {invitations:invitations.pending(),showcase:invitations.published(),labRuns:db.prepare('SELECT count(*) AS n FROM lab_runs').get().n,heldCredits:account?held(account.date,Number(env.CREDITS_PER_RUN_CAP)||0):null,reviewOrigin:env.PUBLIC_ORIGIN||null,account,preferences:invitations.preferences(),cases,maxSize,maxConcurrency,live:Boolean(config.live&&config.key),batches:[...batches.values()].sort((a,b)=>b.created.localeCompare(a.created))};},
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
      const reservedCredits=admit(tasks.length);
      previews.delete(body.id);
      const b={id:body.id,created:new Date().toISOString(),state:'running',concurrency:p.concurrency,reservedCredits,estimate:estimate(tasks),tasks};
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
    async recheck({caseId,confirm}){
      if(!config.live||!config.key||!relisten)fail('Live requests are disabled.',403);
      if(confirm!==true||typeof caseId!=='string')fail('Confirm the check first.');
      if(checking||workers.size)fail('Wait for the current work to finish.',409);
      const queue=[...batches.values()].flatMap(b=>b.tasks.filter(t=>t.item.id===caseId&&t.state==='completed'&&t.hasAudio&&!t.second).map(t=>[b,t])).slice(0,maxSize);
      if(!queue.length)fail('Every take of this case is already checked.');
      checking=true;let checked=0,failed=0,stopped;
      try{
        for(const [b,t] of queue){
          // Stop on the first problem so a limit or outage cannot burn through the remaining takes.
          try{this.reserveLab();}catch(e){stopped=e.status?e.message:'Local storage unavailable.';break;}
          const clip=db.prepare('SELECT data FROM clips WHERE id=?').get(t.id)?.data;
          const result=clip?await relisten(t.item,clip):{error:'Recording unavailable.'};
          if(result.error){failed++;stopped=result.error;break;}
          if(batches.get(b.id)!==b)continue;
          const again=evaluate(t.item,result.verbatim);
          t.second={verbatim:result.verbatim,prism:result.prism,matched:again.matched,value:again.machine.value,date:new Date().toISOString()};save(b);checked++;
        }
      }finally{checking=false;}
      return {checked,failed,stopped};
    },
    clip(id){return db.prepare('SELECT data FROM clips WHERE id=?').get(id)?.data;}
  };
}

