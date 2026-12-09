import { pkceS256Challenge, randomHex, sha256Hex, signJwt, verifyJwt } from './crypto.js';

export const OAUTH_SCOPES = ['mcp:tools', 'projects:read', 'projects:write', 'simulate'];

const OAUTH_CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type'
};

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isValidRedirectUri(candidate) {
  try {
    const parsed = new URL(candidate);
    if (parsed.hash) return false;
    if (parsed.protocol === 'https:') return true;
    return parsed.protocol === 'http:' && (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
  } catch {
    return false;
  }
}

async function resolveOAuthClient(store, clientId, redirectUri) {
  if (!clientId || !redirectUri || !isValidRedirectUri(redirectUri)) return null;
  const stored = await store.getOAuthClient(clientId);
  if (stored) {
    let redirectUris = [];
    try { redirectUris = JSON.parse(stored.redirectUrisJson); } catch { redirectUris = []; }
    if (!Array.isArray(redirectUris) || !redirectUris.includes(redirectUri)) return null;
    return {
      clientId: stored.clientId,
      clientName: stored.clientName,
      redirectUris,
      tokenEndpointAuthMethod: stored.tokenEndpointAuthMethod,
      clientSecretHash: stored.clientSecretHash
    };
  }
  if (clientId.startsWith('https://')) {
    try {
      const response = await fetch(clientId, {
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(5000)
      });
      if (!response.ok) return null;
      const doc = await response.json();
      if (doc?.client_id !== clientId || !Array.isArray(doc.redirect_uris)) return null;
      if (!doc.redirect_uris.includes(redirectUri)) return null;
      return {
        clientId,
        clientName: String(doc.client_name || new URL(clientId).hostname),
        redirectUris: doc.redirect_uris,
        tokenEndpointAuthMethod: doc.token_endpoint_auth_method || 'none',
        clientSecretHash: null
      };
    } catch {
      return null;
    }
  }
  return null;
}

async function resolveClientForToken(store, clientId) {
  if (!clientId) return null;
  const stored = await store.getOAuthClient(clientId);
  if (stored) return stored;
  if (clientId.startsWith('https://')) {
    return { clientId, clientName: clientId, tokenEndpointAuthMethod: 'none', clientSecretHash: null };
  }
  return null;
}

function parseBasicAuth(header) {
  const match = header?.match(/^Basic\s+(.+)$/i);
  if (!match) return null;
  try {
    const decoded = atob(match[1]);
    const idx = decoded.indexOf(':');
    if (idx < 0) return null;
    return {
      clientId: decodeURIComponent(decoded.slice(0, idx)),
      clientSecret: decodeURIComponent(decoded.slice(idx + 1))
    };
  } catch {
    return null;
  }
}

async function parseTokenRequestBody(request) {
  const contentType = request.headers.get('content-type') || '';
  const text = await request.text();
  if (contentType.includes('application/json')) {
    const parsed = JSON.parse(text || '{}');
    return Object.fromEntries(Object.entries(parsed).map(([k, v]) => [k, v == null ? '' : String(v)]));
  }
  const params = new URLSearchParams(text);
  return Object.fromEntries(params.entries());
}

function oauthErrorJson(error, description, status = 400) {
  return Response.json(
    { error, error_description: description },
    { status, headers: { ...OAUTH_CORS_HEADERS, 'Cache-Control': 'no-store' } }
  );
}

function redirectWithParams(redirectUri, params) {
  const target = new URL(redirectUri);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') target.searchParams.set(key, String(value));
  }
  return new Response(null, { status: 302, headers: { Location: target.toString() } });
}

