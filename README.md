# Circuit Maker

A schematic workbench for creating, saving, and analyzing DC and AC circuits, with a broad component catalog and MCP tools for AI-generated schematics.

## Run locally

1. Install Node.js 20 or newer.
2. Run `npm install`.
3. Copy `.env.example` to `.env` and set a long `SESSION_SECRET`.
4. Run `npm run dev` and open `http://localhost:5173`.

`npm run build` creates the production frontend in `dist`. Set `NODE_ENV=production` and run `npm start` to serve the built app and API from one Node process. Local Node mode stores SQLite data in `data/circuits.db` (set `DB_PATH` for a custom path).

To preview the Cloudflare Workers bundle locally (using Miniflare + local D1):

1. Copy `.dev.vars.example` to `.dev.vars` (optional for Google OAuth / `MCP_API_TOKEN` locally).
2. Apply the D1 schema locally: `npm run cf:migrate:local`.
3. Run `npm run dev:worker`.

## Deploy to Cloudflare Workers (`circuitmaker.mohd.top`)

The repository includes [wrangler.jsonc](wrangler.jsonc), [server/worker.js](server/worker.js), [server/d1-store.js](server/d1-store.js), and [migrations/0001_init.sql](migrations/0001_init.sql) configured for Cloudflare Workers Static Assets + D1 on the custom domain `circuitmaker.mohd.top` (assuming `mohd.top` is an active zone in your Cloudflare account).

1. Authenticate Wrangler: `npx wrangler login`.
2. Create the D1 database: `npx wrangler d1 create circuit-maker`.
3. Copy the returned `database_id` into `d1_databases[0].database_id` in [wrangler.jsonc](wrangler.jsonc).
4. Apply the schema to remote D1: `npm run cf:migrate:remote`.
5. Set Worker secrets:
   - `npx wrangler secret put SESSION_SECRET`
   - `npx wrangler secret put GOOGLE_CLIENT_ID`
   - `npx wrangler secret put GOOGLE_CLIENT_SECRET`
   - Optional global token: `npx wrangler secret put MCP_API_TOKEN`
6. In Google Cloud Console, add `https://circuitmaker.mohd.top/api/auth/google/callback` to your OAuth client's **Authorized redirect URIs** (and `https://circuitmaker.mohd.top` to **Authorized JavaScript origins**).
7. Deploy: `npm run deploy`.

## Google sign in

Create a Google OAuth 2.0 web client and add `http://localhost:5173/api/auth/google/callback` (plus `https://circuitmaker.mohd.top/api/auth/google/callback` for production) as an authorized redirect URI. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `.env` locally or via `wrangler secret put` on Cloudflare Workers.

Saving, updating, opening, and deleting account circuits requires Google sign in. Saved circuits receive UUIDs. Use **Share** or **File → Copy share link** to copy `/circuit/<uuid>`; anyone with that link can view the circuit, and saving a shared circuit creates a separate copy in the signed-in user's account.

## MCP server & ChatGPT OAuth

Circuit Maker exposes a Streamable HTTP MCP endpoint at `/mcp` (`https://circuitmaker.mohd.top/mcp` in production) with full **OAuth 2.1 + PKCE (`S256`) + Dynamic Client Registration** and **Client ID Metadata Document (CIMD)** support, backed by Google Sign-In.

### Connecting to ChatGPT (OAuth)

1. In ChatGPT, enable **Settings → Connectors / Apps → Advanced → Developer Mode**.
2. Create a custom MCP connector with URL `https://circuitmaker.mohd.top/mcp` and authentication set to **OAuth**.
3. ChatGPT will automatically discover `/.well-known/oauth-protected-resource`, `/.well-known/oauth-authorization-server`, and `/oauth/register`, open the Circuit Maker sign-in/consent prompt, and issue scoped OAuth tokens tied to your Google account.

### Connecting with Bearer tokens

For MCP clients that use static headers, sign in with Google, open **Workbench settings**, and generate a personal MCP token (`Authorization: Bearer <token>`). Personal tokens are stored as SHA-256 hashes and can be rotated from settings. For server-wide integrations, set `MCP_API_TOKEN` (`MCP_OWNER_ID`, default `mcp-workspace`).

### Available MCP tools

