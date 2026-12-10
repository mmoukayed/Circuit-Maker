/**
 * Firebase Analytics + Performance Monitoring integration.
 * The web config comes from /api/firebase-config (set FIREBASE_* env vars on the server),
 * so no keys live in the client bundle. When Firebase is not configured, or the user
 * has opted out, every call below is a safe no-op.
 */

let analytics = null;
let performance = null;
let status = 'unknown'; // 'unknown' | 'disabled' | 'opted-out' | 'active' | 'error'

export function analyticsOptedIn() {
  try { return JSON.parse(localStorage.getItem('cm-analytics') ?? 'true') !== false; }
  catch { return true; }
}

export function setAnalyticsOptIn(enabled) {
  localStorage.setItem('cm-analytics', JSON.stringify(Boolean(enabled)));
  if (analytics) {
    import('firebase/analytics').then(({ setConsent }) => {
      setConsent(analytics, { analytics_storage: enabled ? 'granted' : 'denied', ad_storage: 'denied' });
    }).catch(() => {});
  }
}

export function firebaseStatus() {
  return status;
}

export async function initFirebase() {
  if (status === 'active' || status === 'disabled' || status === 'opted-out') return status;
  if (!analyticsOptedIn()) {
    status = 'opted-out';
    return status;
  }
  let payload;
  try {
    const response = await fetch('/api/firebase-config');
    payload = await response.json();
  } catch {
    status = 'error';
    return status;
  }
  if (!payload?.enabled) {
    status = 'disabled';
    return status;
  }
  try {
    const { initializeApp, getApps } = await import('firebase/app');
    const app = getApps().length ? getApps()[0] : initializeApp(payload.config);
    const { getAnalytics, setConsent, isSupported } = await import('firebase/analytics');
    if (await isSupported()) {
      analytics = getAnalytics(app);
      setConsent(analytics, { analytics_storage: 'granted', ad_storage: 'denied' });
    }
    const { getPerformance } = await import('firebase/performance');
    performance = getPerformance(app);
    status = 'active';
  } catch (error) {
    console.warn('Firebase initialization failed:', error?.message);
    status = 'error';
  }
  return status;
}

/** Fire-and-forget analytics event. Never throws. */
export function logCmEvent(name, params = {}) {
  if (!analytics || !analyticsOptedIn()) return;
  import('firebase/analytics')
    .then(({ logEvent }) => logEvent(analytics, name, params))
    .catch(() => {});
}
