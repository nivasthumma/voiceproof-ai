import {storeReport,listReports,removeReport} from './archive.mjs';
import {cases} from './cases.mjs';
import {transcriptAmount, assess} from './score.mjs';
import {evaluate, normalize} from './evaluate.mjs';

const $ = id => document.getElementById(id);
const show = (id, on) => { $(id).hidden = !on; };
const put = (id, value) => { $(id).textContent = value; };
const money = value => value === null ? 'Unclear' : '₹' + value.toLocaleString('en-IN');
// Built-in cases hold whole-rupee numbers. Custom cases hold text plus a valueType.
const display = (item, value) => !item.valueType ? money(value) : value === null ? 'Unclear' : (item.valueType === 'currency' && /^\d/.test(value) ? '₹' : '') + value;
function score(item, transcript, reviews) {
  if (!item.valueType) {
    const extracted = transcriptAmount(transcript);
    return {extracted, mismatch:extracted !== null && extracted !== item.expected, result:assess(item.expected, extracted, reviews)};
  }
  const e = evaluate(item, transcript, reviews);
  return {extracted:e.machine.value, mismatch:e.matched === false,
    result:assess(true, e.matched, e.votes, item.valueType === 'currency' ? 'amount' : 'value')};
}
const current = () => cases.find(c => c.id === $('case').value);
let status = {configured:false}, session, url, unsaved = false;
const replaceOK = () => !unsaved || confirm('Replace the current test? Export first if you want to keep the answers.');
function message(text = '') {
  put('message', text);
  show('message', Boolean(text));
}
function optionsFor(language) {
  $('case').replaceChildren();
  cases.filter(c => c.language === language).forEach(item => {
    $('case').add(new Option((item.valueType ? 'Custom' : item.id.toUpperCase()) + ' · ' + display(item, item.expected), item.id));
  });
}
function clearAudio() {
  closeReview(); recording = null;
  for (const id of ['audio']) {
    $(id).pause();
    $(id).removeAttribute('src');
    $(id).load();
  }
  if (url) URL.revokeObjectURL(url);
  url = undefined;
  $('saveClip').removeAttribute('href');
  show('media', false);
}
function render() {
  const c = current();
  show('customEditor',$('mode').value!=='example');
  show('transcribeUpload',Boolean(status.configured && session?.source==='local-file' && recording && !session.transcript));
  put('progress', session?.reviews.length ? '4 of 4 · Compare results' : url ? '3 of 4 · Listen and answer' : '1–2 of 4 · Choose a test, then generate or load audio');
  $('persist').disabled = !session || !['sarvam','local-file'].includes(session.source);
  const source = $('mode').value;
  const example = source === 'example';
  const reviews = session?.reviews || [];
  const {extracted, mismatch, result} = score(c, session?.transcript, reviews);
  const mark = document.createElement('mark');
  mark.textContent = c.valueType ? c.expected : money(c.expected);
  const at = c.text.indexOf(mark.textContent);
  if(at<0)put('prompt',c.text);else $('prompt').replaceChildren(c.text.slice(0,at), mark, c.text.slice(at+mark.textContent.length));
  put('expected', display(c, c.expected));
  put('asr', !session ? '—' : extracted === null ? (session.transcript ? 'Read manually' : 'Unavailable') : display(c, extracted));
  $('asr').classList.toggle('warn', mismatch);
  put('reviewLabel', reviews.length > 1 ? 'Listeners who matched' : 'Blind listener');
  put('human', reviews.length > 1 ? result.matched + ' of ' + reviews.length : reviews.length ? display(c, reviews[0]) : '—');
  $('human').classList.toggle('warn', result.different + result.unclear > 0);
  put('outcome', session ? result.title : source === 'file' ? 'Load a recording' : 'Waiting for audio');
  put('why', session ? result.note : source === 'file' ? 'Choose a file that matches this prompt. It stays in your browser.' :
    'The transcript and listener response will appear here after each step.');
  $('verdict').className = session ? result.level : '';
  show('details', Boolean(session));
  put('evidence', 'Transcript — ' + (session?.transcript || 'Unavailable'));
  put('answers', 'Answers — ' + (reviews.map(v => display(c, v)).join(', ') || 'Pending'));
  $('export').disabled = !session;
  put('export', example ? 'Export example JSON ↓' : 'Export report ↓');
  $('start').disabled = !url;
  put('start', !example && reviews.length ? 'Another listener →' : 'Start review →');
  put('hint', example ? 'Load a real clip to start a listening test.' : url ?
    'Click first, then hand the device to a new listener. The prompt will be hidden.' : 'You’ll need a clip to start. Keep the prompt hidden from listeners.');
}
function reset() {
  clearAudio();
  message();
  unsaved = false;
  session = null;
  $('file').value = $('manual').value = '';
  $('details').open = false;
  const source = $('mode').value;
  const example = source === 'example';
  if (example) {
    $('language').selectedIndex = 0;
    optionsFor($('language').value);
    session = {source:'illustration', profile:'Fictional example', transcript:'Mee bill ₹15,000. Friday lopu pay cheyandi.', reviews:[1500]};
  }
  for (const id of ['case','language']) $(id).disabled = example;
  show('example', example);
  show('files', source === 'file');
  show('online', source === 'live');
  show('setup', !status.configured);
  $('generate').disabled = !status.configured;
  put('live', status.configured ? 'Try a live test →' : 'Set up Sarvam →');
  put('notice', example ? 'Worked example only. The transcript and answer are fictional. No audio was generated or credits used.' :
    source === 'file' ? 'Local recording. Audio stays on this device unless you choose external transcription. Verify that the file matches your selected prompt.' :
    status.configured ? status.profile + ' · Sarvam receives the selected test sentence and the generated audio. Check your voice settings before running.' :
    'No key configured. Follow the local setup below, or select “My audio file” for an offline review.');
  render();
}
function attach(blob, data) {
  clearAudio();
  session = {...data, id:crypto.randomUUID(), created:new Date().toISOString(), reviews:[]};
  unsaved = true;
  recording = blob;
  url = URL.createObjectURL(blob);
  $('audio').src = url;
  drawWave(blob);
  put('timings',data.ttsMs===undefined?'':'Generation '+data.ttsMs+' ms · Transcription '+data.sttMs+' ms');

  $('audio').onerror = () => {
    if (url && $('audio').getAttribute('src') === url) {
      message('This recording could not be played. Choose a browser-compatible file.');
      clearAudio();
      session = null;
      unsaved = false;
      render();
    }
  };
  show('media', true);
  show('saveClip', data.source === 'sarvam');
  if (data.source === 'sarvam') {
    $('saveClip').href = url;
    $('saveClip').download = 'voiceproof-' + session.id + '.wav';
  }
  render();
}
async function drawWave(blob) {
  const canvas=$('wave');canvas.hidden=true;
  if(!window.AudioContext)return;
  const ctx=new AudioContext();
  try{
    const decoded=await ctx.decodeAudioData(await blob.arrayBuffer());
    if(recording!==blob)return;
    const samples=decoded.getChannelData(0), pen=canvas.getContext('2d');
    pen.clearRect(0,0,canvas.width,canvas.height);pen.strokeStyle='#087f5b';pen.beginPath();
    for(let x=0;x<canvas.width;x++){
      const start=Math.floor(x*samples.length/canvas.width),end=Math.floor((x+1)*samples.length/canvas.width);
      let lo=0,hi=0;for(let i=start;i<end;i++){lo=Math.min(lo,samples[i]);hi=Math.max(hi,samples[i]);}
      pen.moveTo(x,36-35*hi);pen.lineTo(x,36-35*lo);
    }
    pen.stroke();canvas.hidden=false;
  }catch{canvas.hidden=true;}finally{await ctx.close();}
}
function setBusy(busy) {
  for (const id of ['mode','language','case','generate','start','export','voice','pace','addPrompt']) $(id).disabled = busy;
  put('generate', busy ? 'Generating and transcribing…' : 'Generate speech');
}
$('voice').onchange=()=>show('paceField',$('voice').value==='baseline');
const hints = {currency:'For example 1500 or 1500.75.',digits:'Digits only, including leading zeros. For example 007401.',
  date:'Use YYYY-MM-DD. Say DD/MM/YYYY in the prompt if its date could be read either way.',time:'For example 11:45 PM or 23:45.',decimal:'For example 0.005.',
  percent:'For example 12.75%.',measure:'Include the unit: kg, g, litres or ml. For example 2.5 kg.',name:'Spell the name exactly as it appears in the prompt.'};
