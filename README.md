# CAT Universal

Web app: pick a radio or read its manual with AI, see the wiring and jumpers, check the simulation, download the PCB files.
The board has only been simulated. It has not been built or tested on a real radio.

- `npm run dev` / `npm run build`, then `npm start`
- `npm test` checks the rules and the production build in a browser, with a fake AI
- `npm run eval` checks the real AI on known manual excerpts (needs `.env.local`, copy `.env.example`)
- The AI only extracts quoted facts (`lib/ai.ts`). `lib/profile.ts` decides wiring and jumpers and stops on anything unknown.
- Live simulation needs `hardware/ngspice.mjs` on the server. Rate limits trust `x-real-ip`, so set it in the reverse proxy.
- `npm run fetch:ngspice && npm run data` rebuilds the simulation, schematic and board data
- `hardware/` holds the tscircuit source, the netlist and the built circuit. Rebuild `circuit.json` and `universal.cir` there first when the circuit changes.
- Radio profiles: `lib/radios.ts` (wiring, sources) and `scripts/generate.mjs` (radio model). Keep the recommended jumpers equal in both.
