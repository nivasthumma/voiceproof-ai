# VoiceProof AI

**Check that your voice bot says the right number before your customer hears it.**

### [Try the live challenge →](https://voiceproof-ai.vercel.app)

Hear two real clips, type what you heard, then see what the voice was asked to say. No setup needed.

### [Watch the 80-second demo →](https://youtu.be/6LN5ST3buvw)

![VoiceProof home page: Check that your voice bot says the right number before your customer hears it](docs/home.png)

Voice bots read out bill amounts, one-time codes, account numbers and appointment times. One wrong digit makes the message useless, and the audio can still sound perfectly natural. VoiceProof finds the mistake, proves it, and gives you safer wording.

## What we found

Six zeros went in. Five came back.

All of these clips are Telugu numbers read by an early-access voice, with Bulbul v3 for comparison.

| Prompt, Telugu | Early-access voice | Bulbul v3 |
| --- | --- | --- |
| Five or six zeros in a row | **0 of 12 confirmed correct**: 6 too short, 1 too long, 5 unclear | 5 of 6 correct |
| One or two zeros in a row | 5 of 5 correct | 5 of 5 correct |

We then tried to fix it with the early-access voice:

| Wording | Correct |
| --- | --- |
| Every digit spelled out as a word | 0 of 6: 5 wrong, 1 unclear |
| **Digits in pairs, with a comma after each pair** | **6 of 9**: 1 wrong, 2 unclear |
| Hindi time written as `11:45 PM` | 0 of 7, the PM was lost |
| **Hindi time written as `रात 11:45`** | **6 of 6** |

Every clip was transcribed twice by Saaras, once normally and once word for word. A clip is correct or wrong only when both transcripts say so, and unclear when they disagree.

Sarvam Prism judged the value unchanged in all 12 early-access clips in the first row. That is why VoiceProof compares each digit exactly.

The clips were generated on December 28, 2026. The samples are small, use one voice per model, and still need human listeners. Pairs worked in all 6 clips of two 10-digit numbers and in none of 3 clips of a 15-digit number, so test the wording for your own message. The 5 unclear clips show that speech recognition also miscounts repeated zeros.

## How it works

1. **Find it.** Paste a message into **Check my message**, or have Sarvam 105B write test messages for your kind of business. VoiceProof picks out each amount, number, date and time, generates three takes, and compares every detail.
2. **Prove it.** Listen to the takes, or send a blind listening session to other people. Two listeners must agree before a finding blames the voice or the transcription.
3. **Fix it.** Copy the safer wording and test it with fresh takes.

If the two transcripts disagree, or use wording the checker cannot read safely, the detail is marked **Needs a listener**. It is never guessed.

## Run the full app

The [live site](https://voiceproof-ai.vercel.app) is a read-only showcase. To check your own messages, run the app on your computer.

You need [Node.js 22.13 or newer](https://nodejs.org/en/download). The app has no runtime packages to install.

```sh
git clone https://github.com/nivasthumma/voiceproof-ai.git
cd voiceproof-ai
node server.mjs
```

Open [127.0.0.1:3000](http://127.0.0.1:3000/). Without an API key you can take the listening test and see which details in a message would be checked.

For live checks, copy `.env.example` to `.env`, add your [Sarvam API key](https://indus.sarvam.ai/key-management), set `ENABLE_LIVE_API=true` and restart. The example file uses port 3001. Each message check uses 3 speech, 6 transcription and 3 Prism requests, and always asks first.

## Built with Sarvam

| Product | What it does here |
| --- | --- |
| **Bulbul** | Speaks every take, with a second voice for comparison |
| **Saaras** | Transcribes each take twice: once normally and once word for word |
| **Sarvam 105B** | Writes realistic test messages for a chosen business and language |
| **Sarvam Prism** | Gives a second opinion on whether the value survived, shown beside the exact result |

Languages: Telugu, Hindi, Tamil, Kannada, Malayalam and English. Values written as words are read in Telugu, Hindi and English. Prompts and word lists await native-speaker review.

## Privacy

The app runs on your computer and keeps recordings, answers and results in a local database. Live checks send the message and generated audio to Sarvam. The public page shows only findings you choose to publish.

## More

- [Reference](docs/reference.md): every tool, limits, scoring rules and the benchmark workspace
- [Demo and release guide](docs/release.md): public page, Docker, metrics and data deletion
- [Progress and open work](TASKS.md)

To run the checks: `npm install`, `npm test`, `npm run build`, then `npx playwright install chromium` and `npm run test:browser`. They use simulated responses and no credits.

Built by [@nivasthumma](https://github.com/nivasthumma) for the [Sarvam Year-End Hackathon](https://www.sarvam.ai/year-end-hackathon).
