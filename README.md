# CAT Universal

One isolated CAT interface board for Kenwood, Yaesu and Icom radios, plus a web app that shows how to set it up. The app is in Indonesian.

> **Not built yet.** The circuit has passed ngspice simulation only. It has not been assembled or tested on a real radio. Check pins and voltages against your radio's manual before connecting anything.

![App screenshot](docs/screenshot.png)

## What it does

- Pick a radio and follow five steps: wires, jumpers, program settings and a check, beside a 3D board
- Print the setup on one page to keep beside the radio
- Tap any part on the 3D board to see what it is and what it does
- Change a jumper and see whether the data still gets through, using ngspice results
- Read an unlisted radio's manual with AI, from text or photos
- Download the Gerbers, KiCad project, schematic and parts list

| Profile | Radios | JP1, JP2 | JP3 | JP4 | Simulated at |
|---|---|---|---|---|---|
| Kenwood ACC1 | TS-450, TS-690, TS-850 | I (inverted) | off | on | 4800 baud |
| Yaesu 6 pin | FT-890, FT-900 | N (normal) | off | on | 4800 baud |
| Yaesu 8 pin | FT-817, FT-857, FT-897 | N | off | on | 38400 baud |
| Icom CI-V | REMOTE jack | N | on | off | 19200 baud |

The board is for 5 V TTL CAT ports. Radios with USB or RS-232 do not need it. The isolation breaks ground loops. It is not mains safety isolation.

## Run it

Needs Node.js 22.18 or newer.

```bash
npm ci
npm run fetch:ngspice   # 17 MB, used for live simulation
npm run build
npm start
```

The built-in profiles work without an API key. For the manual reader, copy `.env.example` to `.env.local` and set `AI_API_KEY`. Any OpenAI-compatible API works through `AI_BASE_URL` and `AI_MODEL`. The model must accept images to read photos.

## How the AI is used

The AI only extracts facts with quotes from the manual (`lib/ai.ts`). Ordinary code picks the wiring and jumpers (`lib/profile.ts`) and stops when something is unknown, contradictory or above 5 V. The user then compares each quote with the manual. Quotes from photos cannot be checked by code.

Measured on 26 December 2026. The cases are short excerpts written for this test, and the photos are clean renders. No wrong setup was accepted in any of these runs.

| Model | Text | Photo |
|---|---|---|
| `deepseek-v4.1-flash` (default) | 26 of 26 | 26 of 26 |
| `gpt-5.6-luna` | 26 of 26 | 13 of 13 |

An earlier `deepseek-v4.1-flash` text run passed 38 of 39. It refused a valid 3.5 mm plug, which led to the tip and sleeve rule in `lib/profile.ts`.

Two real manuals were also tried with both models. The Japanese Kenwood TS-450/690 control manual gave the right setup. The Yaesu FT-817 pinout page was refused because it prints no pin numbers. Blurry phone photos have not been measured.

`npm run eval -- 2` repeats the text cases, and `npm run eval -- 1 photo` sends them as images.

## Made for older users

Most users are older, so these rules hold on every page:

- Three text sizes in the top bar, remembered in the browser. Sizes in the CSS are in rem, and graphs on a canvas use `useTextScale()` from `components/TextSize.tsx`. The labels on the 3D board keep one size, so the parts list beside it names every part. Check new pages at 390 px wide with the largest text.
- Controls are at least 48 px high. Anything that can be dragged can also be done with buttons.
- A result is never shown by colour alone.
- Warnings come before the step they are about, and rarely needed parts are folded away with `.fold`.
- The typeface is Atkinson Hyperlegible Next, drawn for readers with low vision. Shared colours and spacing are at the top of `app/globals.css`. All CSS files load on every page, so class names must be unique.

## Development

