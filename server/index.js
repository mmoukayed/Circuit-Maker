import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import express from 'express';
import initSqlJs from 'sql.js';
import jwt from 'jsonwebtoken';
import { simulateCircuit } from '../shared/solver.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const app = express();
const port = Number(process.env.PORT || 3001);
app.set('trust proxy', process.env.TRUST_PROXY === 'true');
const dbPath = path.resolve(root, process.env.DB_PATH || 'data/circuits.db');
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
const require = createRequire(import.meta.url);
const SQL = await initSqlJs({ locateFile: () => require.resolve('sql.js/dist/sql-wasm.wasm') });
const db = fs.existsSync(dbPath) ? new SQL.Database(new Uint8Array(fs.readFileSync(dbPath))) : new SQL.Database();
const persistDb = () => {
  const temporaryPath = `${dbPath}.tmp`;
  fs.writeFileSync(temporaryPath, Buffer.from(db.export()));
  fs.renameSync(temporaryPath, dbPath);
};
const all = (sql, params = []) => {
  const statement = db.prepare(sql);
  statement.bind(params);
  const rows = [];
  while (statement.step()) rows.push(statement.getAsObject());
  statement.free();
  return rows;
};
const get = (sql, params = []) => all(sql, params)[0];
const run = (sql, params = []) => {
  db.run(sql, params);
  const changes = db.getRowsModified();
  persistDb();
  return { changes };
};
db.exec(`
  CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    name TEXT NOT NULL,
    circuit_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS projects_owner_updated ON projects(owner_id, updated_at DESC);
  CREATE TABLE IF NOT EXISTS mcp_tokens (
    token_hash TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS mcp_tokens_owner ON mcp_tokens(owner_id);
`);
if (!fs.existsSync(dbPath)) persistDb();

const sessionSecret = process.env.SESSION_SECRET || 'dev-only-change-this-session-secret';
if (process.env.NODE_ENV === 'production' && sessionSecret === 'dev-only-change-this-session-secret') {
  throw new Error('Set SESSION_SECRET before starting Circuit Maker in production.');
}
app.use(express.json({ limit: '4mb' }));
app.use((req, res, next) => {
  const cookies = Object.fromEntries((req.headers.cookie || '').split(';').map((part) => part.trim().split('=').map(decodeURIComponent)).filter(([key]) => key));
  req.cookies = cookies;
  const token = cookies.cm_session;
  if (token) {
    try { req.user = jwt.verify(token, sessionSecret); } catch { req.user = null; }
  }
  if (!req.cookies.cm_guest) {
    req.cookies.cm_guest = crypto.randomUUID();
    res.cookie('cm_guest', req.cookies.cm_guest, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 365 * 24 * 60 * 60 * 1000, path: '/' });
  }
  next();
});

const projectList = (owner) => all('SELECT id, name, created_at AS createdAt, updated_at AS updatedAt FROM projects WHERE owner_id = ? ORDER BY updated_at DESC', [owner]);
const projectById = (id, owner) => get('SELECT id, name, circuit_json AS circuitJson, created_at AS createdAt, updated_at AS updatedAt FROM projects WHERE id = ? AND owner_id = ?', [id, owner]);
const sharedProjectById = (id) => get('SELECT id, name, circuit_json AS circuitJson, created_at AS createdAt, updated_at AS updatedAt FROM projects WHERE id = ?', [id]);
const insertProject = (id, owner, name, circuit, createdAt, updatedAt) => run('INSERT INTO projects(id, owner_id, name, circuit_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)', [id, owner, name, circuit, createdAt, updatedAt]);
const updateProject = (name, circuit, updatedAt, id, owner) => run('UPDATE projects SET name = ?, circuit_json = ?, updated_at = ? WHERE id = ? AND owner_id = ?', [name, circuit, updatedAt, id, owner]);
const deleteProject = (id, owner) => run('DELETE FROM projects WHERE id = ? AND owner_id = ?', [id, owner]);
const moveGuestProjects = (owner, guest) => run('UPDATE projects SET owner_id = ? WHERE owner_id = ?', [owner, guest]);
const deleteMcpTokens = (owner) => run('DELETE FROM mcp_tokens WHERE owner_id = ?', [owner]);
const insertMcpToken = (tokenHash, owner, createdAt) => run('INSERT INTO mcp_tokens(token_hash, owner_id, created_at) VALUES (?, ?, ?)', [tokenHash, owner, createdAt]);
const mcpTokenOwner = (tokenHash) => get('SELECT owner_id AS ownerId FROM mcp_tokens WHERE token_hash = ?', [tokenHash])?.ownerId;
const hasMcpToken = (owner) => Boolean(get('SELECT token_hash FROM mcp_tokens WHERE owner_id = ?', [owner]));
const safeReturnPath = (candidate) => {
  try {
    const url = new URL(candidate || '/', 'https://circuit-maker.invalid');
    return url.origin === 'https://circuit-maker.invalid' ? `${url.pathname}${url.search}${url.hash}` : '/';
  } catch { return '/'; }
};

