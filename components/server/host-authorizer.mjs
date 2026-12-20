/** Server-only host access boundary. No project URLs, tokens or real account IDs.
 * Caller supplies trusted deployment configuration; never take it from a request.
 * Not wired to any production route. */
export function createHostAuthorizer({authOrigin,publishableKey,lookupGrant,fetchImpl=globalThis.fetch,timeoutMs=3000}){
 const url=new URL(authOrigin);
 if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/'||url.search||url.hash)throw Error('Invalid trusted auth origin');
 if(typeof publishableKey!=='string'||!publishableKey||typeof lookupGrant!=='function'||typeof fetchImpl!=='function'||!Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>10000)throw Error('Invalid host auth configuration');
 const endpoint=new URL('/auth/v1/user',url).href;
 const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
 const invalid=()=>Object.freeze({allowed:false});
 return async function authorize(authorization,capability,scope){
  // Exact capabilities. A restricted host is not a component administrator.
  if(!['manage-component-drafts','host-quiz','save-disabled-daily-calendar','enable-daily-calendar','schedule-lock-in-test'].includes(capability))return invalid();
  if((capability.endsWith('daily-calendar')||capability==='schedule-lock-in-test')&&scope!=='pineapple-games-test-806')return invalid();
  if(capability==='host-quiz'&&(typeof scope!=='string'||!/^[a-z0-9-]{1,80}$/.test(scope)))return invalid();
  if(typeof authorization!=='string'||authorization.length>8192||!/^Bearer [A-Za-z0-9._~-]+$/.test(authorization))return invalid();
  try{
   // Ask the trusted Auth provider for the verified user. Never decode an
   // unverified token, accept a client-supplied ID, or trust user metadata.
   const res=await fetchImpl(endpoint,{method:'GET',headers:{apikey:publishableKey,Authorization:authorization},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(timeoutMs)});
   if(!res.ok)return invalid();
   const user=await res.json();
   if(!user||typeof user.id!=='string'||!uuid.test(user.id)||user.is_anonymous===true)return invalid();
   const grant=await lookupGrant(user.id);
   if(!grant||grant.enabled!==true)return invalid();
   const allowed=grant.role==='owner'||
     (grant.role==='restricted-host'&&capability==='host-quiz'&&Array.isArray(grant.quizScopes)&&grant.quizScopes.includes(scope));
   return allowed?Object.freeze({allowed:true,owner:user.id}):invalid();
  }catch{return invalid();}
 };
}
