import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {benchmark} from '../bench-server.mjs';
import {publicHandler} from '../portal.mjs';
import {metrics,publicReport,csv,quantile} from '../public/metrics.mjs';
import {settings} from '../server.mjs';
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
  assert.equal((await fetch(base+'/demo')).status,200);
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