function renderConsentHtml({ user, clientName, redirectHost, scope, consentToken, errorText = '' }) {
  const scopes = (scope || 'mcp:tools').split(/\s+/).filter(Boolean);
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Authorize ${escapeHtml(clientName)} — Circuit Maker</title>
  <style>
    :root { color-scheme: dark; font-family: 'Manrope', system-ui, -apple-system, sans-serif; }
    * { box-sizing: border-box; }
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 20px; background: #0a0f13; color: #e4eaf0; }
    .card { width: min(440px, 100%); background: #11171d; border: 1px solid #222c34; border-radius: 12px; padding: 24px; box-shadow: 0 20px 70px rgba(0,0,0,.45); }
    .brand { display: flex; align-items: center; gap: 9px; font-weight: 800; font-size: 15px; letter-spacing: -.4px; margin-bottom: 18px; }
    .brand span { color: #54d9c5; }
    .dot { width: 9px; height: 9px; border-radius: 50%; background: #54d9c5; box-shadow: 0 0 12px rgba(84,217,197,.6); }
    h1 { margin: 0 0 8px; font-size: 19px; letter-spacing: -.3px; }
    .sub { margin: 0 0 18px; color: #8e9ba7; font-size: 13px; line-height: 1.5; }
    .sub strong { color: #e4eaf0; }
    .user-box { display: flex; align-items: center; gap: 11px; padding: 11px 12px; background: #0d1318; border: 1px solid #1a242b; border-radius: 8px; margin-bottom: 16px; }
    .user-box img { width: 32px; height: 32px; border-radius: 50%; object-fit: cover; }
    .user-box .avatar { width: 32px; height: 32px; border-radius: 50%; display: grid; place-items: center; background: rgba(84,217,197,.15); color: #54d9c5; font-weight: 700; }
    .user-meta strong { display: block; font-size: 13px; }
    .user-meta small { color: #8e9ba7; font-size: 11px; }
    .scopes { margin: 0 0 20px; padding: 12px 14px; background: #0d1318; border: 1px solid #1a242b; border-radius: 8px; }
    .scopes-title { font-size: 10px; font-weight: 800; letter-spacing: 1px; color: #62717e; margin-bottom: 8px; }
    .scopes ul { margin: 0; padding-left: 18px; color: #b7c4cf; font-size: 12px; line-height: 1.7; }
    .err { margin-bottom: 14px; padding: 10px 12px; border-radius: 6px; background: rgba(255,129,127,.1); border: 1px solid rgba(255,129,127,.3); color: #ff9c9a; font-size: 12px; }
    .actions { display: flex; gap: 10px; }
    button { flex: 1; height: 38px; border-radius: 7px; font-weight: 700; font-size: 13px; cursor: pointer; border: 1px solid transparent; }
    .deny { background: transparent; border-color: #222c34; color: #8e9ba7; }
    .deny:hover { background: #151d24; color: #e4eaf0; }
    .allow { background: #54d9c5; color: #09201d; }
    .allow:hover { background: #81f2d9; }
    .foot { margin-top: 14px; color: #62717e; font-size: 11px; text-align: center; }
  </style>
</head>
<body>
  <div class="card">
    <div class="brand"><i class="dot"></i>circuit<span>maker</span></div>
    <h1>Connect ${escapeHtml(clientName)}</h1>
    <p class="sub"><strong>${escapeHtml(clientName)}</strong> (redirecting to <code>${escapeHtml(redirectHost)}</code>) is requesting permission to access your Circuit Maker workspace via MCP.</p>
    <div class="user-box">
      ${user.picture ? `<img src="${escapeHtml(user.picture)}" alt="" />` : `<div class="avatar">${escapeHtml((user.name || user.email || 'U').slice(0, 1).toUpperCase())}</div>`}
      <div class="user-meta"><strong>${escapeHtml(user.name || 'Signed in user')}</strong><small>${escapeHtml(user.email || '')}</small></div>
    </div>
    ${errorText ? `<div class="err">${escapeHtml(errorText)}</div>` : ''}
    <div class="scopes">
      <div class="scopes-title">PERMISSIONS REQUESTED</div>
      <ul>
        <li>View, create, modify, and delete circuits in your account</li>
        <li>Add, edit, remove, and wire schematic components</li>
        <li>Run DC/AC simulations and multimeter measurements</li>
        <li>Requested scope: <code>${escapeHtml(scopes.join(' '))}</code></li>
      </ul>
    </div>
    <form method="POST" action="/oauth/authorize">
      <input type="hidden" name="consent_token" value="${escapeHtml(consentToken)}" />
      <div class="actions">
        <button class="deny" type="submit" name="decision" value="deny">Cancel</button>
        <button class="allow" type="submit" name="decision" value="approve">Approve &amp; Connect</button>
      </div>
    </form>
    <div class="foot">You can revoke access anytime or sign out from Circuit Maker.</div>
  </div>
</body>
</html>`;
}

export function mcpResourceUrl(baseUrl) {
  return `${baseUrl}/mcp`;
}

function normalizeResourceUrl(value) {
  return String(value || '').replace(/\/+$/, '');
}

export function mcpWwwAuthenticate(baseUrl, error = '') {
  const resourceMetadata = `${baseUrl}/.well-known/oauth-protected-resource`;
  if (error) return `Bearer error="${error}", resource_metadata="${resourceMetadata}"`;
  return `Bearer resource_metadata="${resourceMetadata}"`;
}

export async function verifyMcpOAuthToken(bearer, sessionSecret, baseUrl) {
  const payload = await verifyJwt(bearer, sessionSecret);
  if (!payload || payload.typ !== 'mcp_access' || !payload.sub) return null;
  const expected = normalizeResourceUrl(mcpResourceUrl(baseUrl));
  if (payload.aud && normalizeResourceUrl(payload.aud) !== expected) {
    try {
      const audUrl = new URL(payload.aud);
      if (audUrl.pathname.replace(/\/+$/, '') !== '/mcp') return null;
    } catch {
      return null;
    }
  }
  return payload;
}

/**
 * Handles RFC 9728 Protected Resource Metadata, RFC 8414 Authorization Server Metadata,
 * RFC 7591 Dynamic Client Registration, and OAuth 2.1 Authorization Code + PKCE S256 + Refresh flows.
 */
export async function handleOAuthRequest(request, { store, env, url, baseUrl, sessionSecret, user, cookies, isSecure, serializeCookie }) {
  const { pathname } = url;
  const method = request.method.toUpperCase();

  if (pathname.startsWith('/.well-known/') || pathname.startsWith('/oauth/')) {
    if (method === 'OPTIONS') return new Response(null, { status: 204, headers: OAUTH_CORS_HEADERS });
  }

  if (pathname === '/.well-known/oauth-protected-resource' || pathname === '/.well-known/oauth-protected-resource/mcp') {
    if (method !== 'GET') return new Response(null, { status: 405, headers: OAUTH_CORS_HEADERS });
    return Response.json(
      {
        resource: mcpResourceUrl(baseUrl),
        authorization_servers: [baseUrl],
        bearer_methods_supported: ['header'],
        scopes_supported: OAUTH_SCOPES
      },
      { headers: { ...OAUTH_CORS_HEADERS, 'Cache-Control': 'public, max-age=300', Vary: 'Host, X-Forwarded-Host, X-Forwarded-Proto' } }
    );
  }

  if (
    pathname === '/.well-known/oauth-authorization-server'
    || pathname === '/.well-known/oauth-authorization-server/mcp'
    || pathname === '/.well-known/openid-configuration'
    || pathname === '/.well-known/openid-configuration/mcp'
  ) {
    if (method !== 'GET') return new Response(null, { status: 405, headers: OAUTH_CORS_HEADERS });
    return Response.json(
      {
        issuer: baseUrl,
        authorization_endpoint: `${baseUrl}/oauth/authorize`,
        token_endpoint: `${baseUrl}/oauth/token`,
        registration_endpoint: `${baseUrl}/oauth/register`,
        revocation_endpoint: `${baseUrl}/oauth/revoke`,
        response_types_supported: ['code'],
        grant_types_supported: ['authorization_code', 'refresh_token'],
        code_challenge_methods_supported: ['S256'],
        token_endpoint_auth_methods_supported: ['none', 'client_secret_post', 'client_secret_basic'],
        scopes_supported: OAUTH_SCOPES,
        client_id_metadata_document_supported: true
      },
      { headers: { ...OAUTH_CORS_HEADERS, 'Cache-Control': 'public, max-age=300', Vary: 'Host, X-Forwarded-Host, X-Forwarded-Proto' } }
    );
  }

  if (pathname === '/oauth/register') {
    if (method !== 'POST') return new Response(null, { status: 405, headers: OAUTH_CORS_HEADERS });
    let body;
    try {
      body = await request.json();
    } catch {
      return oauthErrorJson('invalid_client_metadata', 'Request body must be valid JSON.');
    }
    const redirectUris = Array.isArray(body?.redirect_uris) ? body.redirect_uris.map((item) => String(item).trim()).filter(Boolean) : [];
    if (!redirectUris.length || !redirectUris.every(isValidRedirectUri)) {
      return oauthErrorJson('invalid_redirect_uri', 'Provide one or more valid https:// or localhost redirect_uris.');
    }
    const authMethod = ['none', 'client_secret_post', 'client_secret_basic'].includes(body?.token_endpoint_auth_method)
      ? body.token_endpoint_auth_method
      : 'none';
    const clientId = `cm_${randomHex(16)}`;
    const clientName = String(body?.client_name || 'MCP Client').trim().slice(0, 80) || 'MCP Client';
    const clientSecret = authMethod === 'none' ? null : randomHex(24);
    const clientSecretHash = clientSecret ? await sha256Hex(clientSecret) : null;
    const now = new Date().toISOString();
    await store.insertOAuthClient({
      clientId,
      clientSecretHash,
      clientName,
      redirectUrisJson: JSON.stringify(redirectUris),
      tokenEndpointAuthMethod: authMethod,
      createdAt: now
    });
    const issuedAt = Math.floor(Date.now() / 1000);
    return Response.json(
      {
        client_id: clientId,
        ...(clientSecret ? { client_secret: clientSecret, client_secret_expires_at: 0 } : {}),
        client_id_issued_at: issuedAt,
        client_name: clientName,
        redirect_uris: redirectUris,
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
        token_endpoint_auth_method: authMethod,
        scope: OAUTH_SCOPES.join(' ')
      },
      { status: 201, headers: { ...OAUTH_CORS_HEADERS, 'Cache-Control': 'no-store' } }
    );
  }

  if (pathname === '/oauth/authorize') {
    if (method === 'GET') {
      const responseType = url.searchParams.get('response_type');
      const clientId = url.searchParams.get('client_id') || '';
      const redirectUri = url.searchParams.get('redirect_uri') || '';
      const codeChallenge = url.searchParams.get('code_challenge') || '';
      const codeChallengeMethod = url.searchParams.get('code_challenge_method') || '';
      const state = url.searchParams.get('state') || '';
      const scope = (url.searchParams.get('scope') || 'mcp:tools').trim();
      const resource = url.searchParams.get('resource') || mcpResourceUrl(baseUrl);

      const client = await resolveOAuthClient(store, clientId, redirectUri);
      if (!client) {
        return new Response('Unknown OAuth client or invalid redirect_uri.', { status: 400 });
      }
      if (responseType !== 'code') {
        return redirectWithParams(redirectUri, { error: 'unsupported_response_type', state });
      }
      if (!codeChallenge || codeChallengeMethod !== 'S256') {
        return redirectWithParams(redirectUri, { error: 'invalid_request', error_description: 'PKCE S256 is required.', state });
      }

      if (!user?.sub) {
        if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
          return new Response('Google sign in is not configured on this server.', { status: 503 });
        }
        return new Response(null, {
          status: 302,
          headers: { Location: `/api/auth/google?next=${encodeURIComponent(url.pathname + url.search)}` }
        });
      }

      const nonce = randomHex(16);
      const consentToken = await signJwt(
        {
          typ: 'oauth_consent',
          sub: user.sub,
          nonce,
          clientId: client.clientId,
          redirectUri,
          codeChallenge,
          state,
          scope,
          resource
        },
        sessionSecret,
        10 * 60
      );
      const headers = new Headers({ 'content-type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      headers.append('Set-Cookie', serializeCookie('cm_oauth_consent', nonce, { httpOnly: true, sameSite: 'Lax', secure: isSecure, maxAge: 10 * 60 }));
      return new Response(
        renderConsentHtml({
          user,
          clientName: client.clientName,
          redirectHost: new URL(redirectUri).host,
          scope,
          consentToken
        }),
        { status: 200, headers }
      );
    }

    if (method === 'POST') {
      if (!user?.sub) return new Response('Session expired. Restart authorization.', { status: 401 });
      const form = await parseTokenRequestBody(request);
      const payload = await verifyJwt(form.consent_token, sessionSecret);
      if (!payload || payload.typ !== 'oauth_consent' || payload.sub !== user.sub || !cookies.cm_oauth_consent || payload.nonce !== cookies.cm_oauth_consent) {
        return new Response('Invalid or expired authorization request.', { status: 400 });
      }
      const headers = new Headers();
      headers.append('Set-Cookie', serializeCookie('cm_oauth_consent', '', { httpOnly: true, sameSite: 'Lax', secure: isSecure, maxAge: 0 }));

      if (form.decision !== 'approve') {
        const denied = redirectWithParams(payload.redirectUri, { error: 'access_denied', state: payload.state });
        headers.set('Location', denied.headers.get('Location'));
        return new Response(null, { status: 302, headers });
      }

      const code = randomHex(32);
      const now = Date.now();
      await store.insertOAuthCode({
        codeHash: await sha256Hex(code),
        clientId: payload.clientId,
        ownerId: `google:${user.sub}`,
        redirectUri: payload.redirectUri,
        codeChallenge: payload.codeChallenge,
        scope: payload.scope || 'mcp:tools',
        resource: payload.resource || mcpResourceUrl(baseUrl),
        expiresAt: new Date(now + 5 * 60 * 1000).toISOString(),
        createdAt: new Date(now).toISOString()
      });
      const approved = redirectWithParams(payload.redirectUri, { code, state: payload.state });
      headers.set('Location', approved.headers.get('Location'));
      return new Response(null, { status: 302, headers });
    }
    return new Response(null, { status: 405 });
  }

  if (pathname === '/oauth/token') {
    if (method !== 'POST') return new Response(null, { status: 405, headers: OAUTH_CORS_HEADERS });
    let params;
    try {
      params = await parseTokenRequestBody(request);
    } catch {
      return oauthErrorJson('invalid_request', 'Could not parse token request body.');
    }
    const basic = parseBasicAuth(request.headers.get('authorization'));
    const clientId = basic?.clientId || params.client_id || '';
    const clientSecret = basic?.clientSecret || params.client_secret || '';
    const client = await resolveClientForToken(store, clientId);
    if (!client) return oauthErrorJson('invalid_client', 'Unknown OAuth client.', 401);
    if (client.clientSecretHash) {
      if (!clientSecret || (await sha256Hex(clientSecret)) !== client.clientSecretHash) {
        return oauthErrorJson('invalid_client', 'Invalid client credentials.', 401);
      }
    }

    const grantType = params.grant_type;
    if (grantType === 'authorization_code') {
      const code = params.code || '';
      const redirectUri = params.redirect_uri || '';
      const codeVerifier = params.code_verifier || '';
      if (!code || !redirectUri || !codeVerifier) {
        return oauthErrorJson('invalid_request', 'code, redirect_uri, and code_verifier are required.');
      }
      const record = await store.consumeOAuthCode(await sha256Hex(code));
      if (!record || new Date(record.expiresAt).getTime() <= Date.now()) {
        return oauthErrorJson('invalid_grant', 'Authorization code is invalid or expired.');
      }
      if (record.clientId !== clientId || record.redirectUri !== redirectUri) {
        return oauthErrorJson('invalid_grant', 'Authorization code does not match client or redirect_uri.');
      }
      if ((await pkceS256Challenge(codeVerifier)) !== record.codeChallenge) {
        return oauthErrorJson('invalid_grant', 'PKCE code_verifier validation failed.');
      }
      if (
        params.resource
        && normalizeResourceUrl(params.resource) !== normalizeResourceUrl(record.resource)
        && normalizeResourceUrl(params.resource) !== normalizeResourceUrl(mcpResourceUrl(baseUrl))
      ) {
        return oauthErrorJson('invalid_target', 'Resource parameter does not match granted resource.');
      }

      const accessToken = await signJwt(
        {
          typ: 'mcp_access',
          sub: record.ownerId,
          client_id: record.clientId,
          scope: record.scope,
          aud: record.resource || mcpResourceUrl(baseUrl)
        },
        sessionSecret,
        3600
      );
      const refreshToken = randomHex(32);
      const now = Date.now();
      await store.insertOAuthRefreshToken({
        tokenHash: await sha256Hex(refreshToken),
        clientId: record.clientId,
        ownerId: record.ownerId,
        scope: record.scope,
        resource: record.resource || mcpResourceUrl(baseUrl),
        expiresAt: new Date(now + 30 * 24 * 60 * 60 * 1000).toISOString(),
        createdAt: new Date(now).toISOString()
      });
      return Response.json(
        {
          access_token: accessToken,
          token_type: 'Bearer',
          expires_in: 3600,
          refresh_token: refreshToken,
          scope: record.scope
        },
        { headers: { ...OAUTH_CORS_HEADERS, 'Cache-Control': 'no-store' } }
      );
    }

    if (grantType === 'refresh_token') {
      const refreshToken = params.refresh_token || '';
      if (!refreshToken) return oauthErrorJson('invalid_request', 'refresh_token is required.');
      const record = await store.consumeOAuthRefreshToken(await sha256Hex(refreshToken));
      if (!record || new Date(record.expiresAt).getTime() <= Date.now() || record.clientId !== clientId) {
        return oauthErrorJson('invalid_grant', 'Refresh token is invalid or expired.');
      }
      const nextRefresh = randomHex(32);
      const now = Date.now();
      await store.insertOAuthRefreshToken({
        tokenHash: await sha256Hex(nextRefresh),
        clientId: record.clientId,
        ownerId: record.ownerId,
        scope: record.scope,
        resource: record.resource || mcpResourceUrl(baseUrl),
        expiresAt: new Date(now + 30 * 24 * 60 * 60 * 1000).toISOString(),
        createdAt: new Date(now).toISOString()
      });
      const accessToken = await signJwt(
        {
          typ: 'mcp_access',
          sub: record.ownerId,
          client_id: record.clientId,
          scope: record.scope,
          aud: record.resource || mcpResourceUrl(baseUrl)
        },
        sessionSecret,
        3600
      );
      return Response.json(
        {
          access_token: accessToken,
          token_type: 'Bearer',
          expires_in: 3600,
          refresh_token: nextRefresh,
          scope: record.scope
        },
        { headers: { ...OAUTH_CORS_HEADERS, 'Cache-Control': 'no-store' } }
      );
    }

    return oauthErrorJson('unsupported_grant_type', 'Supported grant types are authorization_code and refresh_token.');
  }

  if (pathname === '/oauth/revoke') {
    if (method !== 'POST') return new Response(null, { status: 405, headers: OAUTH_CORS_HEADERS });
    try {
      const params = await parseTokenRequestBody(request);
      if (params.token) await store.consumeOAuthRefreshToken(await sha256Hex(params.token));
    } catch {
      // RFC 7009 returns 200 even if token is unknown or malformed.
    }
    return new Response(null, { status: 200, headers: OAUTH_CORS_HEADERS });
  }

  return null;
}
