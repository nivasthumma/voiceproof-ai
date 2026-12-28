const prefix = 'voiceproof.report.v1.';
export function storeReport(storage, report) {
  if (!['sarvam', 'local-file'].includes(report.source) || !report.id) throw new Error('Only recorded tests can be saved.');
  storage.setItem(prefix + report.id, JSON.stringify(report));
}
export function listReports(storage) {
  const records = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key?.startsWith(prefix)) continue;
    const report = JSON.parse(storage.getItem(key));
    records.push(report);
  }
  return records.sort((a,b) => b.created.localeCompare(a.created));
}
export function removeReport(storage,id) { storage.removeItem(prefix + id); }
