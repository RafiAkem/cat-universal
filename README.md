# CAT Universal

Static web app: pick a radio, see the wiring and jumpers, check the simulation, download the PCB files.
The board has only been simulated. It has not been built or tested on a real radio.

- `npm run dev` / `npm run build` (static output in `out/`)
- `npm test` checks the static build in a browser
- `npm run fetch:ngspice && npm run data` rebuilds the simulation, schematic and board data
- `hardware/` holds the tscircuit source, the netlist and the built circuit. Rebuild `circuit.json` and `universal.cir` there first when the circuit changes.
- Radio profiles: `lib/radios.ts` (wiring, sources) and `scripts/generate.mjs` (radio model). Keep the recommended jumpers equal in both.
