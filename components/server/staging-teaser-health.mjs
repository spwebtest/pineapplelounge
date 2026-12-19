/** Stage-only, manually authorised health probe. No guesses, writes, timers or Telegram API.
 * Outer gateway requires JWT; independent health key or time-limited operator challenge.
 */
const stageUrl='https://iiykbpyfgqnzuhapvubp.supabase.co';
const response=(status,ok,diagnostic)=>new Response(JSON.stringify(diagnostic?{ok,diagnostic}:{ok}),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
const tokenShape=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{43,128}$/.test(s);
async function same(a,b,shape=tokenShape){
 if(!shape(a)||!shape(b))return false;
 const enc=new TextEncoder();
 const [x,y]=await Promise.all([a,b].map(v=>crypto.subtle.digest('SHA-256',enc.encode(v))));
 let diff=0;const xa=new Uint8Array(x),ya=new Uint8Array(y);
 for(let i=0;i<xa.length;i++)diff|=xa[i]^ya[i];
 return diff===0;
}
// Ephemeral operator challenge: only a digest and expiry are deployed, never its value.
 // The entrypoint normally supplies no challenge. This is solely for a bounded staging health check.
async function authorised(req,getEnv,challenge){
 if(await same(req.headers.get('x-pine-teaser-health-key'),getEnv('PINE_TEASER_HEALTH_KEY')))return true;
 const token=req.headers.get('x-pine-teaser-probe-token');
 const now=Date.now();
 if(!challenge||!tokenShape(token)||typeof challenge.digest!=='string'||!/^[a-f0-9]{64}$/.test(challenge.digest)||
    !Number.isSafeInteger(challenge.expiresAt)||challenge.expiresAt<=now||challenge.expiresAt>now+600000)return false;
 const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token)));
 let diff=0;for(let i=0;i<bytes.length;i++)diff|=bytes[i]^parseInt(challenge.digest.slice(i*2,i*2+2),16);
 return diff===0;
}
export function createStagingHealthHandler({getEnv,createConnection,operatorChallenge}={}){
 if(typeof getEnv!=='function'||typeof createConnection!=='function')throw Error('Trusted health dependencies required');
 let inFlight=false;
 return async req=>{
  try{
   if(req.method!=='POST'||getEnv('SUPABASE_URL')!==stageUrl||
      getEnv('PINE_TEASER_STAGE_HEALTH_ENABLED')!=='true'||
      !await authorised(req,getEnv,operatorChallenge))return response(404,false);
   if(inFlight)return response(503,false);
   inFlight=true;
   let connection,ok=false,diagnostic;
   const report=req.headers.has('x-pine-teaser-probe-token')&&operatorChallenge&&await authorised(req,()=>undefined,operatorChallenge);
   try{
    // The date is deliberately fixed and no client input is passed to the DB.
    connection=createConnection({environment:'isolated-test',projectRef:'iiykbpyfgqnzuhapvubp',
     host:'db.iiykbpyfgqnzuhapvubp.supabase.co',username:'pine_teaser_test_login',
     password:getEnv('PINE_TEASER_STAGE_DB_PASSWORD'),ca:getEnv('PINE_TEASER_STAGE_DB_CA'),verifyWorker:p=>p==='health',onDiagnostic:d=>{if(!diagnostic||diagnostic.phase!=='identity')diagnostic=d;}});
    ok=await connection.store.loadRuntime('health','2000-01-01')===null;
   }catch(error){ok=false;if(!diagnostic)diagnostic={phase:error?.message==='Explicit staging-only database configuration required'?'configuration':'connection',code:'unknown'};}
   finally{try{if(connection)await connection.close();}catch{ok=false;}inFlight=false;}
   return response(ok?200:503,ok,report&&!ok?diagnostic:undefined);
  }catch{return response(404,false);}
 };
}