- `npm test` runs the rule tests and browser tests with a fake AI. Run `npm run build`, `npm ci --prefix engine` and `npx playwright install chromium` first.
- `npm run data` rebuilds the board data, schematic SVG and simulation results from `hardware/`.
- `hardware/` holds the [tscircuit](https://tscircuit.com) source, the netlist and the built circuit. If the circuit changes, rebuild `circuit.json` and `universal.cir` first.
- Keep the recommended jumpers equal in `lib/radios.ts` and `scripts/generate.mjs`.
- AI reads are limited to 10 per hour per visitor and `AI_DAILY_LIMIT` per day in total (default 100). Counters reset when the server restarts.
- Rate limits trust `x-real-ip`, so set that header in your reverse proxy.

## Credits

Inspired by the [DK7IN CAT interface](https://www.qsl.net/dk7in/CAT_e.html). Built with tscircuit, ngspice, Next.js and Three.js. Pinout sources are linked in `lib/radios.ts`.

## Circuit builder (`/buat`)

A sentence becomes a new schematic, PCB, parts list and simulation. The AI only writes circuit data. Code does the rest:

1. `lib/circuit.ts` checks pins, values, shorts, supplies and isolation.
2. `engine/sim.mjs` runs ngspice, then checks part limits and the expected behaviour.
3. `engine/build.mjs` places and routes the board. `draw.mjs` draws the schematic in a classic style. `copper.mjs` and `draw.mjs` read the connections back from the finished drawings and compare them with the circuit.
4. Any failure goes back to the AI, up to 4 tries in total.

### Trying the circuit

The page of a finished circuit is a small lab. Every change is a new ngspice run through `/api/circuit/[id]/simulate`:

- Hold an input on or off, change a supply voltage, or tap a resistor or capacitor and change its value.
- The copper on the 3D board is coloured by voltage, LEDs light with their current, and an overloaded part gets a red frame with the reason.
- The tolerance test repeats the circuit about 24 times with parts that differ from their printed values: resistors 5%, large capacitors 20%, small ones 10%, and the spread of LED voltage, transistor gain and optocoupler transfer. Supplies stay exact.
- New values can be saved when they pass. The schematic, PCB, parts list and files are then made again.

Models are typical ones. Heat, copper resistance and radio interference are not simulated.

### Changing the board

Parts on a finished board can be chosen from a list and moved with arrow buttons, or dragged, turned with R and moved with the arrow keys. No AI is involved in judging a move:

- `lib/placement.ts` runs in the browser on every move. It names overlaps, parts off the board, covered screw holes and broken isolation.
- When the parts rest in a possible place, `/api/circuit/[id]/layout` routes the copper again and `engine/copper.mjs` compares it with the circuit. The downloads only change when that passes.

When a layout fails, the user can ask the AI helper. `lib/suggest.ts` first works out changes that already pass the placement rules. The AI (`lib/helper.ts`) then explains the problem in plain words and picks one of them, so it cannot suggest an impossible move. Applied changes still go through routing and the copper check. Without the AI, or above `HELP_DAILY_LIMIT`, the user gets the automatic suggestion alone. The helper uses the same model as the circuit builder.

Moving parts never changes the circuit, so the simulation result stays the same.

### Saved circuits

Each circuit is kept for `CIRCUIT_KEEP_DAYS` (default 30, 0 keeps finished ones for good) in `CIRCUIT_DATA_DIR` (default `.data/circuits`), so it survives a refresh and a restart. Use a folder that survives a redeploy. The browser remembers its own list of circuits. With `CIRCUIT_SHARED_LIST=1` the list comes from the server and shows everyone's circuits, so use it only behind a login. Anyone who has the address of a circuit can open and change it.

Parts, up to 30 per board at 3 to 12 V DC: resistor, capacitor, trimmer (3296W), LED, diodes 1N4148, 1N5819, 1N4007 and BZX55C zeners, transistors BC547B and BC557B, MOSFET 2N7000, NE555, LM358, regulator 78L05, optocouplers CNY17-4 and 6N137, a 6 x 6 mm push button, the FT232RL USB serial chip, pin headers, a USB-B socket and a DB9 socket. The FT232RL is the only surface part (SSOP-28, 0.65 mm pitch); boards with it use 0.3 mm copper. Only its serial side and power are simulated, not USB. The DB9, USB-B and SSOP-28 footprints follow the [KiCad library](https://gitlab.com/kicad/libraries/kicad-footprints) (CC BY-SA 4.0 with its design exception). The AI also writes the expectations it is tested against, so read them before trusting a result. Simulation models are typical ones, and no generated board has been built yet.

To add a part: `lib/circuit.ts` (pins, rules, `caseOf`), `engine/sim.mjs` (model, limits, tolerance), `engine/symbols.mjs`, the footprint in `engine/place.mjs` and `engine/build.mjs` when the case is new, `components/CircuitBoard.tsx`, `lib/explain.ts`, the catalogue in `lib/designer.ts`, and a circuit in `eval/circuits.json`. A test fails when a part has no test circuit.

`engine/` has its own dependencies: run `npm ci --prefix engine`. It needs about 450 MB of memory, so the server makes one design at a time. `CIRCUIT_AI_*` in `.env.example` selects a separate model for this page. `npm run eval:circuits` tests live requests with the AI.

## Deploying

A push to `main` runs `.github/workflows/deploy.yml`: types, build, unit tests and browser tests. When all pass, the build is published as a GitHub release. The server looks for a new one every minute (`deploy/pull.sh`), so GitHub holds no key to the server.

The server tries the new build beside the running one, waits while someone is making a circuit, then swaps. If the new version does not answer, the old one is put back and the run on GitHub turns red. `/version` shows the running commit. Settings stay in `.env.local` on the server and are never part of a build.

`deploy/backup.sh` keeps 30 nightly copies of the circuits.
