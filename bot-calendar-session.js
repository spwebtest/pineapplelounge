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
    if (response.status === 400) throw new Error('invalid');
    if (endpoint === calendarEndpoint && response.status === 422) throw new Error('empty');
    if (endpoint === calendarEndpoint && response.status === 409) {
      const error = await response.json().catch(() => null);
      if (error?.reason === 'duplicate') throw new Error('duplicate');
    }
    if (response.status === 409) throw conflict;
    if (!response.ok) throw new Error();
    const result = await response.json();
    requireCurrent(rotated);
    return result;
  } catch (error) {
    if (['invalid','empty','duplicate'].includes(error?.message)) throw error;
    throw new Error(error === signin ? 'signin' : error === denied ? 'denied' : error === conflict ? 'conflict' : 'unavailable');
  }
}

// Read only the routing flags and default posting time. Group and topic IDs
// stay in the owner setup page. An unavailable read must never imply "Off".
export async function readThemeSettings(headers) {
  if (!allowedOrigins.has(location.origin) || !headers?.Authorization) return null;
  try {
    const path='/rest/v1/daily_theme_post_settings?id=eq.true&select=destination,main_enabled,enabled,posting_time,timezone';
    const r=await fetch(new URL(authEndpoint).origin+path,{
      headers:{Authorization:headers.Authorization,apikey:publishableKey},
      credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',
      signal:AbortSignal.timeout(4500)
    });
    if(!r.ok)return null;
    const rows=await r.json();
    return Array.isArray(rows)&&rows.length===1?rows[0]:null;
  }catch{return null;}
}

