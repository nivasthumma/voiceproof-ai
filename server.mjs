import {createServer} from 'node:http';
import {existsSync, readFileSync} from 'node:fs';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {publicHandler} from './portal.mjs';
import {benchmark} from './bench-server.mjs';
import {cases} from './public/cases.mjs';
import {detect, guessLanguage} from './public/message.mjs';

const files = new Map([
  ['/', ['index.html', 'text/html']], ['/style.css', ['style.css', 'text/css']],
  ['/listen', ['listen.html', 'text/html']], ['/practice.wav', ['practice.wav', 'audio/wav']],
  ['/insights',['insights.html','text/html']],
  ['/check',['check.html','text/html']],
  ['/findings',['findings.html','text/html']],
  ['/benchmarks',['bench.html','text/html']],
  ...['findings','findings-core','fixes','message','check','insights','metrics','bench', 'dataset', 'evaluate', 'spoken','app', 'cases', 'score', 'listener', 'archive'].map(name => ['/' + name + '.mjs', [name + '.mjs', 'text/javascript']])
]);
const local = '127.0.0.1';
const api = 'https://api.sarvam.ai/';
const defaults = {model:'bulbul:v3', speaker:'shubh'};
export function settings(env) {
  const model = env.SARVAM_TTS_MODEL?.trim() || defaults.model;
  const speaker = env.SARVAM_SPEAKER?.trim() || defaults.speaker;
  return {model, speaker, live:env.ENABLE_LIVE_API === 'true', stt:env.SARVAM_STT_MODEL?.trim() || 'saaras:v4', key:env.SARVAM_API_KEY?.trim() || '',
    profile: (model === defaults.model && speaker === defaults.speaker) ? 'Public baseline' : 'Custom settings'};
}
function failure(status) {
  if (status === 401 || status === 403) return 'Check your API key and access, then restart the server.';
  if (status === 402) return 'Check the credit balance in Indus.';
  if (status === 429) return 'Check your credits or rate limit and try again later.';
  if (status === 400 || status === 422) return 'Check that the model, voice and language are compatible.';
  return 'Check your connection and the service status.';
}
// Keep what the service said about a clip, without local model or speaker identifiers.
function notices(warnings, config) {
  return (Array.isArray(warnings) ? warnings : warnings ? [warnings] : []).slice(0,10).map(w => {
    let text = typeof w === 'string' ? w : JSON.stringify(w);
    for (const id of [config.key, config.model, config.speaker]) if (id) text = text.replaceAll(id, '[redacted]');
    return text.slice(0,300);
  });
}
export async function run(item, config, request = fetch, signal) {
  const headers = {'api-subscription-key':config.key};
  async function call(route, options) {
    const response = await request(api + route, {method:'POST', signal:signal ? AbortSignal.any([signal,AbortSignal.timeout(90000)]) : AbortSignal.timeout(90000),
      redirect:'error', ...options});
    // Errors from the service can contain local model or speaker identifiers.
    if (!response.ok) throw Object.assign(new Error('Service unavailable'), {status:response.status});
    return response.json();
  }
  const before=performance.now();
  let audio, bytes, apiWarnings;
  try {
    const result = await call('text-to-speech', {
      headers:{...headers, 'Content-Type':'application/json'},
      body: JSON.stringify({text:item.text, language_code:item.language, model:config.model,
        speaker:config.speaker, ...(config.pace?{pace:config.pace}:{}), output_audio_codec:'wav', speech_sample_rate:16000})
    });
    audio = result.audios?.[0];
    apiWarnings = notices(result.warnings, config);
    bytes = Buffer.from(audio, 'base64');
    if (bytes.length <= 44 || bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WAVE') {
      throw new Error('Invalid audio');
    }
  } catch (err) {
    return {error:'Speech generation failed. ' + failure(err.status)};
  }
  const middle=performance.now();
  const output = {audio, profile:config.profile, transcript:null,ttsMs:Math.round(middle-before),...(apiWarnings.length?{apiWarnings}:{})};
  try {
    const body = new FormData();
    body.set('file', new Blob([bytes], {type:'audio/wav'}), 'sample.wav');
    body.set('model', config.stt);
    body.set('mode', 'transcribe');
    body.set('language_code', item.language);
    const data = await call('speech-to-text', {headers, body});
    if (typeof data.transcript !== 'string' || !data.transcript.trim()) throw new Error('No transcript');
    output.transcript = data.transcript.trim();
  } catch (err) {
    output.warning = 'Your audio is ready. Transcription failed. ' + failure(err.status);
  }
  output.sttMs=Math.round(performance.now()-middle);
  return output;
}
// Transcribe a stored clip word for word, then ask Prism whether the critical value survived.
export async function relisten(item, bytes, config, request = fetch) {
  const headers = {'api-subscription-key':config.key};
  async function call(route, options) {
    const response = await request(api + route, {method:'POST', redirect:'error', signal:AbortSignal.timeout(45000), ...options});
    if (!response.ok) throw Object.assign(new Error('Service unavailable'), {status:response.status});
    return response.json();
  }
  try {
    const form = new FormData();
    form.set('file', new Blob([bytes], {type:'audio/wav'}), 'sample.wav');
    for (const [name, value] of Object.entries({model:'saaras:v4', mode:'verbatim', language_code:item.language})) form.set(name, value);
    const verbatim = (await call('speech-to-text', {headers, body:form})).transcript?.trim();
    if (!verbatim) return {error:'No word-for-word transcript returned.'};
    let prism = null;
    try {
      const result = await call('v2/systemone', {headers:{...headers, 'Content-Type':'application/json'}, body:JSON.stringify({model:'sarvam-prism',
        state:{written_prompt:item.text, word_for_word_transcript:verbatim}, questions:{same:{type:'noul',
          instructions:'Does the transcript state exactly the same critical value as the written prompt, with nothing missing, added or changed? Numbers may be written as words or digits.'}}})});
      const p = result.answers?.same?.noul;
      if (p >= 0 && p <= 1) prism = p;
    } catch {}
    return {verbatim, prism};
  } catch (err) { return {error:'Word-for-word check failed. ' + failure(err.status)}; }
}
// Ask Sarvam 105B for realistic test messages. Only drafts with something to check, in the right script, are kept.
export const industries = {bank:'a bank, about payments, loan instalments, account numbers and one-time codes', clinic:'a clinic, about appointments, test reports, token numbers and consultation fees',
  delivery:'a parcel delivery service, about delivery times, cash on delivery amounts, order numbers and delivery codes', utility:'an electricity provider, about bills, due dates, consumer numbers and power cuts',
  travel:'a train and bus booking service, about departure times, ticket fares, booking numbers and boarding codes'};
