import {wholeAmount} from './score.mjs';
const $ = id => document.getElementById(id);
const token = location.hash.slice(1);
const channel = /^[a-f0-9-]{36}$/.test(token) ? new BroadcastChannel('vp-' + token) : null;
let typed = false;
let ready = false, submitted = false, clipURL;
function error(text) { $('invalid').hidden = false; $('invalid').textContent = text; }
const timeout = setTimeout(() => error('This review has expired. Ask the evaluator to start another review.'), 6000);
channel?.addEventListener('message', ({data}) => {
  if (data.type === 'clip' && data.clip instanceof Blob && !clipURL) {
    typed = data.typed === true;
    if(typed){
      $('listenerTitle').textContent='What detail did you hear?';
      $('listen').querySelector('h1 + p').textContent='Play the clip and enter the critical value, including any unit or leading zero.';
      $('amount').parentElement.firstChild.textContent='Your response';
      $('amount').inputMode='text'; $('amount').placeholder=''; $('amount').maxLength=150;
    }
    clearTimeout(timeout);
    clipURL = URL.createObjectURL(data.clip);
    $('blindAudio').src = clipURL;
    $('invalid').hidden = true;
  }
  if (data.type === 'saved') {
    $('listen').hidden = true; $('saved').hidden = false; $('return').focus();
  }
});
channel?.postMessage({type:'ready'});
$('blindAudio').onerror = () => error('This recording could not be played. Return it to the evaluator.');
$('blindAudio').onended = () => {
  ready = true;
  for (const id of ['submit','unclear','amount']) $(id).disabled = submitted;
  if (!submitted) $('amount').focus();
};
function submit(value) {
  if (!ready || submitted) return;
  submitted = true;
  for (const id of ['submit','unclear','amount']) $(id).disabled = true;
  $('blindAudio').pause();
  channel.postMessage({type:'answer',value});
}
$('answer').onsubmit = e => {
  e.preventDefault();
  const value = typed ? $('amount').value.trim() : wholeAmount($('amount').value);
  if (value === null) return error('Enter a whole rupee amount in digits, or select “I couldn’t tell”.');
  submit(value);
};
$('unclear').onclick = () => submit(null);
$('return').onclick = $('cancel').onclick = () => { channel?.postMessage({type:'finish'}); window.close(); };
window.addEventListener('pagehide', () => { channel?.close(); if (clipURL) URL.revokeObjectURL(clipURL); });