// Use the same owner sign-in and rotation lock for both clocks.
export async function hubRequest(target, payload, {includeThemeSettings=false}={}) {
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
    if(!games && includeThemeSettings){
      requireCurrent(rotated);
      result.themeSettings=await readThemeSettings(headers);
    }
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

// Reuse the Admin Hub sign-in. Keep parallel media previews from rotating
// the session during a settings write or an upload.
let welcomeQueue=Promise.resolve();
function welcomeCall(task){
  const request=welcomeQueue.then(async()=>{
    if(!allowedOrigins.has(location.origin))throw Error('denied');
    try{
      const {token,rotated}=await refresh(readRefresh());
      requireCurrent(rotated);
      const base=new URL(authEndpoint).origin;
      const result=await task(base,{Authorization:'Bearer '+token,apikey:publishableKey});
      requireCurrent(rotated);
      if(result.status===401)throw signin;
      if(result.status===403)throw denied;
      if(!result.ok)throw Error('unavailable');
      const body=await result.json();
      requireCurrent(rotated);
      return body;
    }catch(e){throw Error(e===signin?'signin':e===denied?'denied':'unavailable');}
  });
  welcomeQueue=request.catch(()=>{});
  return request;
}
export function welcomeRequest(payload){
  const test=payload.action==='test';
  const path=test?'/functions/v1/pineapple-welcome-test':'/rest/v1/rpc/pine_welcome_owner_v1';
  return welcomeCall((base,headers)=>fetch(base+path,{method:'POST',
    headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(payload),
    credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',
    signal:AbortSignal.timeout(test?115000:20000)}));
}
export async function welcomeUpload(file,slot){
  const video=/\.mp4$/i.test(file.name);
  if(!['intro','song'].includes(slot)||!file.size||file.size>20000000||(!video&&(slot!=='song'||!/\.mp3$/i.test(file.name))))throw Error();
  const path=slot+'/'+crypto.randomUUID()+(video?'.mp4':'.mp3');
  const bytes=new Uint8Array(await file.slice(0,12).arrayBuffer());
  const type=video?'video/mp4':'audio/mpeg';
  if(video?String.fromCharCode(...bytes.slice(4,8))!=='ftyp':
    !(String.fromCharCode(...bytes.slice(0,3))==='ID3'||(bytes[0]===255&&(bytes[1]&224)===224)))throw Error('format');
  await welcomeCall((base,headers)=>fetch(base+'/storage/v1/object/welcome-media-test/'+path,
    {method:'POST',headers:{...headers,'Content-Type':type,'x-upsert':'false'},body:file,credentials:'omit',
      redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(120000)}));
  return path;
}
export async function welcomeMedia(path){
  if(!/^(?:intro\/[a-f0-9-]{36}\.mp4|song\/[a-f0-9-]{36}\.(?:mp3|mp4))$/.test(path))throw Error();
  const r=await welcomeCall((base,headers)=>post(base+'/storage/v1/object/sign/welcome-media-test/'+path,
    JSON.stringify({expiresIn:900}),headers));
  if(!r.signedURL?.startsWith('/object/sign/welcome-media-test/'+path+'?'))throw Error();
  return new URL(authEndpoint).origin+'/storage/v1'+r.signedURL;
}

// The lobby uses the same owner session as the rest of the Hub.
// Only a deliberate publish request reaches the Telegram delivery function.
export async function lobbyRequest(payload){
  if(!allowedOrigins.has(location.origin))throw Error('denied');
  try{
    const {token,rotated}=await refresh(readRefresh());
    requireCurrent(rotated);
    const send=payload.action==='publish';
    const path=send?'/functions/v1/pineapple-lobby-test':'/rest/v1/rpc/pine_lobby_owner_v1';
    const r=await post(new URL(authEndpoint).origin+path,JSON.stringify(send?payload:{p:payload}),
      {Authorization:'Bearer '+token,apikey:publishableKey});
    requireCurrent(rotated);
    if(r.status===401)throw signin;
    if(r.status===403)throw denied;
    if(r.status===409)throw conflict;
    if(!r.ok)throw Error();
    const result=await r.json();
    requireCurrent(rotated);
    if(result?.conflict)throw conflict;
    if(!result||!Object.hasOwn(result,'lobby'))throw Error();
    return result;
  }catch(e){
    throw Error(e===signin?'signin':e===denied?'denied':e===conflict?'conflict':'unavailable');
  }
}

// Fixed read-only operations. No caller-supplied endpoint, delivery action or date.
export async function themeWeekRequest(signal){
  if(!allowedOrigins.has(location.origin))throw Error('denied');
  const {checkTestWeek,weekAt}=await import('./bot-theme-week.mjs?v=2');
  const {token,rotated}=await refresh(readRefresh());
  const base=new URL(authEndpoint).origin;
  const now=Date.now();
  const request=async(path,payload)=>{
    requireCurrent(rotated);
    const headers={Authorization:'Bearer '+token,apikey:publishableKey};
    const opts={headers,credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal};
    if(payload){
      headers['Content-Type']='application/json';
      opts.method='POST';opts.body=JSON.stringify(payload);
    }
    const response=await fetch(base+path,opts);
    requireCurrent(rotated);
    if(response.status===401||response.status===403)throw Error('signin');
    if(!response.ok)throw Error('unavailable');
    return response.json();
  };
  const report=await checkTestWeek(request,now);
  requireCurrent(rotated);
  if(report.rows[0].date!==weekAt(Date.now()).dates[0])throw Error('new-day');
  return report;
}

// Read only after the owner calendars have loaded. Reuse that session, never
// block the calendar on this optional read, and do not expose batch IDs.
async function attendanceForWeek(token,rotated,week){
  requireCurrent(rotated);
  const response=await post(new URL(authEndpoint).origin+'/functions/v1/pineapple-attendance-test',
    JSON.stringify({action:'list_attendance',environment:'test'}),
    {Authorization:'Bearer '+token,apikey:publishableKey});
  if(!response.ok)return null;
  const data=await response.json();
  requireCurrent(rotated);
  if(data?.status!=='ok'||typeof data.clock_active!=='boolean'||!Array.isArray(data.batches))return null;
  const batches=[];
  const states=['queued','sending','sent','uncertain','failed','held','cancelled'];
  for(const batch of data.batches){
    if(typeof batch?.week!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(batch.week))return null;
    const monday=new Date(batch.week+'T12:00Z');
    if(monday.getUTCDay()!==1||monday.toISOString().slice(0,10)!==batch.week)return null;
    if(batch.week!==week)continue;
    const {counts,scheduled_at}=batch;
    const due=Date.parse(scheduled_at);
    if(typeof scheduled_at!=='string'||!Number.isFinite(due)||!/(?:Z|[+-]\d\d:\d\d)$/.test(scheduled_at)||
       !counts||typeof counts!=='object'||Array.isArray(counts)||
       Object.keys(counts).some(k=>!states.includes(k)||!Number.isSafeInteger(counts[k])||counts[k]<0))return null;
    const size=Object.values(counts).reduce((n,v)=>n+v,0);
    if(size<1||size>16)return null;
    batches.push({counts,due});
  }
  return {active:data.clock_active,batches,limited:data.batches.length>=100};
}

// One owner sign-in, two existing test calendars. Validate a combined approval
// against both current weeks before writing. Never retry an uncertain write.
export async function sundayRequest(request,{includeAttendance=false}={}) {
  if (!allowedOrigins.has(location.origin)) throw Error('denied');
  let wrote=false;
  try {
    const {token,rotated}=await refresh(readRefresh());
    const week=request.week;
    const read={op:'view',week};
    const send=async(project,payload)=>{
      requireCurrent(rotated);
      const site=project==='site';
      const headers={Authorization:'Bearer '+token};
      if(site)headers.apikey=publishableKey;
      const url=site?new URL(authEndpoint).origin+'/rest/v1/rpc/pine_sunday_owner_v1':calendarEndpoint;
      const data=site?{p:payload}:{op:'sunday',request:payload};
      const r=await post(url,JSON.stringify(data),headers);
      requireCurrent(rotated);
      if(r.status===401)throw signin;
      if(r.status===403)throw denied;
      if(r.status===409)throw conflict;
      if(!r.ok)throw Error('unavailable');
      const result=await r.json();
      requireCurrent(rotated);
      if(result?.error)throw Error(result.error);
      if(result?.ok!==true||result.week!==week||!result.modes||!Array.isArray(result.items))throw Error('unavailable');
      if(payload.op!=='view')wrote=true;
      return result;
    };
    const combine=([site,games])=>({ok:true,week,gameTime:games.gameTime,
      modes:{...site.modes,...games.modes},items:[...site.items,...games.items]});
    function result(calendars){
      const plan=combine(calendars);
      if(includeAttendance)plan.attendance=attendanceForWeek(token,rotated,week).catch(()=>null);
      return plan;
    }
    const projects=['site','games'];
    const route=area=>area==='themes'?'site':'games';
    const pull=()=>Promise.all(projects.map(db=>send(db,read)));
    if(request.op==='view')return result(await pull());
    if(request.op==='approve'){
      const before=await pull(),current=combine(before);
      const keys=new Set();
      if(!Array.isArray(request.selected)||!request.selected.length)throw Error('invalid');
      for(const row of request.selected){
        const key=row.area+row.date;
        if(keys.has(key)||!current.items.some(x=>x.area===row.area&&x.date===row.date&&x.status==='draft'&&x.revision===row.revision))throw conflict;
        keys.add(key);
      }
      // Games and teasers share one atomic transaction.
      for(const index of [1,0]){
        const db=projects[index], selected=request.selected.filter(x=>route(x.area)===db);
        if(selected.length)before[index]=await send(db,{op:'approve',week,selected});
      }
      return result(before);
    }
    const db=route(request.area);
    const changed=await send(db,request);
    const other=await send(db==='site'?'games':'site',read);
    return result(db==='site'?[changed,other]:[other,changed]);
  } catch(e) {
    if(e===signin||e===denied)throw Error(e===signin?'signin':'denied');
    if(wrote)throw Error('partial');
    throw Error(e===conflict?'conflict':['empty','invalid','conflict'].includes(e?.message)?e.message:'unavailable');
  }
}

// Explicit owner-confirmed plain-text samples only. Never retry an uncertain send.
export function messageTest({area,text}){
  return welcomeCall((base,headers)=>post(base+'/functions/v1/pineapple-message-preview-test',
    JSON.stringify({area,text}),headers));
}

// Fixed owner endpoint for the shared conversation library. Never sends or schedules.
export function personalityRequest(p){
  return welcomeCall((base,headers)=>post(base+'/rest/v1/rpc/pine_reply_library_v1',
    JSON.stringify({p}),headers));
}

// Keep the session queue above shared with other owner requests on this page.
export function commandRequest(p){
  return welcomeCall((base,headers)=>post(base+'/rest/v1/rpc/pine_commands_owner_v1',
    JSON.stringify({p}),headers));
}
export async function commandUpload(file){
  const {identifyCommandFile,mediaTypes}=await import('./bot-command-kit.mjs');
  const type=identifyCommandFile(new Uint8Array(await file.slice(0,12).arrayBuffer()));
  if(!type||!file.size||file.size>(type==='mp4'?20000000:9000000)||
    (file.type&&file.type!==mediaTypes[type]))throw Error('format');
  const path=crypto.randomUUID()+'.'+type;
  await welcomeCall((base,headers)=>fetch(base+'/storage/v1/object/command-media/'+path,
    {method:'POST',headers:{...headers,'Content-Type':mediaTypes[type],'x-upsert':'false'},body:file,
      credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(120000)}));
  return path;
}
export async function commandMedia(path){
  const {commandMediaPattern}=await import('./bot-command-kit.mjs');
  if(!commandMediaPattern.test(path))throw Error('format');
  const r=await welcomeCall((base,headers)=>post(base+'/storage/v1/object/sign/command-media/'+path,
    JSON.stringify({expiresIn:900}),headers));
  if(!r.signedURL?.startsWith('/object/sign/command-media/'+path+'?'))throw Error('unavailable');
  return new URL(authEndpoint).origin+'/storage/v1'+r.signedURL;
}

// The Release Centre shares one session queue across all three panels, even
// when a health refresh and a backup operation start in the same tab.
export function releaseHubRequest(...args){
  const run=welcomeQueue.then(()=>hubRequest(...args));
  welcomeQueue=run.catch(()=>{});
  return run;
}
export function releaseRequest(p){
  return welcomeCall((base,headers)=>post(base+'/rest/v1/rpc/pine_release_owner_v1',
    JSON.stringify({p}),headers));
}
export function backupRequest(p){
  return welcomeCall((base,headers)=>post(base+'/rest/v1/rpc/pine_backups_owner_v1',
    JSON.stringify({p}),headers));
}
export function healthRequest(){
  return welcomeCall((base,headers)=>post(base+'/functions/v1/pineapple-health-check','{}',headers));
}

// Serialise both owner transports with the same refresh-token queue. The
// caller only chooses a bank. It cannot supply an endpoint or request a send.
export function questionRequest(bank,p) {
  if(bank==='teaser'){
    const work=welcomeQueue.then(()=>calendarRequest({op:'questions',request:p}));
    welcomeQueue=work.catch(()=>{});
    return work;
  }
  if(bank!=='quickie'&&bank!=='content')return Promise.reject(Error('invalid'));
  const rpc=bank==='quickie'?'pine_question_bank_v1':'pine_question_content_v1';
  return welcomeCall((base,headers)=>post(base+'/rest/v1/rpc/'+rpc,JSON.stringify({p}),headers));
}

// Owner-only game saves and Test controls use the same refresh queue as the library.
// A save, restore, template or assignment can never submit a launch request.
export function mixedLibrary(p){
  return welcomeCall((base,headers)=>post(base+'/rest/v1/rpc/pine_mixed_library_v1',JSON.stringify({p}),headers));
}
export function mixedRunner(p){
  if(!['status','start','stop'].includes(p?.action))return Promise.reject(Error('invalid'));
  return welcomeCall((base,headers)=>post(base+'/rest/v1/rpc/pine_mixed_game_v1',JSON.stringify({p}),headers));
}
