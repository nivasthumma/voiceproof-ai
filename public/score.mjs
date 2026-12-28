function digits(s) {
  const starts = [0x0966, 0x0be6, 0x0c66, 0x0ce6, 0x0d66];
  return s.replace(/[०-९௦-௯౦-౯೦-೯൦-൯]/gu, digit => {
    const code = digit.codePointAt(0);
    return String(code - starts.find(start => code >= start && code < start + 10));
  });
}
export function wholeAmount(input) {
  const value = digits(input.trim()).replace(/^₹\s*/, '');
  if (!/^(?:[0-9]+|[1-9][0-9]{0,2}(?:,[0-9]{3})+|[1-9][0-9]?(?:,[0-9]{2})+,[0-9]{3})$/.test(value)) return null;
  const number = Number(value.replaceAll(',', ''));
  return Number.isSafeInteger(number) && number <= 999999999 ? number : null;
}
// Conservative heuristic for our single-amount prompts only. Unclear cases stay unscored.
export function transcriptAmount(input) {
  if (!input) return null;
  const s = digits(input);
  if (/[+\-−]\s*₹?\s*\d|[.]\s*\d|\d\s*[.]\s*\d|\d\s*%|\d\s*(?:thousand|hundred|lakh|crore|हज़ार|हजार|लाख|వేల|లక్ష)/iu.test(s)) return null;
  const found = [...s.matchAll(/[0-9]+(?:,[0-9]+)*/g)];
  if (found.length !== 1 || /\p{Nd}/u.test(s.replace(/[0-9]/g,''))) return null;
  const {0: token, index} = found[0];
  const before = s[index - 1] || '';
  const after = s[index + token.length] || '';
  if (/[\p{L}\p{N}_]/u.test(before + after)) return null;
  return wholeAmount(token);
}
export function assess(expected, transcript, reviews, noun = 'amount') {
  const count = reviews.length;
  const matched = reviews.filter(n => n === expected).length;
  const unclear = reviews.filter(n => n === null).length;
  const different = count - matched - unclear;
  function result(level, title, note) {
    return {level, title, note, count, matched, different, unclear};
  }
  if (!count) return result('wait', 'Ready for a listener', 'Hide the prompt before passing the device to someone else.');
  if (different || unclear) {
    return result('flag', 'Review the audio', 'At least one listener heard another ' + noun + ' or was unsure. Replay the clip and get an independent second opinion.');
  }
  if (transcript === null) return result('wait', 'Check the transcript manually', 'Listeners heard the expected ' + noun + '. No single transcript ' + noun + ' could be confirmed.');
  if (transcript !== expected) return result('flag', 'Check the transcript', 'The listener responses match the prompt. The transcript differs. Verify the recording before attributing an error.');
  return result('ok', noun === 'amount' ? 'Amounts agree' : 'Values agree', 'The prompt, transcript and listener responses agree for this clip.');
}
