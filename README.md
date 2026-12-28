<h1 align="center">
  <img src="docs/voiceproof.svg" width="100%" alt="VoiceProof AI — Did the voice add a zero? In this fictional example, the script says ₹1,500 and the transcript says ₹15,000. What did the listener hear?">
</h1>

<p align="center">
  <a href="#quick-start"><strong>Quick start</strong></a> &nbsp; · &nbsp;
  <a href="#blind-review"><strong>Blind review</strong></a> &nbsp; · &nbsp;
  <a href="#test-cases"><strong>Test cases</strong></a> &nbsp; · &nbsp;
  <a href="#reading-a-report"><strong>Reading a report</strong></a>
</p>

**VoiceProof AI** checks whether people hear the right amount in multilingual bill reminders. Sarvam generates and transcribes the speech. A listener hears the clip without seeing the script or transcript. VoiceProof compares all three amounts.

> “Mee bill ₹1,500. Friday lopu pay cheyandi.”
>
> *Your bill is ₹1,500. Please pay by Friday.*

In this **fictional example**, the transcript says **₹15,000**. Did the voice say the wrong amount, or did the transcription change it?

<details>
<summary><strong>🎧 Reveal what the listener heard</strong></summary>

The listener entered **₹1,500**. Their answer matches the script, so VoiceProof suggests **Check the transcript**.

In a real test, replay the clip for a second listener. A transcript alone can’t tell you where the extra zero came from.

</details>

## Quick start

