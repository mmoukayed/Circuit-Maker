import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import express from 'express';
import initSqlJs from 'sql.js';
import { handleAppRequest } from './app.js';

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
const get = (sql, params = []) => all(sql, params)[0] || null;
const run = (sql, params = []) => {
  db.run(sql, params);
  const changes = db.getRowsModified();
  persistDb();
  return { changes };
};
const migrationsDir = path.join(root, 'migrations');
for (const file of fs.readdirSync(migrationsDir).filter((name) => name.endsWith('.sql')).sort()) {
  db.exec(fs.readFileSync(path.join(migrationsDir, file), 'utf8'));
}
if (!fs.existsSync(dbPath)) persistDb();

const sessionSecret = process.env.SESSION_SECRET || 'dev-only-change-this-session-secret';
if (process.env.NODE_ENV === 'production' && sessionSecret === 'dev-only-change-this-session-secret') {
  throw new Error('Set SESSION_SECRET before starting Circuit Maker in production.');
}

const store = {
  async projectList(owner) {
    return all('SELECT id, name, created_at AS createdAt, updated_at AS updatedAt FROM projects WHERE owner_id = ? ORDER BY updated_at DESC', [owner]);
  },
  async projectById(id, owner) {
    return get('SELECT id, name, circuit_json AS circuitJson, created_at AS createdAt, updated_at AS updatedAt FROM projects WHERE id = ? AND owner_id = ?', [id, owner]);
  },
  async sharedProjectById(id) {
    return get('SELECT id, name, circuit_json AS circuitJson, created_at AS createdAt, updated_at AS updatedAt FROM projects WHERE id = ?', [id]);
  },
  async insertProject(id, owner, name, circuit, createdAt, updatedAt) {
    return run('INSERT INTO projects(id, owner_id, name, circuit_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)', [id, owner, name, circuit, createdAt, updatedAt]);
  },
  async updateProject(name, circuit, updatedAt, id, owner) {
    return run('UPDATE projects SET name = ?, circuit_json = ?, updated_at = ? WHERE id = ? AND owner_id = ?', [name, circuit, updatedAt, id, owner]);
  },
  async renameProject(name, updatedAt, id, owner) {
    return run('UPDATE projects SET name = ?, updated_at = ? WHERE id = ? AND owner_id = ?', [name, updatedAt, id, owner]);
  },
  async deleteProject(id, owner) {
    return run('DELETE FROM projects WHERE id = ? AND owner_id = ?', [id, owner]);
  },
  async moveGuestProjects(owner, guest) {
    return run('UPDATE projects SET owner_id = ? WHERE owner_id = ?', [owner, guest]);
  },
  async deleteMcpTokens(owner) {
    return run('DELETE FROM mcp_tokens WHERE owner_id = ?', [owner]);
  },
  async insertMcpToken(tokenHash, owner, createdAt) {
    return run('INSERT INTO mcp_tokens(token_hash, owner_id, created_at) VALUES (?, ?, ?)', [tokenHash, owner, createdAt]);
  },
  async mcpTokenOwner(tokenHash) {
    return get('SELECT owner_id AS ownerId FROM mcp_tokens WHERE token_hash = ?', [tokenHash])?.ownerId || null;
  },
  async hasMcpToken(owner) {
    return Boolean(get('SELECT token_hash FROM mcp_tokens WHERE owner_id = ?', [owner]));
  },
  async insertOAuthClient({ clientId, clientSecretHash, clientName, redirectUrisJson, tokenEndpointAuthMethod, createdAt }) {
    return run('INSERT INTO oauth_clients(client_id, client_secret_hash, client_name, redirect_uris_json, token_endpoint_auth_method, created_at) VALUES (?, ?, ?, ?, ?, ?)', [clientId, clientSecretHash, clientName, redirectUrisJson, tokenEndpointAuthMethod, createdAt]);
  },
  async getOAuthClient(clientId) {
    return get('SELECT client_id AS clientId, client_secret_hash AS clientSecretHash, client_name AS clientName, redirect_uris_json AS redirectUrisJson, token_endpoint_auth_method AS tokenEndpointAuthMethod, created_at AS createdAt FROM oauth_clients WHERE client_id = ?', [clientId]);
  },
  async insertOAuthCode({ codeHash, clientId, ownerId, redirectUri, codeChallenge, scope, resource, expiresAt, createdAt }) {
    return run('INSERT INTO oauth_codes(code_hash, client_id, owner_id, redirect_uri, code_challenge, scope, resource, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', [codeHash, clientId, ownerId, redirectUri, codeChallenge, scope, resource, expiresAt, createdAt]);
  },
  async consumeOAuthCode(codeHash) {
    const row = get('SELECT code_hash AS codeHash, client_id AS clientId, owner_id AS ownerId, redirect_uri AS redirectUri, code_challenge AS codeChallenge, scope, resource, expires_at AS expiresAt FROM oauth_codes WHERE code_hash = ?', [codeHash]);
    if (!row) return null;
    const deleted = run('DELETE FROM oauth_codes WHERE code_hash = ?', [codeHash]);
    return deleted.changes > 0 ? row : null;
  },
  async insertOAuthRefreshToken({ tokenHash, clientId, ownerId, scope, resource, expiresAt, createdAt }) {
    return run('INSERT INTO oauth_refresh_tokens(token_hash, client_id, owner_id, scope, resource, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', [tokenHash, clientId, ownerId, scope, resource, expiresAt, createdAt]);
  },
  async consumeOAuthRefreshToken(tokenHash) {
    const row = get('SELECT token_hash AS tokenHash, client_id AS clientId, owner_id AS ownerId, scope, resource, expires_at AS expiresAt FROM oauth_refresh_tokens WHERE token_hash = ?', [tokenHash]);
    if (!row) return null;
    const deleted = run('DELETE FROM oauth_refresh_tokens WHERE token_hash = ?', [tokenHash]);
    return deleted.changes > 0 ? row : null;
  }
};

async function readNodeRequestBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks);
}

app.use(async (req, res, next) => {
  if (!req.path.startsWith('/api/') && req.path !== '/mcp' && !req.path.startsWith('/.well-known/') && !req.path.startsWith('/oauth/')) return next();
  try {
    const host = req.get('host') || `localhost:${port}`;
    const fullUrl = `${req.protocol}://${host}${req.originalUrl}`;
    const headers = new Headers();
    for (const [key, value] of Object.entries(req.headers)) {
      if (Array.isArray(value)) {
        for (const item of value) headers.append(key, item);
      } else if (value !== undefined) {
        headers.set(key, String(value));
      }
    }
    const hasBody = !['GET', 'HEAD'].includes(req.method.toUpperCase());
    const body = hasBody ? await readNodeRequestBody(req) : undefined;
    const webRequest = new Request(fullUrl, { method: req.method, headers, body });
    const response = await handleAppRequest(webRequest, { store, env: process.env, runtime: 'node' });
    if (!response) return next();

    res.status(response.status);
    for (const [key, value] of response.headers.entries()) {
      if (key.toLowerCase() !== 'set-cookie') res.setHeader(key, value);
    }
    const setCookies = response.headers.getSetCookie?.() || [];
    if (setCookies.length) res.setHeader('set-cookie', setCookies);
    if (response.body) {
      res.send(Buffer.from(await response.arrayBuffer()));
    } else {
      res.end();
    }
  } catch (error) {
    next(error);
  }
});

const dist = path.join(root, 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}
app.listen(port, '0.0.0.0', () => console.log(`Circuit Maker server listening on http://localhost:${port}`));
