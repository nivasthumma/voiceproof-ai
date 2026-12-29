# Demo and release guide

## Local evaluator

Use Node 24, run `npm ci`, then `npm start`. Open the loopback address printed by the server. From the home page choose the evaluation dashboard or the benchmark workspace. Start a pilot by filtering cases, estimating the requests, then confirming the batch. Speech Lab accepts custom prompts for amounts, digit strings, dates, times, decimals, percentages, measurements and names, and offers speed selection for the public baseline voice. Uploaded audio can be reviewed offline. External transcription requires a separate confirmation and a WAV file. Waveforms are drawn from decoded samples. The local evaluator needs an explicit live opt-in and an API key for paid work.

## Public practice and invited listeners

Set `PUBLIC_DEMO=true` to start an additional public listener on `PUBLIC_PORT` (default 8080). The public homepage plays the bundled offline English practice clip. An invitation can provide one recording, a randomized A/B pair, or a read-only aggregate snapshot. Invitations expire after 24 hours, and unused ones are then deleted. To withdraw one sooner, choose **Revoke** under **Open links** on the dashboard. Listening and preference links accept one response each. Generate a different link for each participant. Each link can be forwarded by its recipient; response counts measure completed invitations.

Terminate HTTPS at your reverse proxy and forward only the public port. Preserve the original Host header. Have the proxy set or append the client address in `X-Forwarded-For`, then set `TRUST_PROXY=true` so the 120 requests per minute limit applies to each listener instead of the whole proxy. The portal uses the last address in that header. Leave this off when clients can reach the public port directly, because they could forge the header. Set `PUBLIC_ORIGIN=https://your-domain.example` and restart so generated links point at the public portal. Keep the full evaluator on loopback, access it on the host or through an authenticated SSH tunnel. Anonymous traffic cannot initiate provider calls, enumerate batches or inspect administrative settings.

### Read-only showcase

To host the public challenge without a server, run `node export-showcase.mjs te-b03 hi-b07` with the findings you want to publish. It writes a static site to the ignored `showcase/` folder, which any static host such as Vercel can serve. Answers are compared in the visitor's browser and are not saved. Everything in the folder becomes public, including the clips. The result tables in `showcase-src/index.html` are written by hand, so update them when the evidence changes.

### Container

```powershell
docker build -t voiceproof-ai .
docker volume create voiceproof-data
docker run --name voiceproof -p 127.0.0.1:8080:8080 -v voiceproof-data:/app/local voiceproof-ai
```

This serves the offline public demo at http://127.0.0.1:8080. Configure a reverse proxy for external access. The app stores SQLite data and audio on the named volume. Use one writer process and one persistent volume. The container intentionally exposes only the public port. For operator-driven live experiments and invitations, the native Node deployment provides the loopback admin interface. Stop the process before making a filesystem backup. No managed hosting account is required for local operation.

## Metrics and reports

Dashboard totals cover SQLite benchmark runs. Local uploads, practice recordings, and fictional worked examples have separate workflows. Transcript and listener exact-match denominators include only comparisons with scorable normalized values. Unclear rate divides explicit unclear answers by all responses. Human/transcript disagreement uses scorable pairs. Flagged counts include failed API runs and evaluations marked for review. Latency quantiles use linear interpolation over observed timings; older recordings may have no stage timings. Digit error uses minimum edits divided by reference digits, for digit-only normalized pairs. Name character and token errors compare normalized spelling to the reference, not the acoustic signal.

Use the report selector to download aggregate CSV or JSON or print a scoped report to PDF. Feedback Studio prepares a draft from one stored run with independent repetitions counted by request fingerprint. Public drafts omit imported free text and raw listener text. Private batch JSON contains raw evidence and belongs with the evaluator. Review feedback before sharing.

Use Settings to record a verified credit balance and demo reserve. Configure a verified `CREDITS_PER_RUN_CAP` before launching a reconciled batch. Estimates reserve a ceiling for each planned generation and transcription. Failed or cancelled runs may already have incurred costs. Reconcile against actual billing. Speech Lab requests, including upload transcriptions, each reserve one full ceiling from the same daily limit and reserve.

For deletion, select a batch in Reports and choose **Delete selected batch evidence**. This removes recordings, responses, annotations and related invitations, revokes shared summary snapshots, deletes a pasted message once no other batch uses it, and retains reservation totals. Safer-wording tests are separate batches that repeat the message, so delete those too. Private downloads and backups have their own retention lifecycle.

## Submission rehearsal

1. For a stranger test, open the public practice page. Let the participant operate it independently, then record their actual observations in the local usability log.
2. For a Sarvam demonstration, select an actual stored API recording or explicitly generate one. Show the prompt, play the speech, and show its real transcript and amount comparison. The offline practice exercise demonstrates the workflow only.
3. For product feedback, record the number of fresh generations, the number of independent responses and a reproducible difference. Use the neutral voice labels.
4. Before publishing a recording, review the browser tabs, URL, filenames and visible text. Keep private configuration and invitation tokens out of the published recording.
