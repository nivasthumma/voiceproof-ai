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

## Pending

- Refine native-language written-number coverage with native-speaker evidence.
- Phase 3: durable shared database, hosted listener sessions, analytics with denominators, voice comparisons and budget reconciliation.
- Phase 4: public-safe deployment, report formats, feedback studio, real benchmark evidence and submission materials.

## Requires external input

- Native speakers must validate new prompts. The checkpoint stranger test requires actual independent participants.
- Paid pilot runs require an evaluator action and chosen budget. Beta credit pricing needs verification.
- External publication requires developer approval.
