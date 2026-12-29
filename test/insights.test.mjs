import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {mkdtempSync,rmSync,readdirSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {exportShowcase} from '../export-showcase.mjs';
import {benchmark} from '../bench-server.mjs';
import {publicHandler} from '../portal.mjs';
import {metrics,publicReport,csv,quantile} from '../public/metrics.mjs';
import {settings} from '../server.mjs';
import {findings,verdict,report} from '../public/findings-core.mjs';
import {evaluate} from '../public/evaluate.mjs';
import {library} from '../public/dataset.mjs';
const config=settings({ENABLE_LIVE_API:'true',SARVAM_API_KEY:'mock'});
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function workspace(){
  const w=benchmark(config,async()=>({audio:'YXVkaW8=',transcript:'15000',ttsMs:200,sttMs:300}),{path:':memory:',env:{}});
  const p=w.preview({ids:['te-01'],profiles:['configured','baseline'],repetitions:1,concurrency:2});
  const b=w.start({id:p.id,confirm:true});for(let i=0;i<100&&b.state!=='finished';i++)await delay(2);
  assert.equal(b.state,'finished');return {w,b};
}
test('metric denominators, source privacy, latency and A/B random order mapping',async()=>{
  const {w,b}=await workspace();try{
    const ids=b.tasks.map(t=>t.id);
    const link=w.invite({kind:'listen',ids:ids.slice(0,1)});
    assert.deepEqual(w.sharing.read(link.token),{kind:'listen',report:undefined});
    w.sharing.answer(link.token,{value:null});assert.throws(()=>w.sharing.answer(link.token,{value:'1500'}));
    const a=w.invite({kind:'pair',ids});w.sharing.answer(a.token,{value:'A'});
    const [pref]=w.catalog().preferences;assert.equal(pref.ids[0],pref.value);
    const report=publicReport(b.tasks);assert.equal(report.overview.completed,2);assert.equal(report.overview.machine.total,2);assert.equal(report.overview.machine.hits,0);assert.equal(report.overview.listeners.total,0);
    assert.equal(report.overview.unclear.hits,1);assert.equal(report.overview.tts.median,200);
    assert.ok(!JSON.stringify(report).includes('15000'));assert.match(csv(report),/languages,te-IN,2/);
    assert.equal(quantile([1,2,3,4],.5),2.5);assert.equal(metrics([]).tts.median,null);
    const s=w.invite({kind:'report'});assert.deepEqual(w.sharing.read(s.token).report.overview,report.overview);
    w.reconcile({balance:10,reserve:8});const p=w.preview({ids:['te-01'],profiles:['configured'],concurrency:1,repetitions:1});assert.throws(()=>w.start({id:p.id,confirm:true}),/credit ceiling/);
    w.purge({id:b.id,confirm:true});assert.equal(w.clip(ids[0]),undefined);assert.throws(()=>w.sharing.read(s.token));assert.equal(w.catalog().preferences.length,0);
  }finally{w.close();}
});
test('public portal exposes only practice, sanitized reports and invited audio',async t=>{
  const {w,b}=await workspace();const server=createServer(publicHandler(()=>w.sharing));
  server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(()=>{server.close();server.closeAllConnections();w.close();});
  const base='http://127.0.0.1:'+server.address().port;
  for(const path of ['/api/bench','/insights','/.env','/api/run','/api/clip/'+b.tasks[0].id])assert.equal((await fetch(base+path)).status,404);
  for(const path of ['/demo','/?fbclid=abc','/shared/view?utm_source=x','/health?x=1'])assert.equal((await fetch(base+path)).status,200,path);
  assert.equal((await fetch(base+'/',{method:'HEAD'})).status,200);assert.equal((await fetch(base+'/api/bench?x=/demo')).status,404);
  assert.equal((await fetch(base+'/shared/open',{method:'POST',headers:{origin:'null','Content-Type':'application/json'},body:'{}'})).status,403);
  const {token}=w.invite({kind:'listen',ids:[b.tasks[0].id]});
  const post=(action,fields={},origin=base)=>fetch(base+'/shared/'+action,{method:'POST',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify({token,...fields})});
  assert.equal((await post('audio',{index:0},'https://invalid.example')).status,403);
  assert.equal((await post('audio',{index:0})).headers.get('content-type'),'audio/wav');
  assert.deepEqual(await (await post('open')).json(),{kind:'listen'});
  assert.equal((await post('answer',{value:'1500'})).status,200);assert.equal((await post('open')).status,404);
});
test('portal rate limit separates proxied clients and ignores untrusted or forged addresses',async t=>{
  const listen=async options=>{
    const server=createServer(publicHandler(()=>({read:()=>({kind:'listen'})}),options));
    server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>{server.close();server.closeAllConnections();});
    const base='http://127.0.0.1:'+server.address().port;
    return async forwarded=>{const r=await fetch(base+'/shared/open',{method:'POST',headers:{origin:base,'Content-Type':'application/json','X-Forwarded-For':forwarded},body:'{"token":"x"}'});await r.text();return r.status;};
  };
  const trusted=await listen({trustProxy:true}),direct=await listen();
  for(let i=0;i<120;i++){assert.equal(await trusted('198.51.100.'+i+', 203.0.113.1'),200);assert.equal(await direct('198.51.100.'+i),200);}
  assert.equal(await trusted('198.51.100.200, 203.0.113.1'),429);assert.equal(await trusted('203.0.113.2'),200);
  assert.equal(await direct('198.51.100.200'),429);
});
test('open invitations can be revoked and expired ones are deleted without losing preferences',async t=>{
  const {w,b}=await workspace();t.after(()=>w.close());
  const ids=b.tasks.map(t=>t.id),keep=w.invite({kind:'listen',ids:[ids[0]]}),drop=w.invite({kind:'listen',ids:[ids[1]]});
  const [row]=w.catalog().invitations.filter(r=>r.ids[0]===ids[1]);
  assert.ok(!JSON.stringify(w.catalog()).includes(drop.token));
  assert.throws(()=>w.sharing.read(row.id));
  w.revoke({id:row.id});assert.throws(()=>w.sharing.read(drop.token));assert.throws(()=>w.sharing.answer(drop.token,{value:'1500'}));
  assert.throws(()=>w.revoke({id:row.id}),/already used/);assert.throws(()=>w.revoke({}),/already used/);assert.equal(w.sharing.read(keep.token).kind,'listen');
  const pair=w.invite({kind:'pair',ids});w.sharing.answer(pair.token,{value:'equal'});
  assert.equal(w.catalog().invitations.length,1);
  t.mock.timers.enable({apis:['Date'],now:Date.now()+90000000});
  assert.equal(w.catalog().invitations.length,0);assert.equal(w.catalog().preferences.length,1);
});
const take=(id,profile,transcript,answers=[],extra={})=>{
  const item=library.find(c=>c.id===id),responses=answers.map(([token,value])=>({token,value}));
  return {id:id+profile+Math.random(),item,profile,state:'completed',transcript,responses,evaluation:evaluate(item,transcript,answers.map(a=>a[1])),...extra};
};
test('findings blame a side only when two different listeners agree',()=>{
  const label=answers=>verdict([take('te-b03','configured','000001942',answers)]);
  assert.equal(label([]).label,'Needs listeners');
  assert.equal(label([['a','000001942']]).settled,false);
  assert.equal(label([['a','000001942'],['b','000001942']]).side,'voice');
  assert.deepEqual([label([['a','0000001942'],['b','0000001942']]).side,label([['a','0000001942'],['b','0000001942']]).settled],['transcription',true]);
  assert.match(label([['a','0000001942'],['b','000001942']]).label,/disagree/);assert.match(label([['a',null]]).label,/unsure/);
  const same=verdict([take('te-b03','configured','000001942',[['a','000001942']]),take('te-b03','configured','000001942',[['a','000001942']])]);
  assert.equal(same.settled,false);
  assert.match(verdict([take('te-b03','baseline','0000001942',[['a','000001942']])]).label,/heard something else/);
});
test('findings rank repeated problems, name the difference and export neutral evidence',()=>{
  const warning={apiWarnings:['Audio could not be checked.']};
  const rows=findings([take('te-b17','baseline','5000'),take('te-b17','configured','105000'),take('te-b03','configured','000001942',[],warning),take('te-b03','configured','000001942'),
    take('te-b03','baseline','0000001942'),take('hi-b07','baseline','11:45 मिनट'),take('te-01','configured','1500')]);
  assert.deepEqual(rows.map(r=>r.item.id),['te-b03','hi-b07','te-b17']);assert.equal(rows[0].title,'Phone number: 1 digit missing');assert.equal(rows[1].title,'Time: AM or PM lost');assert.equal(rows[2].title,'Similar amount: transcript says 5000');
  assert.deepEqual(rows[0].voices.map(v=>[v.label,v.missed,v.takes]),[['Voice A',2,2],['Voice B',0,1]]);assert.equal(rows[0].voices[0].warnings[0].count,1);
  const text=report(rows);assert.match(text,/Voice A: 2 of 2 transcripts differ\. Needs listeners\./);assert.match(text,/Service warning on 1 of 2/);assert.ok(!/configured|baseline/.test(text));
  assert.deepEqual(findings([]),[]);
});
test('listening session gives each case once, in order, and records one anonymous listener',async()=>{
  const spoken={'te-b03':'000001942','te-b17':'105000','te-01':'1500'};
  const w=benchmark(config,async item=>({audio:'YXVkaW8=',transcript:spoken[item.id]}),{path:':memory:',env:{}});
  try{
    assert.throws(()=>w.invite({kind:'session',language:'te-IN'}),/No recordings/);
    const p=w.preview({ids:Object.keys(spoken),profiles:['configured','baseline'],repetitions:2,concurrency:2}),b=w.start({id:p.id,confirm:true});
    for(let i=0;i<200&&b.state!=='finished';i++)await delay(2);
    const heardBy=[];
    for(let n=0;n<2;n++){
      const {token}=w.invite({kind:'session',language:'te-IN'}),row=w.catalog().invitations[0];
      const items=row.ids.map(id=>b.tasks.find(t=>t.id===id));
      assert.deepEqual(items.map(t=>t.item.id).sort(),Object.keys(spoken).sort());heardBy.push(items.find(t=>t.item.id==='te-b03').profile);
      assert.deepEqual(Object.keys(w.sharing.read(token)).sort(),['index','kind','total','valueType']);
      assert.throws(()=>w.sharing.audio(token,1));assert.throws(()=>w.sharing.answer(token,{index:1,value:'1'}));
      for(let i=0;i<3;i++){assert.equal(w.sharing.read(token).index,i);assert.ok(w.sharing.audio(token,i));assert.equal(w.sharing.answer(token,{index:i,value:items[i].item.expected}).complete,i===2);assert.throws(()=>w.sharing.answer(token,{index:i,value:'1'}));}
      assert.throws(()=>w.sharing.read(token));
    }
    assert.deepEqual(heardBy.sort(),['baseline','configured']);
    assert.equal(b.tasks.flatMap(t=>t.responses).length,6);assert.equal(new Set(b.tasks.flatMap(t=>t.responses.map(r=>r.token))).size,2);assert.equal(w.catalog().preferences.length,0);
  }finally{w.close();}
});
test('public challenge hides answers until a visitor responds and exposes only published findings',async t=>{
  const w=benchmark(config,async(item,cfg)=>({audio:Buffer.from(cfg.speaker==='shubh'&&cfg.profile==='Baseline voice'?'right':'wrong').toString('base64'),transcript:cfg.profile==='Baseline voice'?'0000001942':'000001942'}),{path:':memory:',env:{}});
  const p=w.preview({ids:['te-b03','te-01'],profiles:['configured','baseline'],repetitions:1,concurrency:1}),b=w.start({id:p.id,confirm:true});for(let i=0;i<200&&b.state!=='finished';i++)await delay(2);
  const server=createServer(publicHandler(()=>w.sharing));server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>{server.close();server.closeAllConnections();w.close();});
  const base='http://127.0.0.1:'+server.address().port,post=(action,body={})=>fetch(base+'/shared/'+action,{method:'POST',headers:{origin:base,'Content-Type':'application/json'},body:JSON.stringify({token:'',...body})});
  assert.deepEqual(await (await post('challenges')).json(),[]);assert.equal((await post('challenge-audio',{id:'te-b03',index:0})).status,404);
  assert.throws(()=>w.publish({caseId:'te-b03'}),/Confirm/);assert.throws(()=>w.publish({caseId:'nope',confirm:true}),/Only findings/);
  w.publish({caseId:'te-b03',confirm:true});
  assert.deepEqual(await (await post('challenges')).json(),[{id:'te-b03',language:'te-IN',valueType:'digits'}]);
  assert.equal(await (await post('challenge-audio',{id:'te-b03',index:0})).text(),'wrong');assert.equal(await (await post('challenge-audio',{id:'te-b03',index:1})).text(),'right');
  for(const index of [2,-1,'0'])assert.notEqual((await post('challenge-audio',{id:'te-b03',index})).status,200);
  assert.equal((await post('challenge-answer',{id:'te-b03',value:' '})).status,404);
  const r=await (await post('challenge-answer',{id:'te-b03',value:'00000 1942'})).json();assert.equal(r.matched,false);assert.equal(r.expected,'0000001942');assert.deepEqual(r.visitors,{correct:0,other:1,unsure:0});
  await post('challenge-answer',{id:'te-b03',value:null});assert.deepEqual(w.catalog().showcase,[{id:'te-b03',correct:0,other:1,unsure:1}]);
  assert.equal(b.tasks.flatMap(t=>t.responses).length,0);
  w.purge({id:b.id,confirm:true});assert.deepEqual(w.catalog().showcase,[]);
});
test('showcase export publishes only the chosen finding and leaves the database untouched',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'vp-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const source=join(dir,'db.sqlite'),out=join(dir,'site'),w=benchmark(config,async item=>({audio:'YXVkaW8=',transcript:item.id==='te-b03'?'000001942':'5000'}),{path:source,env:{}});
  const p=w.preview({ids:['te-b03','te-b17'],profiles:['configured'],repetitions:1,concurrency:1}),b=w.start({id:p.id,confirm:true});for(let i=0;i<200&&b.state!=='finished';i++)await delay(2);
  assert.equal(exportShowcase(['te-b03'],{source,out}),1);
  const files=readdirSync(out,{recursive:true}).map(String),data=readFileSync(join(out,'challenges.json'),'utf8');
  assert.deepEqual(files.filter(f=>f.endsWith('.wav')).length,1);assert.ok(!files.some(f=>/sqlite|\.env/.test(f)));assert.ok(!data.includes('te-b17'));assert.ok(!data.includes(b.id));assert.equal(JSON.parse(data)[0].reveal.expected,'0000001942');
  assert.throws(()=>exportShowcase(['te-01'],{source,out}),/Only findings/);assert.deepEqual(w.catalog().showcase,[]);w.close();
});
