// This page shares the Admin Hub refresh session. Only the site's own Auth
// endpoint receives refresh tokens. The test API verifies the access token.
const sessionKey = 'pineapple.community.auth.v1';
const authEndpoint = 'https://gbmsovbnvokdqxvihyek.supabase.co/auth/v1/token?grant_type=refresh_token';
const publishableKey = 'sb_publishable_atO5ihbyjaeLXHfHbAIY0w_a3RNnMsl';
const calendarEndpoint = 'https://iiykbpyfgqnzuhapvubp.supabase.co/functions/v1/pineapple-calendar-owner';
const allowedOrigins = new Set(['https://thepineapplelounge.co.uk', 'https://www.thepineapplelounge.co.uk']);
const signin = Symbol('signin');
const denied = Symbol('denied');
const conflict = Symbol('conflict');

function readRefresh() {
  let token;
  try {
    token = JSON.parse(localStorage.getItem(sessionKey))?.refreshToken;
  } catch {
    throw signin;
  }
  if (typeof token !== 'string' || !token.trim()) throw signin;
  return token;
}

function requireCurrent(expected) {
  if (readRefresh() !== expected) throw signin;
}

function post(url, body, headers) {
  return fetch(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body,
    credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(20000)
  });
}

async function rotate(expected) {
  requireCurrent(expected);
  const res = await post(authEndpoint, JSON.stringify({ refresh_token: expected }), { apikey: publishableKey });
  if (res.status === 400 || res.status === 401) throw signin;
  if (res.status === 403) throw denied;
  if (!res.ok) throw new Error();
  const session = await res.json();
  const token = session?.access_token;
  const rotated = session?.refresh_token;
  if (typeof token !== 'string' || !/^[A-Za-z0-9._~-]+$/.test(token) ||
      typeof rotated !== 'string' || !rotated.trim() ||
      (session.expires_at != null && (!Number.isFinite(session.expires_at) || session.expires_at <= Date.now() / 1000))) {
    throw signin;
  }
  // Logout or a different account may have replaced the session during fetch.
  requireCurrent(expected);
  localStorage.setItem(sessionKey, JSON.stringify({ refreshToken: rotated }));
  return { token, rotated };
}

// Share one in-flight refresh in this tab even without Web Locks. Never retain
// an access token in persistent storage, or retry an ambiguous calendar write.
let pending;
async function refresh(expected) {
  if (pending?.expected === expected) return pending.result;
  const locks = globalThis.navigator?.locks;
  const request = {
    expected,
    result: locks?.request ? locks.request(sessionKey, () => rotate(expected)) : rotate(expected)
  };
  pending = request;
  try {
    return await request.result;
  } finally {
    if (pending === request) pending = undefined;
  }
}

const lockEndpoint = 'https://iiykbpyfgqnzuhapvubp.supabase.co/functions/v1/pineapple-lock-in-owner';
export function calendarRequest(payload) { return ownerRequest(payload,calendarEndpoint); }
export function lockRequest(payload) { return ownerRequest(payload,lockEndpoint); }
async function ownerRequest(payload, endpoint) {
  try {
    if (!allowedOrigins.has(globalThis.location?.origin)) throw denied;
    const body = JSON.stringify(payload);
    const { token, rotated } = await refresh(readRefresh());
    requireCurrent(rotated);
    const response = await post(endpoint, body, { Authorization: 'Bearer ' + token });
    requireCurrent(rotated);
    if (response.status === 401) throw signin;
    if (response.status === 403) throw denied;
    if (endpoint === lockEndpoint && response.status === 400) throw new Error('invalid');
    if (response.status === 409) throw conflict;
    if (!response.ok) throw new Error();
    const result = await response.json();
    requireCurrent(rotated);
    return result;
  } catch (error) {
    if (endpoint === lockEndpoint && error?.message === 'invalid') throw error;
    throw new Error(error === signin ? 'signin' : error === denied ? 'denied' : error === conflict ? 'conflict' : 'unavailable');
  }
}

// Use the same owner sign-in and rotation lock for both test clocks.
export async function hubRequest(target, payload) {
  if (!allowedOrigins.has(location.origin)) throw Error('denied');
  const {token,rotated} = await refresh(readRefresh());
  requireCurrent(rotated);
  const base = new URL(authEndpoint).origin;
  const headers = {Authorization:'Bearer '+token};
  const controller = async games => {
    const endpoint = games ? new URL('/functions/v1/pineapple-hub-clock-owner',lockEndpoint).href : base+'/rest/v1/rpc/pine_hub_v1';
    const r = await post(endpoint,JSON.stringify(payload),games ? headers : {...headers,apikey:publishableKey});
    if(!r.ok) throw Error('unavailable');
    const result = await r.json();
    if(!result.jobs) throw Error('invalid');
    return result;
  };
  if (target==='art') {
    const paths = payload.paths;
    if(!Array.isArray(paths) || !paths.length || paths.length>12 ||
       paths.some(p=>p!=='bot-openers/scotts-quickie/original.webp'&&!/^artwork-inbox\/[^/]+\.(png|jpe?g|webp)$/i.test(p))) throw Error();
    const r = await post(base+'/storage/v1/object/sign/game-media',JSON.stringify({paths,expiresIn:600}),{...headers,apikey:publishableKey});
    if(!r.ok)throw Error();
    const urls = (await r.json()).map(item=>{
      if (!item.signedURL?.startsWith('/object/sign/game-media/artwork-inbox/') &&
          item.signedURL?.split('?')[0]!=='/object/sign/game-media/bot-openers/scotts-quickie/original.webp') return null;
      return base+'/storage/v1'+item.signedURL;
    });
    requireCurrent(rotated);
    return urls;
  }
  const results = await Promise.allSettled([target==='games'?null:controller(false),target==='main'?null:controller(true)]);
  requireCurrent(rotated);
  return results.map(r=>r.status==='fulfilled'?r.value:null);
}
