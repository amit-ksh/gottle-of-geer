# Gottle of Geer

**A ventriloquism game for your real face.** Speak without moving your lips and Barnaby, a wooden dummy, says it for you. Move them, and the whole theatre sees.

![Barnaby on his trunk beside the title](docs/title.png)

Your webcam is the controller. The [Presage SmartSpectra SDK](https://smartspectra.presagetech.com) reads your lips, smile, blinks and head movement, and the microphone checks that you really are speaking. Staying silent scores nothing, and so does talking normally.

## Play it

You need Node 20 or newer, [pnpm](https://pnpm.io), Chrome or Edge, a webcam, a microphone and a free [Presage API key](https://physiology.presagetech.com/auth/register).

```bash
pnpm install
cp .env.example .env     # then paste your key after PRESAGE_API_KEY=
pnpm start
```

Open **http://localhost:4747**. The first start can take several seconds while the SDK loads. The SDK supports Windows x64, macOS on Apple Silicon and Linux (glibc 2.35 or newer). This game has only been run on Windows 11.

pnpm may say it ignored build scripts for `koffi` and `protobufjs`. The game runs without them.

No key or no camera? **Understudy** mode plays the full show from the keyboard, with stand-ins that are clearly labelled as not Presage signals.

## How a show goes

1. **The contract.** Plain-language consent, before any camera or microphone opens.
2. **The mirror.** Hold a frozen smile, say "a bottle of beer" badly, then say "a gottle of geer" with your lips still. That sets your personal lip limit, and it is the moment Barnaby wakes up.
3. **Three acts**, with a choice of three routines. You speak your own lines normally and Barnaby's lines frozen. Red spellings under each word show the ventriloquist's swap: B becomes G, P becomes T, M becomes N.
4. **The hecklers.** Mrs Crabtree and Colonel Fudge try to make you smile. Don't.
5. **The wings.** An optional pulse check that sets the heat of the spotlight. It never affects your score.
6. **The reviews.** Stars, the exact words that gave you away, advice on your worst letter, an encore of your own lines in Barnaby's voice, and a poster to save.

| Key | Does |
| --- | --- |
| `B` | Backstage panel: every live signal, rate and delay |
| `Esc` | Interval: pause, crowd strictness, volume, camera picture, reduced motion |
| `Space` / `L` / `K` | Understudy only: speak / move lips / smile |

## How it uses SmartSpectra

There is no browser SDK, so a small local server runs `@smartspectra/node-sdk` and the page feeds it camera frames.

```
webcam -> Web Worker (NV12, 640x360) -> ws://localhost -> server.mjs -> SmartSpectra SDK
                                                                             |
game rules <- lip motion <- landmarks, talking, blinks, expressions <--------+
```

| Signal | What it does in the game |
| --- | --- |
| `FACE_LANDMARKS` | Lip shape, measured relative to the skull so that nodding is not a slip. Also head pose and the lip outline drawn on the mirror. |
| `TALKING` | Second opinion: when the SDK says you are talking, borderline lip movement counts. |
| `EXPRESSIONS` | Catches a smile during a heckle. |
| `BLINKING` | Barnaby blinks when you do. |
| `PULSE_RATE` | The optional check in the wings. |
| Validation hints | Become stage directions such as "Shuffle to the middle". |

Things worth knowing if you build on this:

- **Pulse runs on its own.** With `PULSE_RATE` in the same set, the SDK withheld landmarks until the chest was visible. The game swaps metric sets between acts instead.
- **Missing evidence is never a slip.** If your face is lost or readings get too sparse, judging pauses and the game says so.
- **Dim rooms.** Many webcams slow down in low light, and the SDK ends sessions that run too slowly. In lip mode the worker repeats the last frame to hold the pace. It never does this for pulse, where repeated frames would distort the signal.
- **Frames never touch the main thread.** That took landmark rates in our tests from about 7 Hz to about 30 Hz.

## Consent and data handling

| Data | What happens |
| --- | --- |
| Camera frames | Go from the browser to the local server on `127.0.0.1`, are processed in memory, and are dropped. Never saved. The game never uploads them. |
| Face signals | Live in memory for the show. Never saved. |
| Microphone | Used in the page to detect speech. Barnaby's lines are kept in page memory for the encore and wiped when you leave. You can switch this off. Never saved or uploaded. |
| Pulse | Asked for separately, shown once, used for lighting, not stored. |
| Settings | Crowd strictness, volume and similar choices stay in this browser's `localStorage`. Clear site data to delete them. |
| Poster | Contains Barnaby and your score, never your face. Saved only if you click. |
| Presage | The SDK contacts Presage to authenticate the API key and session. |
| SDK diagnostics | **Off** unless you tick the box. If on, Presage receives device, session and performance details, but not video or measurements. They can be associated with the API key's account, and Presage documents [no automatic expiry](https://github.com/Presage-Security/SmartSpectra/blob/main/docs/telemetry-and-privacy.md). |
| AI services | None at runtime. |

The camera turns off at the curtain call. The server listens on this computer only and rejects connections from other websites. The API key stays on the server and is never sent to the page.

This is a game. It does not diagnose, treat or monitor anything. Only play with people who have agreed to be on camera.

## What was tested, and what wasn't

Tested on one laptop (Core i5-13420H, Intel UHD graphics, Windows 11), using recorded footage as a webcam and a recorded speech track as the microphone:

- A still face with a voice track finished full shows with four or five stars. A face that never stopped talking got the hook and two stars.
- Landmarks arrived at about 30 Hz, usually 25 to 60 ms after capture.

Not yet proven: a range of real faces, beards, glasses and rooms, a real smile during a heckle, and a completed pulse reading. The recorded footage does not show enough chest for pulse, so only the "couldn't get a clear reading" path has run.

## Development

```bash
pnpm test                          # rules and lip maths
node tools/shots.mjs 1280x720      # walks understudy mode in Chrome, saves screenshots
```

`tools/camera.mjs`, `rate.mjs`, `probe.mjs` and `lipcheck.mjs` run the real SDK against your own test footage in `captures/`, which is not included.

## Credits

Code is [MIT](LICENSE). Barnaby, the theatre, the script and all sound are generated by code in this repository. It uses [three.js](https://threejs.org) (MIT), [ws](https://github.com/websockets/ws) (MIT), and the Limelight and Zilla Slab typefaces (SIL OFL, licences in `public/fonts`). The SmartSpectra SDK is proprietary, under Presage's own terms. Built with Claude Code.
