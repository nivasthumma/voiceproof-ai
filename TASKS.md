# VoiceProof AI checkpoint tracker

## Implemented — Phase 1

- Preserved the local Sarvam TTS → STT pipeline, WAV download, offline upload, fictional example and JSON export.
- Added opt-in live requests, configurable STT model and a health endpoint.
- Added guided entry, offline English listening exercise, six language choices, regional digit parsing and a separate anonymous same-device review tab.
- Saved reports can be downloaded after refresh and deleted individually. Examples and practice clips are excluded.
- Added an optional anonymous usability observation form and a separate downloadable observation log.
- Added npm commands, reproducible install, local build and browser regression coverage.

## Implemented — Phase 2

- Added a benchmark workspace with 123 synthetic cases, six languages, 12 categories, versioned metadata, filters, sorting and validated JSON/CSV import.
- Added deterministic typed comparison and explicit missing, ambiguous and unsupported states.
- Added SQLite storage for runs, audio, annotations and independent responses. Job IDs and request fingerprints support repeat investigations.
- Added a bounded queue with preview, confirmation, concurrency controls, pause/resume/cancel, failed-case retries, daily batch reservations and JSON export.
- Added a searchable failure explorer, blinded listener workflow and mismatch investigator.
- Verification: unit, mocked HTTP, SQLite reopen and mobile browser workflows. No live calls used in verification.

## Implemented — Phase 3

- Evidence dashboard with sample counts, language/category breakdowns, disagreement rates, latency percentiles, daily trends and normalized error counts.
- Side-by-side audio comparisons, randomized blind A/B preferences, expiring individual review links, anonymous submissions, and SQLite-backed retention.
- Manual balance reconciliation and demo reserve protection for batch admission.

## Implemented — Phase 4

- Public practice and invitation portal, aggregate shareable reports, CSV/JSON downloads, browser PDF printing and evidence-based feedback drafts.
- Docker packaging, offline CI checks, responsive dashboard, optional dark theme and demo/deployment guide.

## Implemented — Follow-up

- Speech Lab requests share the daily credit limit and demo reserve with batches.
- Open invitations can be listed and revoked individually. Expired invitations are deleted.
- Shared summaries open as a readable report.
- Custom Speech Lab prompts support every benchmark value type.
- Check my message tests every amount, number, date and time in a pasted message and offers safer wording.
- Findings, listening sessions, word-for-word checks, tested fixes and a public challenge page.

## Remaining product scope

- Hosted database supports a single SQLite writer. Multi-instance PostgreSQL deployment requires a storage adapter.
- Broader language normalization needs native review. Verified beta price schedules, real feedback and live pilot statistics require operator evidence.
- A read-only showcase is live at https://voiceproof-ai.vercel.app. Hosting the full app needs a server with persistent storage.
- Cross-browser/device accessibility review remains a release activity.

## Requires external input

- Native speakers must validate new prompts. The checkpoint stranger test requires actual independent participants.
- Paid pilot runs require an evaluator action and chosen budget. Beta credit pricing needs verification.
- External publication requires developer approval.