const hint = () => put('customHint', hints[$('customType').value]);
$('customType').onchange = hint; hint();
$('addPrompt').onclick=()=>{
  const text=$('customText').value.trim(),expected=$('customExpected').value.trim(),valueType=$('customType').value;
  if(!text||normalize(expected,valueType).state!=='ok')return message('Enter a prompt and an expected value. '+hints[valueType]);
  message();
  if(!replaceOK())return;
  const language=$('language').value,id='custom-'+crypto.randomUUID();
  cases.push({id,language,label:current().label,text,expected,valueType,acceptedVariants:[],datasetVersion:'custom',validation:'User provided'});
  optionsFor(language);$('case').value=id;unsaved=false;$('case').dispatchEvent(new Event('change'));
};
$('transcribeUpload').onclick=async()=>{
  if(!recording||!confirm('Send this WAV to Sarvam for one paid transcription request?'))return;
  const original=session;$('transcribeUpload').disabled=true;
  try{
    const res=await fetch('/api/transcribe?language='+encodeURIComponent(current().language),{method:'POST',headers:{'Content-Type':'audio/wav'},body:recording});
    const data=await res.json();if(session!==original)return;
    if(!res.ok)throw Error(data.error);
    session.transcript=data.transcript;session.transcriptSource='sarvam';unsaved=true;render();
  }catch(e){message(e.message);}finally{$('transcribeUpload').disabled=false;}
};
$('generate').onclick = async () => {
  if (!replaceOK()) return;
  setBusy(true);
  message();
  try {
    const response = await fetch('/api/run', {method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({id:current().id,custom:current().id.startsWith('custom-')?{text:current().text,language:current().language}:undefined,profile:$('voice').value,pace:$('voice').value==='baseline'?Number($('pace').value):undefined})});
    const data = await response.json();
    if (!response.ok) return message(data.error || 'No result. Check the server.');
    const audio = Uint8Array.from(atob(data.audio), ch => ch.charCodeAt(0));
    attach(new Blob([audio], {type:'audio/wav'}), {source:'sarvam', profile:data.profile, pace:$('voice').value==='baseline'?Number($('pace').value):null, transcript:data.transcript, ttsMs:data.ttsMs, sttMs:data.sttMs, apiWarnings:data.apiWarnings});
    const notes = [data.warning, data.apiWarnings && 'Service warnings: ' + data.apiWarnings.join(' | ')].filter(Boolean);
    if (notes.length) message(notes.join(' '));
  } catch {
    message('Could not read the response. Check your server and connection before trying again.');
  } finally {
    setBusy(false);
    render();
  }
};
$('load').onclick = () => {
  const file = $('file').files[0];
  if (!file || !file.size || file.size > 10 * 1024 * 1024) return message('Choose a recording under 10 MB.');
  if (file.type && !file.type.startsWith('audio/')) return message('Choose an audio recording.');
  if (!replaceOK()) return;
  message();
  attach(file, {source:'local-file', profile:'User-provided recording', transcript:$('manual').value.trim() || null});
  $('file').value = $('manual').value = '';
};
let channel, recording, reviewWindow;
function closeReview() {
  channel?.close(); channel = null;
  reviewWindow?.close(); reviewWindow = null;
}
function startReview() {
  if (!recording) return;
  closeReview();
  $('audio').pause();
  const token = crypto.randomUUID();
  channel = new BroadcastChannel('vp-' + token);
  const run = session, typed = Boolean(current().valueType);
  let answered = false;
  channel.onmessage = ({data}) => {
    if (run !== session) return;
    if (data.type === 'ready') channel.postMessage({type:'clip',typed,clip:recording});
    if (data.type === 'finish') { closeReview(); render(); $('start').focus(); }
    if (data.type !== 'answer' || answered) return;
    const text = typeof data.value === 'string' && data.value.trim() && data.value.length <= 150;
    if (!(data.value === null || typed && text || !typed && Number.isSafeInteger(data.value) && data.value >= 0 && data.value <= 999999999)) return;
    answered = true;
    session.reviews.push(data.value);
    unsaved = true;
    render();
    channel.postMessage({type:'saved'});
  };
  reviewWindow = window.open('/listen#' + token, '_blank');
  if (!reviewWindow) { closeReview(); message('Allow this local app to open the listener tab, then try again.'); }
  else reviewWindow.opener = null;
}
$('start').onclick = startReview;
function makeReport() {
  const item = current(), {extracted, result} = score(item, session.transcript, session.reviews);
  return {project:'VoiceProof AI', illustrativeOnly:['illustration','practice'].includes(session.source), ...session,
    testCase:item, ...(item.valueType ? {transcriptValue:extracted} : {currency:'INR', transcriptAmount:extracted}), assessment:result,
    interpretation:'Null answer means unclear. Null transcript amount or value requires manual review. Disagreement alone does not identify a cause.'};
}
function download(report) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(report,null,2)], {type:'application/json'}));
  link.download = 'voiceproof-' + (report.illustrativeOnly ? 'EXAMPLE' : report.id) + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 2000);
}
$('export').onclick = () => { if (session) { download(makeReport()); unsaved = false; } };
function history() {
  const box = $('records');
  try {
    const reports = listReports(localStorage);
    box.replaceChildren();
    if (!reports.length) box.textContent = 'No results yet.';
    for (const report of reports) {
      const row = document.createElement('article');
      const title = document.createElement('p');
      title.textContent = [report.testCase.label, report.testCase.id.toUpperCase(), report.assessment.title,
        report.source === 'sarvam' ? 'Live API' : 'Local recording', report.reviews.length + ' responses',
        new Date(report.created).toLocaleString()].join(' · ');
      const get = document.createElement('button'), del = document.createElement('button');
      get.textContent = 'Download JSON'; get.onclick = () => download(report);
      del.textContent = 'Delete'; del.onclick = () => {
        if (confirm('Delete this saved report from this browser?')) { removeReport(localStorage,report.id); history(); }
      };
      row.append(title,get,del); box.append(row);
    }
  } catch { box.textContent = 'Saved reports could not be read in this browser.'; }
}
$('persist').onclick = () => {
  try { storeReport(localStorage,makeReport()); unsaved = false; history(); message('Report saved on this device.'); }
  catch { message('Could not save locally. Download the JSON report to keep it.'); }
};
function openLab() { show('home',false); show('lab',true); }
$('create').onclick = () => { openLab(); $('mode').focus(); };
$('explore').onclick = () => { openLab(); history(); $('history').scrollIntoView(); };
$('homeLink').onclick = () => { show('lab',false); show('home',true); $('practice').focus(); };
window.addEventListener('beforeunload', event => {
  if (unsaved) { event.preventDefault(); event.returnValue = true; }
});
async function init() {
  try {
    status = await (await fetch('/api/status')).json();
    put('lamp', status.configured ? 'Key configured' : 'Local session');
    $('lamp').classList.toggle('active', status.configured);
  } catch { put('lamp','Server unavailable'); }
  for (const [code,label] of new Map(cases.map(c => [c.language,c.label]))) {
    $('language').add(new Option(label,code));
  }
  optionsFor($('language').value);
  $('mode').disabled = false;
  $('mode').value = status.configured ? 'live' : 'example';
  let previous;
  function change(id) {
    if (previous && !replaceOK()) { $(id).value = previous[id]; return; }
    if (id === 'language') optionsFor($('language').value);
    reset();
    previous = Object.fromEntries(['mode','language','case'].map(key => [key, $(key).value]));
  }
  for (const id of ['mode','language','case']) $(id).onchange = () => change(id);
  $('live').onclick = () => { $('mode').value = 'live'; change('mode'); };
  change('mode');
  history();
  $('practice').onclick = async () => {
    if (!replaceOK()) return;
    try {
      const response = await fetch('/practice.wav');
      if (!response.ok) throw Error();
      const blob = await response.blob();
      $('mode').value = 'file'; $('language').value = 'en-IN'; optionsFor('en-IN');
      reset(); previous = {mode:'file', language:'en-IN', case:'en-01'};
      attach(blob,{source:'practice',profile:'Offline English practice',transcript:null});
      put('notice','Practice recording generated offline. This exercise is excluded from benchmark results.');
      startReview(); openLab();
    } catch { openLab(); message('Could not load the practice recording. Try your own audio file.'); }
  };
}
const notesKey = 'vp.usability.v1';
$('observe').onsubmit = event => {
  event.preventDefault();
  try {
    const notes = JSON.parse(localStorage.getItem(notesKey) || '[]');
    notes.push({date:new Date().toISOString(), ...Object.fromEntries(new FormData(event.target))});
    localStorage.setItem(notesKey,JSON.stringify(notes)); event.target.reset(); put('observationStatus','Observation saved.');
  } catch { put('observationStatus','Could not save the observation on this device.'); }
};
$('exportNotes').onclick = () => {
  try { download({id:'usability',observations:JSON.parse(localStorage.getItem(notesKey) || '[]')}); }
  catch { put('observationStatus','Could not read the observation log.'); }
};
init();
