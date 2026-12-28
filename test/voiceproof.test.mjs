import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {cases} from '../public/cases.mjs';
import {wholeAmount, transcriptAmount, assess} from '../public/score.mjs';
import {makeServer, run, settings} from '../server.mjs';

const config = settings({ENABLE_LIVE_API:'true', SARVAM_API_KEY:'test-secret', SARVAM_TTS_MODEL:'test-model', SARVAM_SPEAKER:'test-speaker'});
// A 100 ms silent WAV fixture. No network requests outside loopback.
const wav = Buffer.alloc(3244);
wav.write('RIFF'); wav.writeUInt32LE(wav.length-8,4); wav.write('WAVEfmt ',8);
wav.writeUInt32LE(16,16); wav.writeUInt16LE(1,20); wav.writeUInt16LE(1,22);
wav.writeUInt32LE(16000,24); wav.writeUInt32LE(32000,28); wav.writeUInt16LE(2,32);
wav.writeUInt16LE(16,34); wav.write('data',36); wav.writeUInt32LE(3200,40);
const audio = wav.toString('base64');
const voice = () => Response.json({audios:[audio]});

test('Each case ID is unique and each prompt matches the intended amount', () => {
  assert.equal(new Set(cases.map(x => x.id)).size,cases.length);
  for (const item of cases) assert.equal(transcriptAmount(item.text),item.expected);
});
test('Whole rupees support Telugu, Devanagari and Indian grouping', () => {
  for (const text of ['1500','1,500','₹ 1,500','౧౫౦౦','१,५००']) assert.equal(wholeAmount(text),1500);
  assert.equal(wholeAmount('1,25,000'),125000);
  for (const text of ['','₹','-3','1.5','1,5','15 00','1e3','500 or 50']) assert.equal(wholeAmount(text), null);
});
test('Ambiguous transcripts need manual review', () => {
  for (const text of ['ఒక వెయ్యి', 'rupees one thousand five hundred', '15 thousand','₹1,500 or 15,000',
    '1,500.50', '15,00', '100%', 'Rp1500', '1 500', '1.500', '-₹800', '₹15 लाख', null]) {
    assert.equal(transcriptAmount(text),null, text);
  }
  assert.equal(transcriptAmount('మొత్తం ₹౧,౫౦౦.'),1500);
  assert.equal(transcriptAmount('राशि १५००।'),1500);
});
test('A transcript discrepancy alone does not imply a speech error', () => {
  assert.equal(assess(1500,15000,[]).level,'wait');
  assert.equal(assess(1500,15000,[1500]).title,'Check the transcript');
  assert.equal(assess(1500,null,[1500]).title,'Check the transcript manually');
  assert.equal(assess(1500,1500,[1500]).level,'ok');
  const result = assess(1500,1500,[null,1500,15000]);
  assert.equal(result.title,'Review the audio');
  assert.deepEqual([result.count,result.matched,result.unclear,result.different],[3,1,1,1]);
});
test('Live request format and WAV round trip against a simulated service', async () => {
  const calls = [];
  const result = await run(cases[0],config,async (url,options) => {
    calls.push({url,options});
    return calls.length === 1 ? voice() : Response.json({transcript:'₹1,500'});
  });
  assert.equal(calls.length,2);
  assert.equal(calls[0].url,'https://api.sarvam.ai/text-to-speech');
  assert.equal(calls[1].url,'https://api.sarvam.ai/speech-to-text');
  for (const {options} of calls) {
    assert.equal(options.headers['api-subscription-key'],config.key);
    assert.equal(options.method,'POST');
  }
  assert.deepEqual(JSON.parse(calls[0].options.body),{text:cases[0].text,language_code:'te-IN',model:config.model,
    speaker:config.speaker,output_audio_codec:'wav',speech_sample_rate:16000});
  const form = calls[1].options.body;
  assert.equal(form.get('model'),'saaras:v4');
  assert.equal(form.get('mode'),'transcribe');
  assert.equal(form.get('language_code'),'te-IN');
  assert.equal(form.get('file').type,'audio/wav');
  assert.deepEqual(Buffer.from(await form.get('file').arrayBuffer()),wav);
  assert.ok(result.ttsMs>=0 && result.sttMs>=0);
  const {ttsMs,sttMs,...rest}=result;
  assert.deepEqual(rest,{audio,profile:'Custom settings',transcript:'₹1,500'});
});
test('A failed transcription still returns the recording and sanitizes provider errors', async () => {
  const result = await run(cases[0],config,async url => url.endsWith('/text-to-speech') ? voice() :
    new Response(config.speaker,{status:403}));
  assert.equal(result.audio,audio);
  assert.equal(result.transcript,null);
  assert.match(result.warning,/Transcription failed/);
  assert.ok(!JSON.stringify(result).includes(config.speaker));
});
test('Speech errors never send bad data to transcription',async () => {
  for (const bad of [new Response(config.model,{status:400}), Response.json({audios:['bad']}),Response.json({})]) {
    let hits = 0;
    const result = await run(cases[1],config,async () => {hits++;return bad;});
    assert.equal(hits,1);
    assert.match(result.error,/generation failed/);
    assert.ok(!JSON.stringify(result).includes(config.model));
  }
});
async function local(t, cfg, mock, env = {}) {
  // Speech Lab reservations are stored, so tests must never open the real local database.
  const server = makeServer(cfg, mock, {path:':memory:',env});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(() => {server.close(); server.closeAllConnections();});
  return 'http://127.0.0.1:' + server.address().port;
}
function post(base,id,origin = base) {
  return fetch(base + '/api/run',{method:'POST',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify({id})});
}
test('HTTP serves only public assets and rejects cross-site or invented prompts',async t => {
  let hits = 0;
  const base = await local(t,config,async () => {hits++; return hits === 1 ? voice() : Response.json({transcript:'1500'});});
  for (const path of ['/', '/app.mjs','/cases.mjs','/score.mjs','/style.css','/api/status']) {
    const res = await fetch(base + path);
    assert.equal(res.status,200);
    const content = await res.text();
    for (const secret of [config.key,config.speaker,config.model]) assert.ok(!content.includes(secret));
  }
  for (const path of ['/.env','/.env.example','/server.mjs','/.git/config','/private']) assert.equal((await fetch(base+path)).status,404);
  assert.equal((await post(base,'te-01','https://other.invalid')).status,403);
  assert.equal((await post(base,'invalid')).status,400);
  assert.equal(hits,0);
  const ok = await post(base,'te-01');
  assert.equal(ok.status,200);
  assert.equal((await ok.json()).transcript,'1500');
  assert.equal(hits,2);
});
test('No key means no paid requests',async t => {
  let hits = 0;
  const base = await local(t,settings({}),async () => {hits++;});
  assert.equal((await post(base,'te-01')).status,503);
  assert.equal(hits,0);
});

