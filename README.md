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

With [Node.js 22+](https://nodejs.org/en/download) and [Git](https://git-scm.com/downloads), run these commands in PowerShell or a terminal. No packages or API key are needed for the example.

```sh
git clone https://github.com/nivasthumma/voiceproof-ai.git
cd voiceproof-ai
node server.mjs
```

Open **[127.0.0.1:3000](http://127.0.0.1:3000/)**. Choose an **Audio source** to get started.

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

1. Open `.env` and paste the key after `SARVAM_API_KEY=`. Keep the key private.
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

Then hold the wording steady and change the amount. Compare **₹1,050**, **₹1,500** and **₹15,000** across Telugu + English, Hindi + English and English. [Explore all 10 prompts →](public/cases.mjs)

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

**Privacy** · Reviews happen on one device. The app keeps answers in the browser tab and does not verify listener identities. Keep the server local, use synthetic reminders and keep credentials, recordings and reports out of Git.

---

<p align="center">Built by <a href="https://github.com/nivasthumma">@nivasthumma</a> for the <a href="https://www.sarvam.ai/year-end-hackathon">Sarvam Year-End Hackathon</a></p>