export async function draftMessages({industry, language}, config, request = fetch) {
  const name = cases.find(c => c.language === language).label.split(' ')[0], today = new Date().toISOString().slice(0,10);
  try {
    const response = await request(api + 'v2/chat/completions', {method:'POST', redirect:'error', signal:AbortSignal.timeout(60000),
      headers:{'api-subscription-key':config.key, 'Content-Type':'application/json'},
      body:JSON.stringify({model:'sarvam-105b', reasoning_effort:null, temperature:.6, max_tokens:1500, messages:[
        {role:'system', content:'You write short phone messages that an automated voice will read to customers in India. Every number is fictional. Never name a company, brand, hospital or person. Write amounts, dates, times and codes in digits, the way a system would send them.'},
        {role:'user', content:'Write 5 different messages from ' + industries[industry] + ' in ' + name + (language === 'en-IN' ? '' : ', in its own script, with everyday English words where people use them') +
          '. Each has one or two sentences and one to three details such as an amount in ₹, an account or reference number, a code, a date with its year in the coming two months (today is ' + today + '), or a time with AM or PM. Reference numbers have 10 or 12 digits. One of them has five zeros in a row. One message has a 6 digit code that starts with 00.'}],
        response_format:{type:'json_schema', json_schema:{name:'messages', strict:true, schema:{type:'object', additionalProperties:false, required:['messages'],
          properties:{messages:{type:'array', items:{type:'string'}}}}}}})});
    if (!response.ok) return {error:'Could not write messages. ' + failure(response.status)};
    const list = JSON.parse((await response.json()).choices[0].message.content).messages;
    const good = [...new Set(list.filter(m => typeof m === 'string').map(m => m.trim()))].filter(m => m && m.length <= 500 && detect(m).length && detect(m).every(d => d.type === 'digits' ? d.value.length <= 16 : d.type !== 'date' || d.value.length === 5 || d.value >= today) && guessLanguage(m) === language).slice(0,5);
    return good.length ? {messages:good} : {error:'No usable message came back. Try again.'};
  } catch (err) { return {error:'Could not write messages. ' + (err instanceof SyntaxError || err instanceof TypeError && err.message !== 'fetch failed' ? 'The reply was not readable. Try again.' : failure())}; }
}
export function makeServer(config, request = fetch, benchOptions) {
  let workspace=benchOptions?.workspace;
  const bench=()=>workspace ??= benchmark(config,(item,cfg,signal)=>run(item,cfg,request,signal),{relisten:(item,bytes)=>relisten(item,bytes,config,request),write:options=>draftMessages(options,config,request),...benchOptions});
  const portal=publicHandler(()=>bench().sharing);
  let running = false;
  return createServer(async (req, res) => {
    const host = local + ':' + req.socket.localPort;
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Content-Security-Policy',"default-src 'self'; media-src 'self' blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    function send(code, data) {
      res.writeHead(code, {'Content-Type':'application/json; charset=utf-8'});
      res.end(JSON.stringify(data));
    }
    try {
      if (req.headers.host !== host) return send(403, {error:'Use the local address printed in your terminal.'});
      if (req.url.startsWith('/shared/')||req.url.split('?')[0]==='/demo')return await portal(req,res);
      if (req.method === 'GET') {
        if (req.url === '/health') return send(200, {ok:true});
        if (req.url === '/api/status') return send(200, {configured:Boolean(config.key && config.live), profile:config.profile});
        if (req.url === '/api/bench') return send(200,bench().catalog());
        if (req.url.startsWith('/api/clip/')) {
          const audio=bench().clip(req.url.slice(10));
          if (!audio) return send(404,{error:'Recording unavailable.'});
          res.writeHead(200,{'Content-Type':'audio/wav'}); return res.end(audio);
        }
        const asset = files.get(req.url.split('?')[0]);
        if (!asset) return send(404, {error:'Missing file.'});
        const content = readFileSync(new URL('./public/' + asset[0], import.meta.url));
        res.writeHead(200, {'Content-Type':asset[1] + '; charset=utf-8'});
        return res.end(content);
      }
      if (req.method==='POST' && req.url.startsWith('/api/bench/')) {
        if (req.headers.origin!=='http://'+host || req.headers['content-type']!=='application/json') return send(403,{error:'Use the local app.'});
        const action=req.url.slice(11);
        if (!['import','preview','start','control','evidence','recheck','testFix','checkMessage','draft','publish','unpublish','invite','revoke','reconcile','purge'].includes(action)) return send(404,{error:'Unknown action.'});
        const parts=[]; let length=0;
        for await (const part of req) {
          length+=part.length;
          if(length>(action==='import'?1048576:16384))return send(413,{error:'Request too large.'});
          parts.push(part);
        }
        let body;
        try { body=JSON.parse(Buffer.concat(parts)); } catch { return send(400,{error:'Invalid JSON.'}); }
        if(!body || typeof body!=='object'||Array.isArray(body))return send(400,{error:'Expected an object.'});
        try { return send(200,await bench()[action](body)); }
        catch(e){return send(e.status||500,{error:e.status?e.message:'Benchmark storage unavailable.'});}
      }
      if(req.method==='POST' && req.url.startsWith('/api/transcribe?')){
        const language=new URL(req.url,'http://'+host).searchParams.get('language');
        if(req.headers.origin!=='http://'+host || req.headers['content-type']!=='audio/wav')return send(403,{error:'Use the local WAV upload form.'});
        if(!config.live||!config.key)return send(503,{error:'Enable live requests first.'});
        if(!cases.some(c=>c.language===language))return send(400,{error:'Unknown language.'});
        const chunks=[];let size=0;
        for await(const chunk of req){size+=chunk.length;if(size>10*1024*1024)return send(413,{error:'Maximum WAV size is 10 MB.'});chunks.push(chunk);}
        const bytes=Buffer.concat(chunks);
        if(bytes.length<=44||bytes.toString('ascii',0,4)!=='RIFF'||bytes.toString('ascii',8,12)!=='WAVE')return send(400,{error:'External transcription requires a WAV recording.'});
        if(running)return send(409,{error:'Wait for the current speech request.'});
        try{bench().reserveLab();}catch(e){return send(e.status||500,{error:e.status?e.message:'Local storage unavailable. No request was sent.'});}
        running=true;
        try{
          const form=new FormData();form.set('file',new Blob([bytes],{type:'audio/wav'}),'sample.wav');form.set('model',config.stt);form.set('mode','transcribe');form.set('language_code',language);
          const r=await request(api+'speech-to-text',{method:'POST',headers:{'api-subscription-key':config.key},body:form,redirect:'error',signal:AbortSignal.timeout(45000)});
          if(!r.ok)return send(502,{error:failure(r.status)});
          const out=await r.json();if(typeof out.transcript!=='string'||!out.transcript.trim())return send(502,{error:'Transcription unavailable.'});
          return send(200,{transcript:out.transcript.trim()});
        }finally{running=false;}
      }
      if (req.method !== 'POST' || req.url !== '/api/run') return send(404, {error:'Missing route.'});
      if (req.headers.origin !== 'http://' + host || req.headers['content-type'] !== 'application/json') {
        return send(403, {error:'Use the local app.'});
      }
      if (!config.live || !config.key) return send(503, {error:'Enable live requests and configure your key in .env, then restart the server.'});
      let raw = '';
      for await (const part of req) {
        raw += part;
        if (raw.length > 4096) return send(413, {error:'Request is too large.'});
      }
      let item,cfg=config;
      try {
        const {id,profile,custom,pace}=JSON.parse(raw);
        if(profile!==undefined&&!['baseline','configured'].includes(profile))return send(400,{error:'Unknown voice.'});
        if(pace!==undefined&&(profile!=='baseline'||![0.8,1,1.2].includes(pace)))return send(400,{error:'Unsupported speed.'});
        if(profile==='baseline')cfg={...config,...defaults,profile:'Baseline voice',pace};
        if(typeof id==='string'&&id.startsWith('custom-')&&custom&&typeof custom.text==='string'&&custom.text.trim()&&custom.text.length<=500&&cases.some(c=>c.language===custom.language))item={text:custom.text.trim(),language:custom.language};
        else item=cases.find(test=>test.id===id);
      } catch {}
      if (!item) return send(400, {error:'Unknown case.'});
      if (running) return send(409, {error:'A test is already in progress.'});
      try{bench().reserveLab();}catch(e){return send(e.status||500,{error:e.status?e.message:'Local storage unavailable. No request was sent.'});}
      running = true;
      try {
        const result = await run(item, cfg, request);
        send(result.error ? 502 : 200, result);
      } finally { running = false; }
    } catch { if (!res.headersSent) send(500, {error:'Local server error.'}); }
  });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const env = fileURLToPath(new URL('.env', import.meta.url));
  if (existsSync(env)) process.loadEnvFile(env);
  const config = settings(process.env);
  const publicMode=process.env.PUBLIC_DEMO==='true';
  const workspace=publicMode ? benchmark(config,(item,cfg,signal)=>run(item,cfg,fetch,signal),{relisten:(item,bytes)=>relisten(item,bytes,config),write:options=>draftMessages(options,config)}) : undefined;
  const server=makeServer(config,fetch,{workspace});
  server.once('error',()=>{console.error('Could not bind the local port. Check PORT and restart.');process.exitCode=1;});
  server.listen(Number(process.env.PORT||3000),local,()=>{
    console.log('VoiceProof AI   http://'+local+':'+server.address().port);
    if(publicMode){
      const portal=createServer(publicHandler(()=>workspace.sharing,{trustProxy:process.env.TRUST_PROXY==='true'}));
      portal.once('error',()=>{console.error('Could not start the public demo port.');server.close();process.exitCode=1;});
      portal.listen(Number(process.env.PUBLIC_PORT||8080),'0.0.0.0',()=>console.log('Public practice and listener portal is ready.'));
    }
  });
}
