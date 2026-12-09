/**
 * Cloudflare D1 storage adapter matching the async store interface used by server/app.js.
 */
export function createD1Store(db) {
  return {
    async projectList(owner) {
      const { results } = await db
        .prepare('SELECT id, name, created_at AS createdAt, updated_at AS updatedAt FROM projects WHERE owner_id = ? ORDER BY updated_at DESC')
        .bind(owner)
        .all();
      return results || [];
    },
    async projectById(id, owner) {
      return await db
        .prepare('SELECT id, name, circuit_json AS circuitJson, created_at AS createdAt, updated_at AS updatedAt FROM projects WHERE id = ? AND owner_id = ?')
        .bind(id, owner)
        .first();
    },
    async sharedProjectById(id) {
      return await db
        .prepare('SELECT id, name, circuit_json AS circuitJson, created_at AS createdAt, updated_at AS updatedAt FROM projects WHERE id = ?')
        .bind(id)
        .first();
    },
    async insertProject(id, owner, name, circuit, createdAt, updatedAt) {
      const res = await db
        .prepare('INSERT INTO projects(id, owner_id, name, circuit_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(id, owner, name, circuit, createdAt, updatedAt)
        .run();
      return { changes: res.meta?.changes ?? 0 };
    },
    async updateProject(name, circuit, updatedAt, id, owner) {
      const res = await db
        .prepare('UPDATE projects SET name = ?, circuit_json = ?, updated_at = ? WHERE id = ? AND owner_id = ?')
        .bind(name, circuit, updatedAt, id, owner)
        .run();
      return { changes: res.meta?.changes ?? 0 };
    },
    async renameProject(name, updatedAt, id, owner) {
      const res = await db
        .prepare('UPDATE projects SET name = ?, updated_at = ? WHERE id = ? AND owner_id = ?')
        .bind(name, updatedAt, id, owner)
        .run();
      return { changes: res.meta?.changes ?? 0 };
    },
    async deleteProject(id, owner) {
      const res = await db
        .prepare('DELETE FROM projects WHERE id = ? AND owner_id = ?')
        .bind(id, owner)
        .run();
      return { changes: res.meta?.changes ?? 0 };
    },
    async moveGuestProjects(owner, guest) {
      const res = await db
        .prepare('UPDATE projects SET owner_id = ? WHERE owner_id = ?')
        .bind(owner, guest)
        .run();
      return { changes: res.meta?.changes ?? 0 };
    },
    async deleteMcpTokens(owner) {
      const res = await db
        .prepare('DELETE FROM mcp_tokens WHERE owner_id = ?')
        .bind(owner)
        .run();
      return { changes: res.meta?.changes ?? 0 };
    },
    async insertMcpToken(tokenHash, owner, createdAt) {
      const res = await db
        .prepare('INSERT INTO mcp_tokens(token_hash, owner_id, created_at) VALUES (?, ?, ?)')
        .bind(tokenHash, owner, createdAt)
        .run();
      return { changes: res.meta?.changes ?? 0 };
    },
    async mcpTokenOwner(tokenHash) {
      const row = await db
        .prepare('SELECT owner_id AS ownerId FROM mcp_tokens WHERE token_hash = ?')
        .bind(tokenHash)
        .first();
      return row?.ownerId || null;
    },
    async hasMcpToken(owner) {
      const row = await db
        .prepare('SELECT token_hash AS tokenHash FROM mcp_tokens WHERE owner_id = ? LIMIT 1')
        .bind(owner)
        .first();
      return Boolean(row);
    },
    async insertOAuthClient({ clientId, clientSecretHash, clientName, redirectUrisJson, tokenEndpointAuthMethod, createdAt }) {
      const res = await db
        .prepare('INSERT INTO oauth_clients(client_id, client_secret_hash, client_name, redirect_uris_json, token_endpoint_auth_method, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(clientId, clientSecretHash, clientName, redirectUrisJson, tokenEndpointAuthMethod, createdAt)
        .run();
      return { changes: res.meta?.changes ?? 0 };
    },
    async getOAuthClient(clientId) {
      return await db
        .prepare('SELECT client_id AS clientId, client_secret_hash AS clientSecretHash, client_name AS clientName, redirect_uris_json AS redirectUrisJson, token_endpoint_auth_method AS tokenEndpointAuthMethod, created_at AS createdAt FROM oauth_clients WHERE client_id = ?')
        .bind(clientId)
        .first();
    },
    async insertOAuthCode({ codeHash, clientId, ownerId, redirectUri, codeChallenge, scope, resource, expiresAt, createdAt }) {
      const res = await db
        .prepare('INSERT INTO oauth_codes(code_hash, client_id, owner_id, redirect_uri, code_challenge, scope, resource, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(codeHash, clientId, ownerId, redirectUri, codeChallenge, scope, resource, expiresAt, createdAt)
        .run();
      return { changes: res.meta?.changes ?? 0 };
    },
    async consumeOAuthCode(codeHash) {
      const row = await db
        .prepare('SELECT code_hash AS codeHash, client_id AS clientId, owner_id AS ownerId, redirect_uri AS redirectUri, code_challenge AS codeChallenge, scope, resource, expires_at AS expiresAt FROM oauth_codes WHERE code_hash = ?')
        .bind(codeHash)
        .first();
      if (!row) return null;
      const res = await db.prepare('DELETE FROM oauth_codes WHERE code_hash = ?').bind(codeHash).run();
      return (res.meta?.changes ?? 0) > 0 ? row : null;
    },
    async insertOAuthRefreshToken({ tokenHash, clientId, ownerId, scope, resource, expiresAt, createdAt }) {
      const res = await db
        .prepare('INSERT INTO oauth_refresh_tokens(token_hash, client_id, owner_id, scope, resource, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .bind(tokenHash, clientId, ownerId, scope, resource, expiresAt, createdAt)
        .run();
      return { changes: res.meta?.changes ?? 0 };
    },
    async consumeOAuthRefreshToken(tokenHash) {
      const row = await db
        .prepare('SELECT token_hash AS tokenHash, client_id AS clientId, owner_id AS ownerId, scope, resource, expires_at AS expiresAt FROM oauth_refresh_tokens WHERE token_hash = ?')
        .bind(tokenHash)
        .first();
      if (!row) return null;
      const res = await db.prepare('DELETE FROM oauth_refresh_tokens WHERE token_hash = ?').bind(tokenHash).run();
      return (res.meta?.changes ?? 0) > 0 ? row : null;
    }
  };
}