app.get('/api/health', (_req, res) => res.json({ ok: true }));
app.get('/api/auth/me', (req, res) => res.json({ user: req.user ? { id: req.user.sub, name: req.user.name, email: req.user.email, picture: req.user.picture } : null }));
app.get('/api/auth/google', (req, res) => {
  const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } = process.env;
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) return res.status(503).send('Google sign in is not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.');
  const baseUrl = process.env.PUBLIC_URL?.replace(/\/$/, '') || `${req.protocol}://${req.get('host')}`;
  const redirectUri = `${baseUrl}/api/auth/google/callback`;
  const state = crypto.randomBytes(24).toString('hex');
  res.cookie('cm_oauth_state', state, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 10 * 60 * 1000, path: '/' });
  res.cookie('cm_oauth_return', safeReturnPath(req.query.next), { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 10 * 60 * 1000, path: '/' });
  const params = new URLSearchParams({ client_id: GOOGLE_CLIENT_ID, redirect_uri: redirectUri, response_type: 'code', scope: 'openid email profile', state, access_type: 'online' });
  res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`);
});
app.get('/api/auth/google/callback', async (req, res) => {
  if (req.query.error || !req.query.code || req.query.state !== req.cookies.cm_oauth_state) {
    res.clearCookie('cm_oauth_return', { path: '/' });
    return res.redirect('/?auth=cancelled');
  }
  const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } = process.env;
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) return res.status(503).send('Google sign in is not configured.');
  const baseUrl = process.env.PUBLIC_URL?.replace(/\/$/, '') || `${req.protocol}://${req.get('host')}`;
  const redirectUri = `${baseUrl}/api/auth/google/callback`;
  try {
    const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ code: req.query.code, client_id: GOOGLE_CLIENT_ID, client_secret: GOOGLE_CLIENT_SECRET, redirect_uri: redirectUri, grant_type: 'authorization_code' })
    });
    const tokens = await tokenResponse.json();
    if (!tokenResponse.ok || !tokens.id_token) throw new Error('Google did not return an identity token.');
    const response = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(tokens.id_token)}`);
    const identity = await response.json();
    if (!response.ok || identity.aud !== GOOGLE_CLIENT_ID || !identity.sub || Number(identity.exp) * 1000 <= Date.now()) throw new Error('Google identity token could not be verified.');
    if (req.cookies.cm_guest) moveGuestProjects(`google:${identity.sub}`, `guest:${req.cookies.cm_guest}`);
    const session = jwt.sign({ sub: identity.sub, name: identity.name || identity.email, email: identity.email, picture: identity.picture }, sessionSecret, { expiresIn: '7d' });
    const returnTo = safeReturnPath(req.cookies.cm_oauth_return);
    res.clearCookie('cm_oauth_state', { path: '/' });
    res.clearCookie('cm_oauth_return', { path: '/' });
    res.cookie('cm_session', session, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 7 * 24 * 60 * 60 * 1000, path: '/' });
    res.redirect(returnTo);
  } catch (error) {
    console.error('Google OAuth callback:', error.message);
    res.redirect('/?auth=failed');
  }
});
app.post('/api/auth/logout', (_req, res) => {
  res.clearCookie('cm_session', { path: '/' });
  res.json({ ok: true });
});
app.post('/api/auth/mcp-token', (req, res) => {
  if (!req.user?.sub) return res.status(401).json({ error: 'Sign in with Google before creating a personal MCP token.' });
  const owner = `google:${req.user.sub}`;
  const token = crypto.randomBytes(32).toString('hex');
  deleteMcpTokens(owner);
  insertMcpToken(crypto.createHash('sha256').update(token).digest('hex'), owner, new Date().toISOString());
  res.json({ token, endpoint: '/mcp' });
});

app.get('/api/projects', (req, res) => {
  if (!req.user?.sub) return res.status(401).json({ error: 'Sign in with Google to access your saved circuits.' });
  res.json({ projects: projectList(`google:${req.user.sub}`) });
});
app.get('/api/projects/:id', (req, res) => {
  if (!req.user?.sub) return res.status(401).json({ error: 'Sign in with Google to access your saved circuits.' });
  const project = projectById(req.params.id, `google:${req.user.sub}`);
  if (!project) return res.status(404).json({ error: 'Project not found.' });
  res.json({ project: { ...project, circuit: JSON.parse(project.circuitJson) } });
});
app.get('/api/shared/:id', (req, res) => {
  const project = sharedProjectById(req.params.id);
  if (!project) return res.status(404).json({ error: 'Shared circuit not found.' });
  res.json({ project: { ...project, circuit: JSON.parse(project.circuitJson) }, readOnly: true });
});
app.post('/api/projects', (req, res) => {
  if (!req.user?.sub) return res.status(401).json({ error: 'Sign in with Google before saving a circuit.' });
  const name = String(req.body?.name || 'Untitled circuit').trim().slice(0, 80) || 'Untitled circuit';
  const circuit = req.body?.circuit;
  if (!circuit || !Array.isArray(circuit.components) || !Array.isArray(circuit.wires)) return res.status(400).json({ error: 'Circuit must include components and wires arrays.' });
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  insertProject(id, `google:${req.user.sub}`, name, JSON.stringify(circuit), now, now);
  res.status(201).json({ project: { id, name, createdAt: now, updatedAt: now } });
});
app.put('/api/projects/:id', (req, res) => {
  if (!req.user?.sub) return res.status(401).json({ error: 'Sign in with Google before saving a circuit.' });
  const name = String(req.body?.name || 'Untitled circuit').trim().slice(0, 80) || 'Untitled circuit';
  const circuit = req.body?.circuit;
  if (!circuit || !Array.isArray(circuit.components) || !Array.isArray(circuit.wires)) return res.status(400).json({ error: 'Circuit must include components and wires arrays.' });
  const now = new Date().toISOString();
  const result = updateProject(name, JSON.stringify(circuit), now, req.params.id, `google:${req.user.sub}`);
  if (!result.changes) return res.status(404).json({ error: 'Project not found.' });
  res.json({ project: { id: req.params.id, name, updatedAt: now } });
});
app.patch('/api/projects/:id', (req, res) => {
  if (!req.user?.sub) return res.status(401).json({ error: 'Sign in with Google before renaming a saved circuit.' });
  const name = String(req.body?.name || '').trim().slice(0, 80);
  if (!name) return res.status(400).json({ error: 'Circuit name cannot be empty.' });
  const now = new Date().toISOString();
  const result = run('UPDATE projects SET name = ?, updated_at = ? WHERE id = ? AND owner_id = ?', [name, now, req.params.id, `google:${req.user.sub}`]);
  if (!result.changes) return res.status(404).json({ error: 'Project not found.' });
  res.json({ project: { id: req.params.id, name, updatedAt: now } });
});
app.delete('/api/projects/:id', (req, res) => {
  if (!req.user?.sub) return res.status(401).json({ error: 'Sign in with Google before deleting a saved circuit.' });
  const result = deleteProject(req.params.id, `google:${req.user.sub}`);
  if (!result.changes) return res.status(404).json({ error: 'Project not found.' });
  res.json({ ok: true });
});
app.post('/api/simulate', (req, res) => {
  try { res.json(simulateCircuit(req.body?.circuit, req.body?.options)); }
  catch (error) { res.status(422).json({ error: error.message || 'Simulation failed.' }); }
});

const mcpToken = process.env.MCP_API_TOKEN;
const mcpOwner = process.env.MCP_OWNER_ID || 'mcp-workspace';
app.get('/api/mcp/info', (req, res) => {
  const owner = req.user?.sub ? `google:${req.user.sub}` : null;
  res.json({ enabled: Boolean(mcpToken) || Boolean(owner && hasMcpToken(owner)), canGenerate: Boolean(owner), endpoint: '/mcp' });
});
const mcpTools = [
  { name: 'list_projects', description: 'List saved circuit projects in this Circuit Maker workspace.', inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'get_project', description: 'Load a saved project by its ID, including its components and wires.', inputSchema: { type: 'object', properties: { id: { type: 'string', description: 'Project ID' } }, required: ['id'], additionalProperties: false } },
  { name: 'save_circuit', description: 'Create a saved circuit project from a schematic. Components use types R, V, I, C, L, or GND and wires use x1, y1, x2, y2.', inputSchema: { type: 'object', properties: { name: { type: 'string' }, circuit: { type: 'object', properties: { components: { type: 'array', items: { type: 'object' } }, wires: { type: 'array', items: { type: 'object' } } }, required: ['components', 'wires'] } }, required: ['name', 'circuit'], additionalProperties: false } },
  { name: 'simulate_circuit', description: 'Run DC operating point or AC phasor analysis for a circuit.', inputSchema: { type: 'object', properties: { circuit: { type: 'object', properties: { components: { type: 'array', items: { type: 'object' } }, wires: { type: 'array', items: { type: 'object' } } }, required: ['components', 'wires'] }, analysis: { type: 'string', enum: ['dc', 'ac'] }, frequency: { type: 'number', description: 'AC frequency in hertz' } }, required: ['circuit'], additionalProperties: false } }
];
async function mcpTool(name, args = {}, owner = mcpOwner) {
  if (name === 'list_projects') return projectList(owner);
  if (name === 'get_project') {
    const project = projectById(String(args.id || ''), owner);
    if (!project) throw new Error('Project not found.');
    return { id: project.id, name: project.name, createdAt: project.createdAt, updatedAt: project.updatedAt, circuit: JSON.parse(project.circuitJson) };
  }
  if (name === 'save_circuit') {
    const circuit = args.circuit;
    if (!circuit || !Array.isArray(circuit.components) || !Array.isArray(circuit.wires)) throw new Error('Circuit must include components and wires arrays.');
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const name = String(args.name || 'AI circuit').slice(0, 80);
    insertProject(id, owner, name, JSON.stringify(circuit), now, now);
    return { id, name, createdAt: now };
  }
  if (name === 'simulate_circuit') return simulateCircuit(args.circuit, { analysis: args.analysis || 'dc', frequency: Number(args.frequency) || 1000 });
  throw new Error(`Unknown MCP tool: ${name}`);
}
async function dispatchMcpMessage(message, owner, requestProtocol) {
  if (!message || message.jsonrpc !== '2.0' || typeof message.method !== 'string') {
    return { jsonrpc: '2.0', error: { code: -32600, message: 'Invalid JSON-RPC request.' }, id: message?.id ?? null };
  }
  const { id, method } = message;
  const params = message.params && typeof message.params === 'object' ? message.params : {};
  if (id === undefined && method.startsWith('notifications/')) return null;
  try {
    let result;
    if (method === 'initialize') {
      const offered = params.protocolVersion;
      const supported = ['2025-03-26', '2025-06-18', '2025-11-25'];
      result = { protocolVersion: supported.includes(offered) ? offered : '2025-11-25', capabilities: { tools: {} }, serverInfo: { name: 'circuit-maker', version: '1.0.0' } };
    } else if (method === 'ping') result = {};
    else if (method === 'tools/list') result = { tools: mcpTools };
    else if (method === 'tools/call') {
      const value = await mcpTool(params.name, params.arguments || {}, owner);
      result = { content: [{ type: 'text', text: JSON.stringify(value, null, 2) }] };
    } else throw Object.assign(new Error(`Method not found: ${method}`), { code: -32601 });
    if (id === undefined) return null;
    return { jsonrpc: '2.0', id, result, protocol: method === 'initialize' ? result.protocolVersion : requestProtocol };
  } catch (error) {
    if (id === undefined) return null;
    return { jsonrpc: '2.0', id, error: { code: error.code || -32602, message: error.message || 'Tool execution failed.' }, protocol: requestProtocol };
  }
}
app.use('/mcp', (req, res, next) => {
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Accept, Authorization, Content-Type, MCP-Protocol-Version');
  res.set('Access-Control-Expose-Headers', 'MCP-Protocol-Version');
  if (req.method === 'OPTIONS') return res.status(204).end();
  next();
});
app.post('/mcp', async (req, res) => {
  const bearer = req.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
  const personalOwner = bearer ? mcpTokenOwner(crypto.createHash('sha256').update(bearer).digest('hex')) : null;
  const isGlobalToken = Boolean(mcpToken && bearer === mcpToken);
  if (!mcpToken && !personalOwner) return res.status(503).json({ error: 'MCP is not configured. Sign in and create a personal token in Workbench settings, or set MCP_API_TOKEN on the server.' });
  if (!personalOwner && !isGlobalToken) return res.status(401).json({ error: 'A valid MCP bearer token is required.' });
  const owner = personalOwner || mcpOwner;
  const request = req.body;
  const protocol = req.get('MCP-Protocol-Version') || (Array.isArray(request) ? undefined : request?.params?.protocolVersion);
  const messages = Array.isArray(request) ? request : [request];
  if (!messages.length) return res.status(400).json({ jsonrpc: '2.0', error: { code: -32600, message: 'A JSON-RPC batch must contain at least one message.' }, id: null });
  const replies = [];
  for (const message of messages) {
    const reply = await dispatchMcpMessage(message, owner, protocol);
    if (reply) {
      if (reply.protocol) res.set('MCP-Protocol-Version', reply.protocol);
      delete reply.protocol;
      replies.push(reply);
    }
  }
  if (!replies.length) return res.status(202).end();
  res.json(Array.isArray(request) ? replies : replies[0]);
});
app.get('/mcp', (_req, res) => res.status(405).set('Allow', 'POST').end());

const dist = path.join(root, 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}
app.listen(port, '0.0.0.0', () => console.log(`Circuit Maker server listening on http://localhost:${port}`));
