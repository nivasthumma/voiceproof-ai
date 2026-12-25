# VoiceProof AI

**Did the listener hear the right amount?** A spoken bill reminder might say ₹1,500 while an automatic transcript shows ₹15,000. Who got the number wrong? VoiceProof compares the original amount with Sarvam's transcript and a listener's independent answer.

The lab includes **10 synthetic reminders** in Telugu mixed with English, Hindi mixed with English, and English. It runs locally on Node.js with no package installation. You can try the worked example without an API key.

### How the comparison works

| Evidence | Illustrative value | Source |
| --- | --- | --- |
| Expected | ₹1,500 | Script for the bill reminder |
| Transcribed | ₹15,000 | Speech recognition output |
| Heard | ₹1,500 | Listener who heard the clip without seeing the prompt |

In this fictional example, the listener agrees with the script. VoiceProof flags the transcript for inspection. Replay the recording and collect independent answers before drawing conclusions about either model.

## Quick start

Install [Node.js 22 or newer](https://nodejs.org/en/download) and [Git](https://git-scm.com/downloads). Run these commands in PowerShell or a terminal.

```sh
git clone https://github.com/nivasthumma/voiceproof-ai.git
cd voiceproof-ai
node server.mjs
```

You can also download the repository ZIP, extract it and open the folder containing `server.mjs` in VS Code. Use **Terminal → New Terminal** and run `node server.mjs`.

Open [http://127.0.0.1:3000/](http://127.0.0.1:3000/) in Chrome or Edge. Leave the terminal running. Stop with Ctrl+C.

## Connect Sarvam

From the project folder, make your local settings file once. Skip this step if you already have a `.env` file.

| Shell | Command |
| --- | --- |
| Windows PowerShell | `Copy-Item .env.example .env` |
| macOS or Linux | `cp .env.example .env` |

1. Get your [Indus API key](https://indus.sarvam.ai/key-management) and check available credits. Edit only your local `.env` in VS Code. On the first settings line, put the key immediately after `SARVAM_API_KEY=`. Keep it off screen when recording a demo.
2. The supplied settings select a **public baseline**. To evaluate a different model, enter its exact model and matching speaker values in `SARVAM_TTS_MODEL` and `SARVAM_SPEAKER` in the same local file. Keep confidential names, access details and private documentation out of public files.
3. Save the file, stop the server with Ctrl+C, run `node server.mjs` again and refresh your browser. “Key configured” means a key was found. Only a successful generation confirms that access works. “Custom settings” means the settings differ from the baseline.

## Run a listening test

1. Select **Sarvam API → Telugu + English → TE-01**. Keep the listener away from the screen. Click **Generate speech** once. Each run sends one synthetic sentence to Sarvam for speech generation and the resulting WAV to Sarvam for transcription. It can consume credits. If transcription fails you can still review the speech.
2. Click **Start review** before handing the device to a Telugu speaker. Ask them to listen to the end, type only the whole-rupee amount or select **I couldn’t tell**, and save. Have them hand the device back on the answer-saved screen.
3. Click **Return to lab**. Open **Review evidence** to check the raw transcript. Select **Another listener** for another independent response to the same clip. Each listener should hear the test without seeing the answer or other responses.
4. **Export report** downloads JSON, and **Save WAV locally** downloads the matching recording. The filenames share an ID. Save both before switching cases. Keep a private note of which settings you used for each run. The app stores results only in the tab.

## Try it without credits

- **Worked example** shows fictional data. The prompt says ₹1,500, the simulated transcript says ₹15,000 and the simulated listener enters ₹1,500. This illustrates why the automatic transcript needs checking. Example exports include `illustrativeOnly: true`.
- **My audio file** lets you choose a recording of a selected prompt and optionally paste a transcript. Select **Use recording** to start. This path stays on your device. Use only recordings you have permission to use. A local-file report does not establish who generated the audio.

## First experiment

| Case | What to compare |
| --- | --- |
| TE-01 and TE-02 | Same amount and message in Latin and Telugu scripts |
| TE-02 and TE-03 | ₹1,500 versus ₹15,000 with the same wording |
| TE-02 and TE-04 | ₹1,500 versus ₹1,050 with the same wording |
| HI-01 to HI-03 and EN-01 to EN-03 | Repeat the amount comparison in Hindi mixed with English and in English |

Use the same voice and settings for a comparison. Vary the order and avoid showing listeners the possible amounts. Record the number of listeners, exact matches, other amounts and unclear responses for each clip. A single listener can flag a case for inspection. More independent listeners help determine whether a pattern repeats. Do not report the example as an observed failure.

### Reading the report

- **Amounts agree** means all three sources agree on this clip.
- **Check the transcript** means listener answers match the prompt and the extracted number differs. Inspect the raw text and replay the recording before drawing a conclusion.
- **Review the audio** means at least one listener heard a different amount or was unsure. Possible causes include pronunciation, listening conditions or a typing mistake.
- **Check the transcript manually** means there is no reliable numeric comparison. The parser is designed for one whole-rupee amount in digits. It supports Telugu and Devanagari digits. Spelled-out numbers, decimals and multiple amounts require manual inspection. Always verify the raw transcript. A null listener response means unclear.

Blind review here hides the prompt on a shared device. The app does not verify unique participants. Avoid using real customer data.

## Tests and privacy

```sh
node --test
```

The tests use simulated API responses and a local HTTP server. They cover numeric parsing, ambiguous responses, failures during speech generation or transcription, and access to private files. No Sarvam credits are needed to run the tests.

The server binds to the loopback address only. Keep the server local, store the API key in `.env`, and review the contents of any report before sharing. Keep recordings, reports and private notes outside Git. The `local/` directory is ignored for this purpose.

## Troubleshooting

- If Node cannot find server.mjs, run `Get-ChildItem -Force` to confirm you opened the folder containing it.
- If settings do not update, check that the file is named exactly `.env`, save it, restart Node and refresh. Existing environment variables override the file.
- If port 3000 is in use, stop an earlier instance or add `PORT=3001` to `.env` and restart.
- If generation fails, check your key, credits, access and speaker pairing. The app assumes the documented REST request format. Other models may have different requirements.
- If a transcript uses words, open **Review evidence** and inspect the original text. You can still collect blind answers.
- If buttons in listener view are disabled, play the entire recording once.

## Code map

- `server.mjs` serves the local app and calls [Sarvam TTS](https://docs.sarvam.ai/api/api-guides-tutorials/text-to-speech/rest-api) and [Sarvam STT](https://docs.sarvam.ai/api/api-guides-tutorials/speech-to-text/rest-api).
- `public/cases.mjs` holds the prompts. Keep each case ID unique and use a single Indian-formatted rupee amount.
- `public/score.mjs` handles numeric extraction and comparison.
- `public/app.mjs`, `public/index.html` and `public/style.css` implement the lab and review screens.
- `test/voiceproof.test.mjs` checks scoring, requests and local access rules.