test('configured key requires explicit live opt-in',async t => {
  const base = await local(t,settings({SARVAM_API_KEY:'mock'}),() => assert.fail('Paid request attempted'));
  assert.equal((await post(base,'te-01')).status,503);
});
test('six languages and regional whole-rupee digits',() => {
  assert.equal(new Set(cases.map(c => c.language)).size,6);
  for (const amount of ['೧,೫೦೦','൧,൫൦൦','௧,௫௦௦']) assert.equal(wholeAmount(amount),1500);
});

test('custom prompt and optional WAV transcription require validated operator input',async t=>{
  const bodies=[];
  const base=await local(t,config,async(url,opts)=>{
    bodies.push(opts.body);
    return url.endsWith('text-to-speech')?voice():Response.json({transcript:'1500'});
  });
  const payload={id:'custom-1',custom:{text:'Your bill is 1500.',language:'en-IN'},profile:'baseline',pace:0.8};
  const headers={origin:base,'Content-Type':'application/json'};
  const r=await fetch(base+'/api/run',{method:'POST',headers,body:JSON.stringify(payload)});
  assert.equal(r.status,200);assert.equal(JSON.parse(bodies[0]).pace,0.8);
  const upload=body=>fetch(base+'/api/transcribe?language=en-IN',{method:'POST',headers:{origin:base,'Content-Type':'audio/wav'},body});
  assert.equal((await upload(Buffer.from('invalid'))).status,400);assert.equal(bodies.length,2);
  assert.deepEqual(await (await upload(wav)).json(),{transcript:'1500'});assert.equal(bodies.length,3);
});
test('Speech Lab requests share the daily limit and reserve with batches',async t=>{
  let hits=0;
  const mock=async url=>{hits++;return url.endsWith('text-to-speech')?voice():Response.json({transcript:'1500'});};
  const env={DAILY_CREDIT_LIMIT:'3',CREDITS_PER_RUN_CAP:'1'};
  const base=await local(t,config,mock,env),headers={origin:base,'Content-Type':'application/json'};
  const act=async(action,body)=>{const r=await fetch(base+'/api/bench/'+action,{method:'POST',headers,body:JSON.stringify(body)});return {status:r.status,...await r.json()};};
  const upload=()=>fetch(base+'/api/transcribe?language=en-IN',{method:'POST',headers:{origin:base,'Content-Type':'audio/wav'},body:wav});
  assert.equal((await post(base,'te-01')).status,200);assert.equal((await upload()).status,200);assert.equal(hits,3);
  const plan=ids=>act('preview',{ids,profiles:['configured'],repetitions:1,concurrency:1});
  assert.match((await act('start',{id:(await plan(['te-01','te-02'])).id,confirm:true})).error,/Daily credit/);
  assert.equal((await act('start',{id:(await plan(['te-01'])).id,confirm:true})).reservedCredits,1);
  for(let i=0;i<100&&hits<5;i++)await new Promise(r=>setTimeout(r,5));
  const blocked=await post(base,'te-01');assert.equal(blocked.status,400);assert.match((await blocked.json()).error,/Daily credit/);
  assert.equal((await upload()).status,400);assert.equal(hits,5);
});
test('Speech Lab respects the demo reserve and fails closed without a ceiling',async t=>{
  let hits=0;const mock=async url=>{hits++;return url.endsWith('text-to-speech')?voice():Response.json({transcript:'1500'});};
  const reconcile=base=>fetch(base+'/api/bench/reconcile',{method:'POST',headers:{origin:base,'Content-Type':'application/json'},body:'{"balance":10,"reserve":8}'});
  const base=await local(t,config,mock,{CREDITS_PER_RUN_CAP:'2'});await reconcile(base);
  assert.equal((await post(base,'te-01')).status,200);assert.match((await (await post(base,'te-01')).json()).error,/reserve/);assert.equal(hits,2);
  const open=await local(t,config,mock);await reconcile(open);
  assert.match((await (await post(open,'te-01')).json()).error,/ceiling/);assert.equal(hits,2);
});