- **Catalog & discovery**: `get_catalog`, `list_projects`, `get_project`, `search`, `fetch`
- **Circuit lifecycle**: `create_circuit`, `save_circuit`, `update_circuit`, `delete_project`
- **Components & wiring**: `add_component`, `update_component`, `remove_component`, `add_wire` (supports pin-based `from`/`to` endpoints with orthogonal routing), `remove_wire`
- **Simulation & measurements**: `simulate_circuit` (DC, AC, or transient time-domain on a saved `projectId` or inline `circuit`; transient takes `tstop`/`tstep` and returns node-voltage and component-current time series), `measure_multimeter` (`voltage`, `current`, or `resistance`)

## Transient analysis

Select **TRAN** in the toolbar to run time-domain simulations. Stop time and step are set next to the frequency field (step 0 = automatic: 1000 samples, capped at 50 per period of any AC/CLK source). The solver uses implicit backward-Euler companion models — capacitors as `C/dt` conductances with a `(C/dt)·v_prev` current source, inductors as `dt/L` conductances with an `i_prev` current source — with `v_C(0)=0` and `i_L(0)=0`. AC sources follow `value·sin(2πf·t)` and CLK sources toggle at the set frequency at 50% duty. Results appear in a **Time domain** tab with node-voltage and component-current charts.

## Firebase (Analytics + Performance Monitoring)

Optional Firebase web telemetry. Set the public web-app config (Firebase console → Project settings → Your apps → Web app) as environment variables:

```
FIREBASE_API_KEY=
FIREBASE_PROJECT_ID=
FIREBASE_APP_ID=
FIREBASE_MEASUREMENT_ID=
```

When set, `GET /api/firebase-config` enables the client, which loads the Firebase SDK on demand (code-split, zero cost when disabled) and activates Google Analytics and Performance Monitoring (web vitals). Custom events: `sign_in`, `sign_out`, `simulation_run` (with analysis type and circuit size), `circuit_saved`, `component_placed`, `project_opened`, `shared_circuit_opened`, `share_link_copied`, `mcp_token_generated`, `analytics_opt_in`. Users can opt out via **Workbench settings → Usage analytics**, which stores consent locally and denies `analytics_storage`. On Cloudflare, set the values with `wrangler secret put FIREBASE_API_KEY` (etc.) or in the `wrangler.jsonc` vars block.

## Supported schematic components

The library includes resistors, capacitors, inductors, potentiometers, fuses, transformers, DC/AC sources, batteries, clocks, four dependent source types (VCVS, VCCS, CCCS, and CCVS), crystals, diodes, LEDs, Zener diodes, BJTs, MOSFETs, switches, push buttons, relays, op amps, 555 timers, logic gates, thermistors, photoresistors, temperature and Hall sensors, ultrasonic sensors, lamps, motors, buzzers, and ground.

The DC/AC solver currently models resistors, potentiometers, ideal switches/buttons, independent and dependent sources, capacitors, and inductors. Voltage-controlled sources can use their differential control pins or the voltage across a selected circuit element. Current-controlled sources can use their control pins or the branch current through a selected voltage/current source, ideal DC inductor, or closed switch. Mesh equations are unavailable for dependent source circuits. Fuse, thermistor, photoresistor, lamp, motor, and buzzer symbols use fixed-resistance models. The remaining symbols are available for schematic capture; their nonlinear or multi-pin simulation models are not implemented yet. AC analysis is a single-frequency phasor solve. DC analysis treats capacitors as open and inductors as ideal shorts.

Click a library part or press its shortcut to keep placing it; press `Esc` or choose another tool to exit placement mode. Component reference designators are kept unique for clear labels and source references. Component centers, pins, and wire routes use the same 20-unit grid when snap is enabled. Older saved circuits are aligned when opened, with wire endpoints moved to their attached pins. Dragging a library part places one instance and shows its schematic symbol. Drag on blank canvas in Select mode to box-select components and wires. Click terminals to wire, click an existing wire to branch, use the middle mouse button or `Space` + drag to pan, scroll to zoom, and `Shift` + scroll to pan horizontally. The canvas keeps its schematic proportions and adapts its controls to narrow screens. Right-click the canvas for quick placement and view settings. File includes starter examples and a recent-circuits list.
