# Circuit Maker

A schematic workbench for creating, saving, and analyzing DC and AC circuits, with a broad component catalog and MCP tools for AI-generated schematics.

## Run locally

1. Install Node.js 20 or newer.
2. Run `npm install`.
3. Copy `.env.example` to `.env` and set a long `SESSION_SECRET`.
4. Run `npm run dev` and open `http://localhost:5173`.

`npm run build` creates the production frontend in `dist`. Set `NODE_ENV=production` and run `npm start` to serve the built app and API from one process. SQLite runs through WebAssembly, so it does not need a native build toolchain. Data is stored in `data/circuits.db` by default; set `DB_PATH` to use a persistent volume when deploying.

## Google sign in

Create a Google OAuth 2.0 web client and add `http://localhost:5173/api/auth/google/callback` as an authorized redirect URI for the Vite development server. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `.env`. For production, register the deployed callback URL and set `PUBLIC_URL` when the service sits behind a reverse proxy.

Saving, updating, opening, and deleting account circuits requires Google sign in. Saved circuits receive UUIDs. Use **Share** or **File → Copy share link** to copy `/circuit/<uuid>`; anyone with that link can view the circuit, and saving a shared circuit creates a separate copy in the signed-in user's account.

## MCP server

Circuit Maker exposes a Streamable HTTP MCP endpoint at `/mcp`. Sign in with Google, open **Workbench settings**, and generate a personal MCP token. The token is shown once; copy it into your MCP client with the endpoint URL (for example `https://your-host.example/mcp`) and an `Authorization: Bearer <token>` header. Personal tokens are stored as hashes and can be rotated from settings. They give the AI access to projects owned by that Google account.

The tools are `list_projects`, `get_project`, `save_circuit`, and `simulate_circuit`. For server-wide integrations, set `MCP_API_TOKEN`; those requests use `MCP_OWNER_ID` (default `mcp-workspace`). Use HTTPS when exposing the endpoint outside a local development environment.

## Supported schematic components

The library includes resistors, capacitors, inductors, potentiometers, fuses, transformers, DC/AC sources, batteries, clocks, four dependent source types (VCVS, VCCS, CCCS, and CCVS), crystals, diodes, LEDs, Zener diodes, BJTs, MOSFETs, switches, push buttons, relays, op amps, 555 timers, logic gates, thermistors, photoresistors, temperature and Hall sensors, ultrasonic sensors, lamps, motors, buzzers, and ground.

The DC/AC solver currently models resistors, potentiometers, ideal switches/buttons, independent and dependent sources, capacitors, and inductors. Voltage-controlled sources can use their differential control pins or the voltage across a selected circuit element. Current-controlled sources can use their control pins or the branch current through a selected voltage/current source, ideal DC inductor, or closed switch. Mesh equations are unavailable for dependent source circuits. Fuse, thermistor, photoresistor, lamp, motor, and buzzer symbols use fixed-resistance models. The remaining symbols are available for schematic capture; their nonlinear or multi-pin simulation models are not implemented yet. AC analysis is a single-frequency phasor solve. DC analysis treats capacitors as open and inductors as ideal shorts.

Click a library part or press its shortcut to keep placing it; press `Esc` or choose another tool to exit placement mode. Component reference designators are kept unique for clear labels and source references. Component centers, pins, and wire routes use the same 20-unit grid when snap is enabled. Older saved circuits are aligned when opened, with wire endpoints moved to their attached pins. Dragging a library part places one instance and shows its schematic symbol. Drag on blank canvas in Select mode to box-select components and wires. Click terminals to wire, click an existing wire to branch, use the middle mouse button or `Space` + drag to pan, scroll to zoom, and `Shift` + scroll to pan horizontally. The canvas keeps its schematic proportions and adapts its controls to narrow screens. Right-click the canvas for quick placement and view settings. File includes starter examples and a recent-circuits list.
