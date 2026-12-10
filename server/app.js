import { simulateCircuit } from '../shared/solver.js';
import { randomHex, sha256Hex, signJwt, verifyJwt } from './crypto.js';
import { dispatchMcpMessage } from './mcp.js';
import { handleOAuthRequest, mcpWwwAuthenticate, verifyMcpOAuthToken } from './oauth.js';

const DEV_SESSION_SECRET = 'dev-only-change-this-session-secret';
const MAX_JSON_BYTES = 4 * 1024 * 1024;
const encoder = new TextEncoder();

function isLocalHost(hostname) {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
}

function requestHostName(request, url) {
  const hostHeader = request.headers.get('x-forwarded-host') || request.headers.get('host') || '';
  return hostHeader.split(':')[0].trim().toLowerCase() || url.hostname.toLowerCase();
}

function isLocalRequest(request, url) {
  return isLocalHost(url.hostname) || isLocalHost(requestHostName(request, url));
}

function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader) return cookies;
  for (const part of cookieHeader.split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const rawKey = part.slice(0, eq).trim();
    const rawValue = part.slice(eq + 1).trim();
    if (!rawKey) continue;
    try {
      cookies[decodeURIComponent(rawKey)] = decodeURIComponent(rawValue);
    } catch {
      cookies[rawKey] = rawValue;
    }
  }
  return cookies;
}

function serializeCookie(name, value, { httpOnly = true, sameSite = 'Lax', secure = false, maxAge, path = '/' } = {}) {
  const parts = [`${encodeURIComponent(name)}=${encodeURIComponent(value)}`, `Path=${path}`, `SameSite=${sameSite}`];
  if (maxAge !== undefined) {
    parts.push(`Max-Age=${maxAge}`);
    if (maxAge <= 0) parts.push('Expires=Thu, 01 Jan 1970 00:00:00 GMT');
  }
  if (httpOnly) parts.push('HttpOnly');
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

function safeReturnPath(candidate) {
  try {
    const parsed = new URL(candidate || '/', 'https://circuit-maker.invalid');
    return parsed.origin === 'https://circuit-maker.invalid' ? `${parsed.pathname}${parsed.search}${parsed.hash}` : '/';
  } catch {
    return '/';
  }
}

function resolveBaseUrl(request, env, url) {
  const local = isLocalRequest(request, url);
  if (!local && env.PUBLIC_URL) {
    return String(env.PUBLIC_URL).replace(/\/$/, '');
  }
  const forwardedProto = request.headers.get('x-forwarded-proto');
  const proto = forwardedProto ? `${forwardedProto.split(',')[0].trim()}:` : (local ? 'http:' : url.protocol);
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host') || url.host;
  return `${proto}//${host}`;
}

function resolveSessionSecret(request, env, url) {
  const secret = env.SESSION_SECRET || DEV_SESSION_SECRET;
  const isProdRuntime = env.NODE_ENV === 'production' || !isLocalRequest(request, url);
  if (isProdRuntime && secret === DEV_SESSION_SECRET) {
    throw new Error('Set SESSION_SECRET before starting Circuit Maker in production.');
  }
  return secret;
}

async function readJsonBody(request) {
  const contentLength = Number(request.headers.get('content-length'));
  if (Number.isFinite(contentLength) && contentLength > MAX_JSON_BYTES) {
    throw Object.assign(new Error('Request body exceeds the 4 MB limit.'), { status: 413 });
  }
  const text = await request.text();
  if (encoder.encode(text).length > MAX_JSON_BYTES) {
    throw Object.assign(new Error('Request body exceeds the 4 MB limit.'), { status: 413 });
  }
  if (!text.trim()) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw Object.assign(new Error('Invalid JSON request body.'), { status: 400 });
  }
}

const MCP_CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Accept, Authorization, Content-Type, MCP-Protocol-Version, Mcp-Session-Id',
  'Access-Control-Expose-Headers': 'MCP-Protocol-Version, WWW-Authenticate, Mcp-Session-Id'
};

export { signJwt, verifyJwt };

/**
 * Runtime-agnostic Web Fetch handler for API, Google OAuth, OAuth 2.1 provider, and MCP endpoints.
 * Returns null when the request should fall through to static asset / SPA serving.
 */
