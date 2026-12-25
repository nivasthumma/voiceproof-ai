import {createServer} from 'node:http';
import {existsSync, readFileSync} from 'node:fs';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {cases} from './public/cases.mjs';

const files = new Map([
  ['/', ['index.html', 'text/html']], ['/style.css', ['style.css', 'text/css']],
  ...['app', 'cases', 'score'].map(name => ['/' + name + '.mjs', [name + '.mjs', 'text/javascript']])
]);
const local = '127.0.0.1';
const api = 'https://api.sarvam.ai/';
const defaults = {model:'bulbul:v3', speaker:'shubh'};
export function settings(env) {
  const model = env.SARVAM_TTS_MODEL?.trim() || defaults.model;
  const speaker = env.SARVAM_SPEAKER?.trim() || defaults.speaker;
  return {model, speaker, key:env.SARVAM_API_KEY?.trim() || '',
    profile: (model === defaults.model && speaker === defaults.speaker) ? 'Public baseline' : 'Custom settings'};
}
function failure(status) {
  if (status === 401 || status === 403) return 'Check your API key and access, then restart the server.';
  if (status === 402) return 'Check the credit balance in Indus.';
  if (status === 429) return 'Check your credits or rate limit and try again later.';
  if (status === 400 || status === 422) return 'Check that the model, voice and language are compatible.';
  return 'Check your connection and the service status.';
}
export async function run(item, config, request = fetch) {
  const headers = {'api-subscription-key':config.key};
  async function call(route, options) {
    const response = await request(api + route, {method:'POST', signal:AbortSignal.timeout(45000),
      redirect:'error', ...options});
    // Errors from the service can contain local model or speaker identifiers.
    if (!response.ok) throw Object.assign(new Error('Service unavailable'), {status:response.status});
    return response.json();
  }
  let audio, bytes;
  try {
    const result = await call('text-to-speech', {
      headers:{...headers, 'Content-Type':'application/json'},
      body: JSON.stringify({text:item.text, language_code:item.language, model:config.model,
        speaker:config.speaker, output_audio_codec:'wav', speech_sample_rate:16000})
    });
    audio = result.audios?.[0];
    bytes = Buffer.from(audio, 'base64');
    if (bytes.length <= 44 || bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WAVE') {
      throw new Error('Invalid audio');
    }
  } catch (err) {
    return {error:'Speech generation failed. ' + failure(err.status)};
  }
  const output = {audio, profile:config.profile, transcript:null};
  try {
    const body = new FormData();
    body.set('file', new Blob([bytes], {type:'audio/wav'}), 'sample.wav');
    body.set('model', 'saaras:v4');
    body.set('mode', 'transcribe');
    body.set('language_code', item.language);
    const data = await call('speech-to-text', {headers, body});
    if (typeof data.transcript !== 'string' || !data.transcript.trim()) throw new Error('No transcript');
    output.transcript = data.transcript.trim();
  } catch (err) {
    output.warning = 'Your audio is ready. Transcription failed. ' + failure(err.status);
  }
  return output;
}
export function makeServer(config, request = fetch) {
  let running = false;
  return createServer(async (req, res) => {
    const host = local + ':' + req.socket.localPort;
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Content-Security-Policy',"default-src 'self'; media-src blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    function send(code, data) {
      res.writeHead(code, {'Content-Type':'application/json; charset=utf-8'});
      res.end(JSON.stringify(data));
    }
    try {
      if (req.headers.host !== host) return send(403, {error:'Use the local address printed in your terminal.'});
      if (req.method === 'GET') {
        if (req.url === '/api/status') return send(200, {configured:Boolean(config.key), profile:config.profile});
        const asset = files.get(req.url);
        if (!asset) return send(404, {error:'Missing file.'});
        const content = readFileSync(new URL('./public/' + asset[0], import.meta.url));
        res.writeHead(200, {'Content-Type':asset[1] + '; charset=utf-8'});
        return res.end(content);
      }
      if (req.method !== 'POST' || req.url !== '/api/run') return send(404, {error:'Missing route.'});
      if (req.headers.origin !== 'http://' + host || req.headers['content-type'] !== 'application/json') {
        return send(403, {error:'Use the local app.'});
      }
      if (!config.key) return send(503, {error:'Set your key in .env and restart the server.'});
      let raw = '';
      for await (const part of req) {
        raw += part;
        if (raw.length > 256) return send(413, {error:'Request is too large.'});
      }
      let item;
      try {
        const id = JSON.parse(raw).id;
        item = cases.find(test => test.id === id);
      } catch {}
      if (!item) return send(400, {error:'Unknown case.'});
      if (running) return send(409, {error:'A test is already in progress.'});
      running = true;
      try {
        const result = await run(item, config, request);
        send(result.error ? 502 : 200, result);
      } finally { running = false; }
    } catch { if (!res.headersSent) send(500, {error:'Local server error.'}); }
  });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const env = fileURLToPath(new URL('.env', import.meta.url));
  if (existsSync(env)) process.loadEnvFile(env);
  const config = settings(process.env);
  const server = makeServer(config);
  server.on('error', err => {
    console.error(err.code === 'EADDRINUSE' ? 'Port 3000 is busy. Stop the previous server with Ctrl+C or use PORT=3001 in .env.' : 'Could not start server.');
    process.exitCode = 1;
  });
  server.listen(Number(process.env.PORT || 3000), local, () => {
    console.log('VoiceProof AI   http://' + local + ':' + server.address().port);
    console.log(config.key ? config.profile + ' selected. API calls start only when you click Generate speech.' :
      'Example mode. For live tests add your key to .env, restart and refresh.');
    console.log('Press Ctrl+C to stop.');
  });
}