With [Node.js 22.13+](https://nodejs.org/en/download) and [Git](https://git-scm.com/downloads), run these commands in PowerShell or a terminal. No packages or API key are needed for the example.

```sh
git clone https://github.com/nivasthumma/voiceproof-ai.git
cd voiceproof-ai
npm install
npm start
```

Open **[127.0.0.1:3000](http://127.0.0.1:3000/)**. Choose **Try a listening test** for a prerecorded English exercise, **Create a speech test** for the lab, or **Explore benchmark results** for saved reports. With the example environment file the default address is http://127.0.0.1:3001.

| Source | What you can do | Where the data goes |
| --- | --- | --- |
| **Worked example** | Explore the extra-zero case and export fictional results. | Stays in the browser. |
| **My audio file** | Load a recording of a selected prompt and optionally paste a transcript. | Stays in the browser. |
| **Sarvam API** | Generate speech and transcribe the same WAV. | Sarvam receives the prompt and generated audio. Uses API credits. |

<details>
<summary><strong>Connect Sarvam for a live test</strong></summary>

Get an [Indus API key](https://indus.sarvam.ai/key-management) and check your credits. Create your local settings file once. Skip this step if you already have a `.env` file.

| Shell | Command |
| --- | --- |
| Windows PowerShell | `Copy-Item .env.example .env` |
| macOS or Linux | `cp .env.example .env` |

1. Open `.env` and paste the key after `SARVAM_API_KEY=`. Set `ENABLE_LIVE_API=true` to enable the Generate speech button.
2. Start with the public voice in the template, or set a matching `SARVAM_TTS_MODEL` and `SARVAM_SPEAKER` pair.
3. Save, stop the server with Ctrl+C, run `node server.mjs` again and refresh the page.
4. Choose **Sarvam API → Telugu + English → TE-01 → Generate speech**. Each run makes one [speech generation](https://docs.sarvam.ai/api/api-guides-tutorials/text-to-speech/rest-api) request and, if successful, one [transcription](https://docs.sarvam.ai/api/api-guides-tutorials/speech-to-text/rest-api) request.

If transcription fails, you can still review the recording.

</details>

## Blind review

1. **Hide the answer.** Generate a clip or load your own. Click **Start review** before handing the device to a listener.
2. **Ask one question.** “What amount did you hear?” After the clip ends, the listener enters whole rupees or chooses **I couldn’t tell**.
3. **Compare answers.** Take the device back, select **Return to lab** and open **Review evidence**. Use **Another listener** to repeat the test with the same audio.
4. **Save the evidence.** Click **Export report** before switching cases. For generated speech, **Save WAV locally** downloads the matching audio. The JSON and WAV filenames share an ID.

## Test cases

**Does the writing system change what people hear?** Start with two versions of the same reminder. Keep the voice fixed, vary the playback order and hide the amounts from listeners.

| Case | Script | Prompt |
| --- | --- | --- |
| `TE-01` | Latin | Mee bill ₹1,500. Friday lopu pay cheyandi. |
| `TE-02` | Telugu + Latin | మీ బిల్లు ₹1,500. Friday లోపు pay చేయండి. |

Then hold the wording steady and change the amount. Compare **₹1,050**, **₹1,500** and **₹15,000** across Telugu + English, Hindi + English and English. [Explore all 13 prompts →](public/cases.mjs)

## Reading a report

| VoiceProof suggests | What happened |
| --- | --- |
| **Amounts agree** | The transcript and every listener match the script. |
| **Check the transcript** | Every listener matches the script, but the extracted amount differs. |
| **Review the audio** | At least one person heard a different amount or was unsure. |
| **Check the transcript manually** | Listeners agree with the script, but the transcript is missing or the parser can’t isolate one amount. |

The [parser](public/score.mjs) looks for one whole-rupee amount and accepts digits such as `1500`, `౧౫౦౦` and `१५००`. Check words, decimals and multiple numbers by hand. A single disagreement is a reason to investigate.

<details>
<summary><strong>What’s in the JSON export?</strong></summary>

This excerpt comes from the fictional worked example. In a listening test, a `null` entry in `reviews` means the listener chose **I couldn’t tell**.

```json
{
  "illustrativeOnly": true,
  "source": "illustration",
  "transcript": "Mee bill ₹15,000. Friday lopu pay cheyandi.",
  "transcriptAmount": 15000,
  "reviews": [1500],
  "currency": "INR"
}
```

</details>

## Development

Run the [offline tests](test/voiceproof.test.mjs) with `node --test`. They use simulated API responses and a local HTTP server. No credits are required.

| File | Responsibility |
| --- | --- |
| [server.mjs](server.mjs) | Serves the local app and keeps the Sarvam key on the server. |
| [public/app.mjs](public/app.mjs) | Handles playback, blind reviews and JSON exports. |
| [public/cases.mjs](public/cases.mjs) | Defines prompts, languages and expected amounts. |
| [public/score.mjs](public/score.mjs) | Extracts amounts and compares independent answers. |

<details>
<summary><strong>Setup and troubleshooting</strong></summary>

- **Using a ZIP?** Extract it, open the folder containing `server.mjs` in VS Code, then run `node server.mjs` in **Terminal → New Terminal**.
- **Port in use?** Set `PORT=3001` in `.env`, restart the server and open the address printed in the terminal.
- **No audio?** Check your key, credits and model–speaker pairing. “Key configured” only confirms that the server found a key. Existing environment variables take precedence over `.env`.
- **Answer buttons disabled?** Play the entire clip once to unlock them.

</details>

**Privacy** · Reviews happen on one device. Unsaved answers live in the browser tab. Saved reports and optional usability observations remain in browser storage for this origin and does not verify listener identities. Keep the server local, use synthetic reminders and keep credentials, recordings and reports out of Git.

---

<p align="center">Built by <a href="https://github.com/nivasthumma">@nivasthumma</a> for the <a href="https://www.sarvam.ai/year-end-hackathon">Sarvam Year-End Hackathon</a></p>


## December 27 checkpoint

The standalone listener tab receives a recording over a random same-device channel. It loads no case library, expected answer, transcript or earlier responses. Keep the evaluator tab open. The included English practice recording uses offline Windows speech synthesis and is excluded from saved benchmarks. Tamil, Kannada and Malayalam bill prompts are also available. Regional text needs native-speaker validation.

Use **Save report on this device** after collecting answers. Saving again updates that run. Open **Explore benchmark results** to download or delete individual reports. Each report contains its run ID, source, case, dataset version, raw transcript, normalized amount, listener answers and assessment. Audio is session-only. Browser history is specific to the browser profile and port. Clearing site data removes saved reports and observations. A new independent listener must use a new review tab. Same-device handoff relies on the evaluator controlling the lab tab.

### Development commands

```powershell
npm install
npm run dev
npm test
npx playwright install chromium
npm run test:browser
npm run build
npm start
```

The build copies the deployable local server and allowlisted assets to `dist/`. Run `node dist/server.mjs` to use that copy, supplying environment variables or a private `dist/.env`. `GET /health` checks server availability. The administrator interface is local. Expiring public review links use the separate listener portal. See [TASKS.md](TASKS.md) for the phased backlog.

## Benchmark workspace

Open **Open benchmark workspace** on the home screen or visit `/benchmarks`. Use Node 22.13 or newer with built-in SQLite. The version 2.0 library contains 123 synthetic cases covering six languages and twelve categories. Most matched challenges use a regional-language introduction and an English field label. Their wording and pronunciations await native review.

1. Filter the library. The planner takes the first matching cases in the displayed sort order. The default pilot selects five cases, one voice and one independent generation per case.
2. Estimate the batch. Pricing requires verification. The estimate shows TTS characters and the maximum number of provider requests. Confirming a preview starts a paid batch only when live requests are enabled.
3. Inspect the progress, pause new work, resume, or cancel. Cancellation signals in-flight requests and stops queued work. A provider may already have billed a request. Retrying failures or repeating a case requires another preview. Repetitions generate fresh audio. Preview IDs expire after ten minutes and repeated starts of the same ID return the original batch.
4. Select a task to play the recording, collect independent responses, or annotate an investigation. Search the failure explorer by language, script, prompt, raw transcript or tag. Download a batch as JSON for its prompts, responses, source settings (neutral profile labels), generation IDs, fingerprints and elapsed times.

`MAX_BATCH_SIZE` defaults to 25 and `MAX_CONCURRENCY` to 2. Optional `DAILY_CREDIT_LIMIT` and `CREDITS_PER_RUN_CAP` reserve a conservative amount per submitted batch until the UTC day ends. Enter a verified ceiling for one TTS/STT pair before enabling a daily limit. Batches and Speech Lab requests share this reservation. An upload transcription counts as one full pair. Sarvam's billing console remains the source for actual charges.

The server stores benchmark data, including WAVs, in the ignored `local/benchmark.sqlite` database. Run one local evaluator server per database. Restarting retains evidence and marks unfinished work interrupted. No queued work resumes automatically. Phase 1 reports remain in browser storage. Listener handoff is same-device. To reset the entire benchmark database, stop the server and move the `local` directory to a private backup.

Identifiers are digit strings, including leading zeros. Decimal comparisons use strings and exact decimal shifts for supported metric units. Slash dates with interchangeable day and month remain ambiguous unless the prompt declares DD/MM/YYYY. English spoken digits are supported. Amounts, decimals and percentages written as words, and dates with a month name, are read in English, Hindi and Telugu. Hindi clock wording is read when it does not name a part of the day. These word lists await native review. Phrases such as साढ़े or million stay unscored. Stored results are rescored from their raw transcripts when the server starts. Names are located in a transcript by the words around them in the prompt. Names that cannot be located, transliterated names, regional variations and unsupported expressions may require manual review. A disagreement is a lead to investigate, and a reviewer annotation records a human judgment.

## Findings: voice or transcript?

Open **Findings** from the home screen. Each finding compares fresh takes of one prompt in both voices, shows how often the transcript differed, and lists any warning the speech service returned. Create a **listening session** to give one person a short blind test from a single link. It mixes suspected problems with clips that looked fine, and never repeats a case. Two listeners must agree before a finding blames the voice or the transcription.

**Check word for word** sends stored recordings back to Saaras in verbatim mode, which writes numbers as they were spoken, then asks Sarvam Prism whether the critical value survived. Exact comparison decides the result. Prism’s opinion is shown because it can overlook a missing digit. Each take reserves one credit ceiling.

**Suggested fixes** rewrite a risky value, for example by spelling out each digit or naming the part of the day. Choose **Test this fix** to generate fresh takes before relying on it.

**Publish as public challenge** puts one finding on the public home page. Visitors hear the clip, answer, then see the prompt, transcript and comparison voice. Anyone can answer more than once, so visitor counts never decide a verdict.

## Evaluation dashboard and public demo

![VoiceProof dashboard before its first benchmark](docs/dashboard.png)

Open **Evaluation dashboard and reports** from the home screen. Use the language and voice tables to inspect exact matches and sample sizes, issue an anonymous review or randomized A/B link, or download a scoped summary. Feedback Studio drafts a report from a selected run. The dashboard shows an empty state until benchmark evidence exists.

```mermaid
flowchart LR
    Operator --> Lab[Local evaluator]
    Lab --> Queue[Bounded benchmark queue]
    Queue --> Sarvam[TTS and STT]
    Queue --> DB[(SQLite evidence and audio)]
    DB --> Dashboard[Dashboard and reports]
    Listener --> Portal[Practice and invitation portal]
    Portal --> DB
```

See the [demo and release guide](docs/release.md) for public portal setup, Docker, metrics, retention and a submission rehearsal. Run `npm test`, `npm run build` and `npm run test:browser` to verify the implementation offline.