export async function handleAppRequest(request, { store, env = {}, url = new URL(request.url), runtime = 'web' } = {}) {
  const { pathname } = url;
  const method = request.method.toUpperCase();
  const isOAuthRoute = pathname.startsWith('/.well-known/') || pathname.startsWith('/oauth/');
  const isMcpRoute = pathname === '/mcp';
  const isApiRoute = pathname.startsWith('/api/');

  if (!isOAuthRoute && !isMcpRoute && !isApiRoute) return null;

  if (pathname === '/api/health' && method === 'GET') {
    return Response.json({ ok: true, runtime, firebase: Boolean(env.FIREBASE_API_KEY && env.FIREBASE_PROJECT_ID && env.FIREBASE_APP_ID) });
  }

  if (pathname === '/api/firebase-config' && method === 'GET') {
    const apiKey = env.FIREBASE_API_KEY || '';
    const projectId = env.FIREBASE_PROJECT_ID || '';
    const appId = env.FIREBASE_APP_ID || '';
    if (!apiKey || !projectId || !appId) {
      return Response.json({ enabled: false, reason: 'Set FIREBASE_API_KEY, FIREBASE_PROJECT_ID, and FIREBASE_APP_ID to enable Analytics and Performance Monitoring.' });
    }
    return Response.json({
      enabled: true,
      config: {
        apiKey,
        authDomain: env.FIREBASE_AUTH_DOMAIN || `${projectId}.firebaseapp.com`,
        projectId,
        appId,
        ...(env.FIREBASE_MEASUREMENT_ID ? { measurementId: env.FIREBASE_MEASUREMENT_ID } : {})
      }
    });
  }

  let sessionSecret;
  try {
    sessionSecret = resolveSessionSecret(request, env, url);
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }

  const baseUrl = resolveBaseUrl(request, env, url);
  const cookies = parseCookies(request.headers.get('cookie'));
  const local = isLocalRequest(request, url);
  const isSecure = !local && (
    url.protocol === 'https:'
    || request.headers.get('x-forwarded-proto')?.split(',')[0].trim() === 'https'
  );
  const user = cookies.cm_session ? await verifyJwt(cookies.cm_session, sessionSecret) : null;

  if (isOAuthRoute) {
    const oauthResponse = await handleOAuthRequest(request, {
      store,
      env,
      url,
      baseUrl,
      sessionSecret,
      user,
      cookies,
      isSecure,
      serializeCookie
    });
    if (oauthResponse) return oauthResponse;
    return Response.json({ error: 'OAuth route not found.' }, { status: 404 });
  }

  if (isMcpRoute) {
    if (method === 'OPTIONS') return new Response(null, { status: 204, headers: MCP_CORS_HEADERS });

    const mcpToken = env.MCP_API_TOKEN || '';
    const mcpOwner = env.MCP_OWNER_ID || 'mcp-workspace';
    const bearer = request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];

    const oauthPayload = bearer ? await verifyMcpOAuthToken(bearer, sessionSecret, baseUrl) : null;
    const personalOwner = !oauthPayload && bearer ? await store.mcpTokenOwner(await sha256Hex(bearer)) : null;
    const isGlobalToken = Boolean(mcpToken && bearer === mcpToken);
    const owner = oauthPayload?.sub || personalOwner || (isGlobalToken ? mcpOwner : null);

    if (!owner) {
      return Response.json(
        { error: 'OAuth or MCP Bearer token required.' },
        {
          status: 401,
          headers: {
            ...MCP_CORS_HEADERS,
            'WWW-Authenticate': mcpWwwAuthenticate(baseUrl, bearer ? 'invalid_token' : '')
          }
        }
      );
    }

    if (method === 'GET') {
      return new Response(null, { status: 405, headers: { ...MCP_CORS_HEADERS, Allow: 'POST, OPTIONS' } });
    }
    if (method !== 'POST') {
      return new Response(null, { status: 405, headers: { ...MCP_CORS_HEADERS, Allow: 'POST, OPTIONS' } });
    }

    let body;
    try {
      body = await readJsonBody(request);
    } catch (error) {
      return Response.json({ jsonrpc: '2.0', error: { code: -32700, message: error.message }, id: null }, { status: error.status || 400, headers: MCP_CORS_HEADERS });
    }
    const protocol = request.headers.get('MCP-Protocol-Version') || (Array.isArray(body) ? undefined : body?.params?.protocolVersion);
    const messages = Array.isArray(body) ? body : [body];
    if (!messages.length) {
      return Response.json({ jsonrpc: '2.0', error: { code: -32600, message: 'A JSON-RPC batch must contain at least one message.' }, id: null }, { status: 400, headers: MCP_CORS_HEADERS });
    }
    const headers = new Headers(MCP_CORS_HEADERS);
    const replies = [];
    for (const message of messages) {
      const reply = await dispatchMcpMessage(store, message, owner, protocol, baseUrl);
      if (reply) {
        if (reply.protocol) headers.set('MCP-Protocol-Version', reply.protocol);
        delete reply.protocol;
        replies.push(reply);
      }
    }
    if (!replies.length) return new Response(null, { status: 202, headers });
    headers.set('content-type', 'application/json; charset=utf-8');
    return new Response(JSON.stringify(Array.isArray(body) ? replies : replies[0]), { status: 200, headers });
  }

  const pendingCookies = [];
  if (!cookies.cm_guest) {
    cookies.cm_guest = crypto.randomUUID();
    pendingCookies.push(serializeCookie('cm_guest', cookies.cm_guest, { httpOnly: true, sameSite: 'Lax', secure: isSecure, maxAge: 365 * 24 * 60 * 60 }));
  }

  const finalize = (response) => {
    if (!pendingCookies.length) return response;
    const headers = new Headers(response.headers);
    for (const cookie of pendingCookies) headers.append('Set-Cookie', cookie);
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  };
  const json = (data, status = 200) => finalize(Response.json(data, { status }));
  const redirect = (location) => finalize(new Response(null, { status: 302, headers: { Location: location } }));

  if (pathname === '/api/auth/me' && method === 'GET') {
    return json({ user: user ? { id: user.sub, name: user.name, email: user.email, picture: user.picture } : null });
  }

  if (pathname === '/api/auth/google' && method === 'GET') {
    const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } = env;
    if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) {
      return finalize(new Response('Google sign in is not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.', { status: 503 }));
    }
    const redirectUri = `${baseUrl}/api/auth/google/callback`;
    const state = randomHex(24);
    pendingCookies.push(serializeCookie('cm_oauth_state', state, { httpOnly: true, sameSite: 'Lax', secure: isSecure, maxAge: 10 * 60 }));
    pendingCookies.push(serializeCookie('cm_oauth_return', safeReturnPath(url.searchParams.get('next')), { httpOnly: true, sameSite: 'Lax', secure: isSecure, maxAge: 10 * 60 }));
    const params = new URLSearchParams({
      client_id: GOOGLE_CLIENT_ID,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      access_type: 'online'
    });
    return redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`);
  }

  if (pathname === '/api/auth/google/callback' && method === 'GET') {
    const errorParam = url.searchParams.get('error');
    const code = url.searchParams.get('code');
    const state = url.searchParams.get('state');
    if (errorParam || !code || state !== cookies.cm_oauth_state) {
      pendingCookies.push(serializeCookie('cm_oauth_return', '', { httpOnly: true, sameSite: 'Lax', secure: isSecure, maxAge: 0 }));
      return redirect('/?auth=cancelled');
    }
    const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } = env;
    if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) {
      return finalize(new Response('Google sign in is not configured.', { status: 503 }));
    }
    const redirectUri = `${baseUrl}/api/auth/google/callback`;
    try {
      const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: GOOGLE_CLIENT_ID,
          client_secret: GOOGLE_CLIENT_SECRET,
          redirect_uri: redirectUri,
          grant_type: 'authorization_code'
        })
      });
      const tokens = await tokenResponse.json();
      if (!tokenResponse.ok || !tokens.id_token) throw new Error('Google did not return an identity token.');
      const response = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(tokens.id_token)}`);
      const identity = await response.json();
      if (!response.ok || identity.aud !== GOOGLE_CLIENT_ID || !identity.sub || Number(identity.exp) * 1000 <= Date.now()) {
        throw new Error('Google identity token could not be verified.');
      }
      if (cookies.cm_guest) await store.moveGuestProjects(`google:${identity.sub}`, `guest:${cookies.cm_guest}`);
      const session = await signJwt(
        { sub: identity.sub, name: identity.name || identity.email, email: identity.email, picture: identity.picture },
        sessionSecret
      );
      const returnTo = safeReturnPath(cookies.cm_oauth_return);
      pendingCookies.push(serializeCookie('cm_oauth_state', '', { httpOnly: true, sameSite: 'Lax', secure: isSecure, maxAge: 0 }));
      pendingCookies.push(serializeCookie('cm_oauth_return', '', { httpOnly: true, sameSite: 'Lax', secure: isSecure, maxAge: 0 }));
      pendingCookies.push(serializeCookie('cm_session', session, { httpOnly: true, sameSite: 'Lax', secure: isSecure, maxAge: 7 * 24 * 60 * 60 }));
      return redirect(returnTo);
    } catch (error) {
      console.error('Google OAuth callback:', error.message);
      return redirect('/?auth=failed');
    }
  }

  if (pathname === '/api/auth/logout' && method === 'POST') {
    pendingCookies.push(serializeCookie('cm_session', '', { httpOnly: true, sameSite: 'Lax', secure: isSecure, maxAge: 0 }));
    return json({ ok: true });
  }

  if (pathname === '/api/auth/mcp-token' && method === 'POST') {
    if (!user?.sub) return json({ error: 'Sign in with Google before creating a personal MCP token.' }, 401);
    const owner = `google:${user.sub}`;
    const token = randomHex(32);
    await store.deleteMcpTokens(owner);
    await store.insertMcpToken(await sha256Hex(token), owner, new Date().toISOString());
    return json({ token, endpoint: '/mcp' });
  }

  if (pathname === '/api/mcp/info' && method === 'GET') {
    const owner = user?.sub ? `google:${user.sub}` : null;
    const hasPersonal = owner ? await store.hasMcpToken(owner) : false;
    return json({ enabled: Boolean(env.MCP_API_TOKEN) || hasPersonal, canGenerate: Boolean(owner), oauthEnabled: true, endpoint: '/mcp' });
  }

  if (pathname === '/api/simulate' && method === 'POST') {
    try {
      const body = await readJsonBody(request);
      return json(simulateCircuit(body?.circuit, body?.options));
    } catch (error) {
      return json({ error: error.message || 'Simulation failed.' }, error.status || 422);
    }
  }

  const sharedMatch = pathname.match(/^\/api\/shared\/([^/]+)$/);
  if (sharedMatch && method === 'GET') {
    const project = await store.sharedProjectById(decodeURIComponent(sharedMatch[1]));
    if (!project) return json({ error: 'Shared circuit not found.' }, 404);
    return json({ project: { ...project, circuit: JSON.parse(project.circuitJson) }, readOnly: true });
  }

  if (pathname === '/api/projects') {
    if (!user?.sub) return json({ error: `Sign in with Google ${method === 'POST' ? 'before saving a circuit' : 'to access your saved circuits'}.` }, 401);
    if (method === 'GET') return json({ projects: await store.projectList(`google:${user.sub}`) });
    if (method === 'POST') {
      let body;
      try { body = await readJsonBody(request); }
      catch (error) { return json({ error: error.message }, error.status || 400); }
      const name = String(body?.name || 'Untitled circuit').trim().slice(0, 80) || 'Untitled circuit';
      const circuit = body?.circuit;
      if (!circuit || !Array.isArray(circuit.components) || !Array.isArray(circuit.wires)) {
        return json({ error: 'Circuit must include components and wires arrays.' }, 400);
      }
      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      await store.insertProject(id, `google:${user.sub}`, name, JSON.stringify(circuit), now, now);
      return json({ project: { id, name, createdAt: now, updatedAt: now } }, 201);
    }
  }

  const projectMatch = pathname.match(/^\/api\/projects\/([^/]+)$/);
  if (projectMatch) {
    const id = decodeURIComponent(projectMatch[1]);
    if (!user?.sub) {
      const action = method === 'GET' ? 'to access your saved circuits'
        : method === 'PUT' ? 'before saving a circuit'
          : method === 'PATCH' ? 'before renaming a saved circuit'
            : 'before deleting a saved circuit';
      return json({ error: `Sign in with Google ${action}.` }, 401);
    }
    const owner = `google:${user.sub}`;
    if (method === 'GET') {
      const project = await store.projectById(id, owner);
      if (!project) return json({ error: 'Project not found.' }, 404);
      return json({ project: { ...project, circuit: JSON.parse(project.circuitJson) } });
    }
    if (method === 'PUT') {
      let body;
      try { body = await readJsonBody(request); }
      catch (error) { return json({ error: error.message }, error.status || 400); }
      const name = String(body?.name || 'Untitled circuit').trim().slice(0, 80) || 'Untitled circuit';
      const circuit = body?.circuit;
      if (!circuit || !Array.isArray(circuit.components) || !Array.isArray(circuit.wires)) {
        return json({ error: 'Circuit must include components and wires arrays.' }, 400);
      }
      const now = new Date().toISOString();
      const result = await store.updateProject(name, JSON.stringify(circuit), now, id, owner);
      if (!result.changes) return json({ error: 'Project not found.' }, 404);
      return json({ project: { id, name, updatedAt: now } });
    }
    if (method === 'PATCH') {
      let body;
      try { body = await readJsonBody(request); }
      catch (error) { return json({ error: error.message }, error.status || 400); }
      const name = String(body?.name || '').trim().slice(0, 80);
      if (!name) return json({ error: 'Circuit name cannot be empty.' }, 400);
      const now = new Date().toISOString();
      const result = await store.renameProject(name, now, id, owner);
      if (!result.changes) return json({ error: 'Project not found.' }, 404);
      return json({ project: { id, name, updatedAt: now } });
    }
    if (method === 'DELETE') {
      const result = await store.deleteProject(id, owner);
      if (!result.changes) return json({ error: 'Project not found.' }, 404);
      return json({ ok: true });
    }
  }

  return json({ error: 'API route not found.' }, 404);
}
