import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {DatabaseSync} from 'node:sqlite';
import {benchmark} from '../bench-server.mjs';
import {makeServer,relisten,run,settings} from '../server.mjs';
import {library,validateCase,types,fields,importCases} from '../public/dataset.mjs';
import {normalize,evaluate} from '../public/evaluate.mjs';
import {suggestFix} from '../public/fixes.mjs';
import {findings,report} from '../public/findings-core.mjs';

const cfg=settings({ENABLE_LIVE_API:'true',SARVAM_API_KEY:'mock'});
const pick={ids:['te-01','te-02'],profiles:['configured'],repetitions:1,concurrency:1};
const start=(w,opts=pick)=>w.start({id:w.preview(opts).id,confirm:true});
const wait=async fn=>{for(let i=0;i<200;i++){if(fn())return;await new Promise(r=>setTimeout(r,5));}assert.fail('Timed out waiting for queue');};
test('versioned dataset and transactional import validation',()=>{
  assert.ok(library.length>=100);assert.equal(new Set(library.map(c=>c.id)).size,library.length);
  assert.equal(new Set(library.map(c=>c.category)).size,Object.keys(types).length);
  for(const c of library){validateCase(c);assert.equal(normalize(c.expected,c.valueType).state,'ok',c.id);}
  const c={...library[0],id:'import-test',text:'Example "bill", ₹1,500.'};
  const cell=v=>'"'+String(v).replaceAll('"','""')+'"';
  const csv=fields.join(',')+'\n'+fields.map(k=>cell(k==='acceptedVariants'?'[]':c[k])).join(',');
  assert.deepEqual(importCases(csv,'csv'),[c]);assert.throws(()=>importCases(JSON.stringify([c,c]),'json'),/Duplicate/);
});
test('numeric and categorical normalization preserves meaningful differences',()=>{
  for(const [x,type,value] of [['₹१,०५,०५०.७५','currency','105050.75'],['double zero seven four zero one','digits','007401'],['11:45 PM','time','23:45'],['12:00 AM','time','00:00'],['27/12/2026','date','2026-12-27'],['0.05%','percent','0.05'],['1.25 litres','measure','1250 ml'],['2.5 kg','measure','2500 g']])assert.equal(normalize(x,type).value,value);
  for(const [x,type] of [['03/04/2027','date'],['31/02/2027','date'],['-0.5%','percent'],['3 yards','measure'],['1,5','currency']])assert.equal(normalize(x,type).value,null);
  const c=library[0];assert.equal(evaluate(c,'15000',['1500']).status,'Transcript discrepancy');assert.equal(evaluate(c,'1500',['1500','15000']).status,'Multiple listeners disagree');assert.equal(evaluate(c,null).status,'Transcription unavailable');
});
test('a perfect transcript matches every library case',()=>{
  for(const c of library)assert.equal(evaluate(c,c.text).matched,true,c.id);
});
test('names are located by prompt context and misheard names stay discrepancies',()=>{
  const c=library.find(c=>c.id==='en-b13');
  const check=(text,matched,value)=>{const e=evaluate(c,text);assert.equal(e.matched,matched,text);assert.equal(e.machine.value,value,text);};
  check('Nila Gate.',true,'nila gate');check('Read the following detail, fictional stop, Nila Gate.',true,'nila gate');
  check('Read the following detail, fictional stop, Neela Gate.',false,'neela gate');check('Neela Gate',false,'neela gate');
  check('Fictional stop: Nila Gate Road',false,'nila gate road');
  check('Something else entirely was said',null,null);check('Fictional stop: నీలా గేట్',null,null);check('Fictional stop',false,'fictional stop');
  assert.equal(evaluate(c,null).status,'Transcription unavailable');
  const middle={...c,text:'Your stop is Nila Gate on Friday.'};
  assert.equal(evaluate(middle,'Your stop is Nila Gate on Friday').matched,true);assert.equal(evaluate(middle,'Your stop is Mila Gate on Friday').machine.value,'mila gate');
});
test('declared day-first dates are scored while undeclared dates stay ambiguous',()=>{
  const c=library.find(c=>c.id==='en-b05');
  assert.equal(evaluate(c,'03/04/2027',['03/04/2027']).status,'All values agree');
  assert.equal(evaluate(c,'04/03/2027').matched,false);
  assert.equal(evaluate({...c,text:'Appointment: 03/04/2027.'},'03/04/2027').machine.state,'ambiguous');
});
test('queue enforces limits, preview, idempotency, pause, cancellation and credit ceiling',async()=>{
  const pending=[];const w=benchmark(cfg,(_i,_c,signal)=>new Promise(resolve=>{pending.push(resolve);signal.addEventListener('abort',()=>resolve({error:'Cancelled'}));}),{path:':memory:',env:{DAILY_CREDIT_LIMIT:'2',CREDITS_PER_RUN_CAP:'1'}});
  assert.throws(()=>w.preview({...pick,repetitions:100}));
  assert.throws(()=>w.start({id:randomUUID(),confirm:true}),/expired/);
  const b=start(w);assert.equal(w.start({id:b.id,confirm:true}),b);
  await wait(()=>pending.length===1);w.control({id:b.id,action:'pause'});pending[0]({error:'mock failure'});
  await wait(()=>b.tasks[0].state==='failed');assert.equal(b.tasks[1].state,'queued');
  w.control({id:b.id,action:'resume'});await wait(()=>pending.length===2);w.control({id:b.id,action:'cancel'});
  await wait(()=>b.tasks[1].state==='cancelled');await new Promise(r=>setTimeout(r,1));
  assert.equal(w.preview({retry:b.id,concurrency:1}).generations,1);assert.throws(()=>start(w),/credit/);w.close();
});
test('SQLite preserves audio, annotations and independent answers across reopen',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'vp-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const opts={path:join(dir,'evidence.sqlite'),env:{}};
  const mock=async()=>({audio:Buffer.from('mock audio fixture').toString('base64'),transcript:'15000'});
  let w=benchmark(cfg,mock,opts);const b=start(w);await wait(()=>b.state==='finished');
  const task=b.tasks[0],answer={id:b.id,taskId:task.id,action:'response',token:randomUUID(),value:'1500'};
  w.evidence(answer);assert.throws(()=>w.evidence(answer),/duplicate/);
  w.evidence({...answer,action:'annotate',value:'Pending investigation'});w.close();
  w=benchmark(cfg,mock,opts);const saved=w.catalog().batches[0].tasks[0];
  assert.equal(saved.evaluation.status,'Transcript discrepancy');assert.equal(saved.annotations.length,1);assert.equal(Buffer.from(w.clip(task.id)).toString(),'mock audio fixture');w.close();
});
test('HTTP benchmark uses real application routes and mocked provider only',async t=>{
  const wav=Buffer.alloc(48);wav.write('RIFF');wav.write('WAVE',8);
  const server=makeServer(cfg,async url=>Response.json(url.endsWith('text-to-speech')?{audios:[wav.toString('base64')]}:{transcript:'1500'}),{path:':memory:',env:{}});
  server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>{server.close();server.closeAllConnections();});
  const origin='http://127.0.0.1:'+server.address().port;
  const post=(path,body)=>fetch(origin+'/api/bench/'+path,{method:'POST',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
  const preview=await (await post('preview',pick)).json();assert.equal(preview.generations,2);
  const run=await (await post('start',{id:preview.id,confirm:true})).json();assert.equal(run.id,preview.id);
  for(let i=0;i<30;i++){const d=await (await fetch(origin+'/api/bench')).json();if(d.batches[0].state==='finished'){assert.equal(d.batches[0].tasks[0].evaluation.matched,true);assert.equal((await fetch(origin+'/api/clip/'+run.tasks[0].id)).status,200);return;}await new Promise(r=>setTimeout(r,5));}assert.fail('Queue did not finish');
});
test('amounts, decimals and percentages written as words are read conservatively',()=>{
  for(const [text,type,value] of [
    ['మీ బిల్లు ఒక వెయ్యి ఐదు వందలు రూపీస్, ఫ్రైడేలోపు పే చేయండి.','currency','1500'],['మీ బిల్లు ఒక వెయ్యి యాభై రూపీస్','currency','1050'],
    ['ఇన్వాయిస్ ఒక లక్ష ఐదు వేలు రూపీస్.','currency','105000'],['ఇన్వాయిస్ ఒక లక్ష ఐదువేలు రూపీస్','currency','105000'],['వెయ్యి ఐదువందలు రూపాయలు','currency','1500'],['వెయ్యి నూట ఇరవై ఐదు రూపాయలు','currency','1125'],
    ['bill one thousand five hundred point seven five rupees.','currency','1500.75'],['one hundred and five rupees and fifty paise','currency','105.5'],
    ['fifteen hundred rupees','currency','1500'],['आपका बिल एक हज़ार पाँच सौ रुपये है','currency','1500'],['एक लाख पांच हजार रुपये','currency','105000'],['पचहत्तर रुपये','currency','75'],
    ['ten lakh five thousand fifty','currency','1005050'],['zero point zero five percent','percent','0.05'],['reading zero point zero zero five','decimal','0.005'],['twelve point seven five percent','percent','12.75']
  ])assert.equal(normalize(text,type).value,value,text);
  for(const text of ['साढ़े तीन हजार रुपये','डेढ़ हजार रुपये','रेंडुन्नर हजार रुपये','రెండున్నర వేలు','ఒక లక్ష రెండున్నరవేలు రూపీస్','one five zero zero rupees','five thousand two lakh','minus five hundred rupees',
    'five hundred dollars','two million rupees','pay कर दो','fifty paise','one hundred or two hundred rupees','twenty eleven rupees','five thousand fifteen hundred rupees'])assert.equal(normalize(text,'currency').value,null,text);
});
test('dates with a month name are read in either order',()=>{
  for(const text of ['ఏప్రిల్ 3, 2027.','3 అప్రైల్','3rd of April 2027','April 3, 2027','3 अप्रैल 2027'])assert.equal(normalize(text,'date').value,text==='3 అప్రైల్'?null:'2027-04-03',text);
  for(const text of ['April 2027','31 February 2027','3 April 4 May 2027','April 3, 27'])assert.equal(normalize(text,'date').value,null,text);
});
test('stored runs are rescored on restart and keep service warnings without voice identifiers',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'vp-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const opts={path:join(dir,'evidence.sqlite'),env:{}},named={...cfg,model:'secret-model',speaker:'secret-voice'};
  const wav=Buffer.alloc(48);wav.write('RIFF');wav.write('WAVE',8);
  const provider=async url=>Response.json(url.endsWith('text-to-speech')?{audios:[wav.toString('base64')],warnings:['secret-voice shortened a tag']}:{transcript:'ఒక వెయ్యి ఐదు వందలు రూపీస్'});
  let w=benchmark(named,(item,c,signal)=>run(item,c,provider,signal),opts);const b=start(w);await wait(()=>b.state==='finished');
  assert.deepEqual(b.tasks[0].apiWarnings,['[redacted] shortened a tag']);w.close();
  const db=new DatabaseSync(opts.path),old=JSON.parse(db.prepare('SELECT data FROM batches').get().data);
  old.tasks[0].evaluation={status:'Unsupported normalization',matched:null};db.prepare('UPDATE batches SET data=?').run(JSON.stringify(old));db.close();
  w=benchmark(named,async()=>assert.fail('Rescoring must not call the service'),opts);
  assert.equal(w.catalog().batches[0].tasks[0].evaluation.matched,true);w.close();
});
test('digits and Hindi clock times are read as spoken words',()=>{
  assert.equal(normalize('ఫిక్షనల్ ఫోన్ సున్నా సున్నా సున్నా సున్నా సున్నా ఒకటి తొమ్మిది నాలుగు రెండు','digits').value,'000001942');
  assert.equal(normalize('कोड शून्य शून्य सात चार शून्य एक','digits').value,'007401');assert.equal(normalize('ఒక కోడ్ సున్నా ఏడు','digits').value,null);
  assert.equal(normalize('डिपार्चर ग्यारह बजकर पैंतालीस मिनट।','time').value,'11:45');assert.equal(normalize('पाँच बजे','time').value,'05:00');
  for(const [text,value] of [['रात के ग्यारह बजकर पैंतालीस मिनट','23:45'],['रात 11:45 बजे','23:45'],['సాయంత్రం 5:30','17:30'],['दोपहर 12:15','12:15'],['सुबह 9:05','09:05'],['रात 12:05','00:05'],['सुबह 1:30',null],['रात 6:00',null]])assert.equal(normalize(text,'time').value,value,text);
  for(const text of ['ग्यारह बजकर पैंतालीस मिनट पीएम','साढ़े ग्यारह बजे','ग्यारह बजने में'])assert.equal(normalize(text,'time').value,null,text);
});
test('word-for-word check stores exact results, respects limits and stops on failure',async()=>{
  const wav=Buffer.alloc(48);wav.write('RIFF');wav.write('WAVE',8);const sent=[];let broken=false;
  const provider=async(url,o)=>{
    if(broken)return new Response('',{status:429});
    if(url.endsWith('systemone')){sent.push(JSON.parse(o.body));return Response.json({answers:{same:{noul:.88}}});}
    assert.equal(o.body.get('mode'),'verbatim');return Response.json({transcript:'సున్నా సున్నా సున్నా సున్నా సున్నా ఒకటి తొమ్మిది నాలుగు రెండు'});
  };
  const make=(env,live=cfg)=>benchmark(live,async()=>({audio:wav.toString('base64'),transcript:'000001942'}),{path:':memory:',env,relisten:(item,bytes)=>relisten(item,bytes,live,provider)});
  const go=async w=>{const b=start(w,{ids:['te-b03'],profiles:['configured'],repetitions:3,concurrency:1});await wait(()=>b.state==='finished');return b;};
  let w=make({DAILY_CREDIT_LIMIT:'5',CREDITS_PER_RUN_CAP:'1'});let b=await go(w);
  await assert.rejects(w.recheck({caseId:'te-b03'}),/Confirm/);
  const first=await w.recheck({caseId:'te-b03',confirm:true});assert.equal(first.checked,2);assert.match(first.stopped,/Daily credit/);
  assert.deepEqual([b.tasks[0].second.value,b.tasks[0].second.matched,b.tasks[0].second.prism],['000001942',false,.88]);assert.equal(b.tasks[2].second,undefined);
  assert.equal(sent[0].model,'sarvam-prism');assert.ok(!JSON.stringify(sent).includes(cfg.key));
  const [row]=findings(b.tasks);assert.match(report([row]),/Word-for-word check: 2 of 2 differ .*Prism judged the value unchanged in 2 of those 2/);w.close();
  w=make({});b=await go(w);broken=true;const second=await w.recheck({caseId:'te-b03',confirm:true});
  assert.deepEqual([second.checked,second.failed],[0,1]);broken=false;assert.equal((await w.recheck({caseId:'te-b03',confirm:true})).checked,3);
  await assert.rejects(w.recheck({caseId:'te-b03',confirm:true}),/already checked/);w.close();
});
test('suggested fixes keep the value and are tested with fresh takes under the finding',async()=>{
  const by=id=>library.find(c=>c.id===id);
  assert.equal(suggestFix(by('te-b03')).text,'ఈ వివరాన్ని చదవండి — Fictional phone: సున్నా సున్నా, సున్నా సున్నా, సున్నా సున్నా, ఒకటి తొమ్మిది, నాలుగు రెండు.');
  assert.equal(suggestFix(by('hi-b07')).text,'यह जानकारी पढ़ें — Departure: रात 11:45.');assert.equal(suggestFix(by('te-01')),null);
  for(const c of library){const fix=suggestFix(c);if(fix)assert.equal(evaluate(c,fix.text).matched,true,c.id);}
  const spoken=[],w=benchmark(cfg,async item=>{spoken.push(item.text);return {audio:'YXVkaW8=',transcript:item.text.includes('సున్నా')?'0000001942':'000001942'};},{path:':memory:',env:{}});
  const b=start(w,{ids:['te-b03'],profiles:['configured'],repetitions:1,concurrency:1});await wait(()=>b.state==='finished');
  assert.throws(()=>w.testFix({caseId:'te-b03'}),/Confirm/);assert.throws(()=>w.testFix({caseId:'te-01',confirm:true}),/No suggested fix/);
  for(let i=0;i<2;i++){const f=w.testFix({caseId:'te-b03',confirm:true});await wait(()=>f.state==='finished');}
  assert.equal(spoken.length,7);
  const rows=findings(w.catalog().batches.flatMap(b=>b.tasks));assert.equal(rows.length,1);
  assert.equal(normalize('code zero seven, house two','digits').value,null);assert.equal(normalize('12, 45','digits').value,null);
  const probe=text=>({...structuredClone(b.tasks[0]),id:text,item:{...b.tasks[0].item,id:'te-b03-old-fix',text},second:{matched:true,value:'0000001942',verbatim:''}});
  const [tried]=findings([b.tasks[0],probe('older wording')]);assert.deepEqual(tried.fix.others,[{text:'older wording',takes:1,correct:1,wrong:0}]);assert.equal(tried.fix.takes,0);
  assert.deepEqual([rows[0].fix.takes,rows[0].fix.correct,rows[0].takes],[6,6,1]);const twin={...by('te-b03'),id:'te-twin',text:by('te-b03').text.replace('00000 01942','0000001942')};w.import({format:'json',text:JSON.stringify([twin])});
  const shared=w.testFix({caseId:'te-twin',confirm:true});assert.equal(shared.tasks[0].item.id,'te-b03-fix');await wait(()=>shared.state==='finished');
  assert.match(report(rows),/6 of 6 fresh takes came back correct/);w.close();
});
