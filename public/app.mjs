import {cases} from './cases.mjs';
import {wholeAmount, transcriptAmount, assess} from './score.mjs';

const $ = id => document.getElementById(id);
const show = (id, on) => { $(id).hidden = !on; };
const put = (id, value) => { $(id).textContent = value; };
const money = value => value === null ? 'Unclear' : '₹' + value.toLocaleString('en-IN');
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
    $('case').add(new Option(item.id.toUpperCase() + ' · ' + money(item.expected), item.id));
  });
}
function clearAudio() {
  for (const id of ['audio','blindAudio']) {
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
  const source = $('mode').value;
  const example = source === 'example';
  const reviews = session?.reviews || [];
  const extracted = transcriptAmount(session?.transcript);
  const mark = document.createElement('mark');
  mark.textContent = money(c.expected);
  const [prefix, suffix] = c.text.split(mark.textContent);
  $('prompt').replaceChildren(prefix, mark, suffix || '');
  put('expected', money(c.expected));
  put('asr', !session ? '—' : extracted === null ? (session.transcript ? 'Read manually' : 'Unavailable') : money(extracted));
  $('asr').classList.toggle('warn', extracted !== null && extracted !== c.expected);
  const result = assess(c.expected, extracted, reviews);
  put('reviewLabel', reviews.length > 1 ? 'Listeners who matched' : 'Blind listener');
  put('human', reviews.length > 1 ? result.matched + ' of ' + reviews.length : reviews.length ? money(reviews[0]) : '—');
  $('human').classList.toggle('warn', result.different + result.unclear > 0);
  put('outcome', session ? result.title : source === 'file' ? 'Load a recording' : 'Waiting for audio');
  put('why', session ? result.note : source === 'file' ? 'Choose a file that matches this prompt. It stays in your browser.' :
    'The transcript and listener response will appear here after each step.');
  $('verdict').className = session ? result.level : '';
  show('details', Boolean(session));
  put('evidence', 'Transcript — ' + (session?.transcript || 'Unavailable'));
  put('answers', 'Answers — ' + (reviews.map(money).join(', ') || 'Pending'));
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
    source === 'file' ? 'Local recording. Audio and any pasted transcript stay on this device. Verify that the file matches your selected prompt.' :
    status.configured ? status.profile + ' · Sarvam receives the selected test sentence and the generated audio. Check your voice settings before running.' :
    'No key configured. Follow the local setup below, or select “My audio file” for an offline review.');
  render();
}
function attach(blob, data) {
  clearAudio();
  session = {...data, id:crypto.randomUUID(), created:new Date().toISOString(), reviews:[]};
  unsaved = true;
  url = URL.createObjectURL(blob);
  $('audio').src = url;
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
function setBusy(busy) {
  for (const id of ['mode','language','case','generate','start','export']) $(id).disabled = busy;
  put('generate', busy ? 'Generating and transcribing…' : 'Generate speech');
}
$('generate').onclick = async () => {
  if (!replaceOK()) return;
  setBusy(true);
  message();
  try {
    const response = await fetch('/api/run', {method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({id:current().id})});
    const data = await response.json();
    if (!response.ok) return message(data.error || 'No result. Check the server.');
    const audio = Uint8Array.from(atob(data.audio), ch => ch.charCodeAt(0));
    attach(new Blob([audio], {type:'audio/wav'}), {source:'sarvam', profile:data.profile, transcript:data.transcript});
    if (data.warning) message(data.warning);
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
  if (!replaceOK()) return;
  message();
  attach(file, {source:'local-file', profile:'User-provided recording', transcript:$('manual').value.trim() || null});
  $('file').value = $('manual').value = '';
};
$('start').onclick = () => {
  if (!url) return;
  $('audio').pause();
  show('lab', false);
  show('blind', true);
  show('listen', true);
  show('saved', false);
  show('invalid', false);
  $('amount').value = '';
  $('blindAudio').src = url;
  for (const id of ['amount','submit','unclear']) $(id).disabled = true;
  $('listenerTitle').focus();
  window.scrollTo(0, 0);
};
$('blindAudio').onended = () => {
  for (const id of ['amount','submit','unclear']) $(id).disabled = false;
  $('amount').focus();
};
function saveResponse(value) {
  $('blindAudio').pause();
  session.reviews.push(value);
  unsaved = true;
  show('listen', false);
  show('saved', true);
  $('return').focus();
}
$('answer').onsubmit = event => {
  event.preventDefault();
  if ($('submit').disabled || $('listen').hidden) return;
  const value = wholeAmount($('amount').value);
  if (value === null) {
    show('invalid', true);
    put('invalid', 'Use whole rupees in digits or choose “I couldn’t tell”.');
  } else saveResponse(value);
};
$('unclear').onclick = () => saveResponse(null);
$('return').onclick = $('cancel').onclick = () => {
  $('blindAudio').pause();
  $('blindAudio').removeAttribute('src');
  $('blindAudio').load();
  show('blind', false);
  show('lab', true);
  render();
  $('start').focus();
};
$('export').onclick = () => {
  if (!session) return;
  const sample = session.source === 'illustration';
  const extracted = transcriptAmount(session.transcript);
  const item = current();
  const report = {project:'VoiceProof AI', illustrativeOnly:sample, ...session, testCase:item,
    currency:'INR', transcriptAmount:extracted, assessment:assess(item.expected, extracted, session.reviews),
    interpretation:'Null answer means unclear. Null transcript amount requires manual review. Disagreement alone does not identify a cause.'};
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(report,null,2)], {type:'application/json'}));
  link.download = 'voiceproof-' + (sample ? 'EXAMPLE' : session.id) + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 2000);
  unsaved = false;
};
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
}
init();
