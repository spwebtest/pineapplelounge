/** Stage-only, manually authorised health probe. No guesses, writes, timers or Telegram API.
 * Outer gateway requires JWT; independent health key or exact existing staging admin JWT.
 */
const stageUrl='https://iiykbpyfgqnzuhapvubp.supabase.co';
const response=(status,ok)=>new Response(JSON.stringify({ok}),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
const tokenShape=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{43,128}$/.test(s);
async function same(a,b,shape=tokenShape){
 if(!shape(a)||!shape(b))return false;
 const enc=new TextEncoder();
 const [x,y]=await Promise.all([a,b].map(v=>crypto.subtle.digest('SHA-256',enc.encode(v))));
 let diff=0;const xa=new Uint8Array(x),ya=new Uint8Array(y);
 for(let i=0;i<xa.length;i++)diff|=xa[i]^ya[i];
 return diff===0;
}
// Dashboard may already send the staging project's existing legacy service-role JWT.
 // Compare the entire credential, never trust an unverified role claim or an anon JWT.
const jwtShape=s=>typeof s==='string'&&s.length>=80&&s.length<=4096&&/^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(s);
async function authorised(req,getEnv){
 if(await same(req.headers.get('x-pine-teaser-health-key'),getEnv('PINE_TEASER_HEALTH_KEY')))return true;
 const auth=req.headers.get('authorization');
 return typeof auth==='string'&&auth.startsWith('Bearer ')&&
  await same(auth.slice(7),getEnv('SUPABASE_SERVICE_ROLE_KEY'),jwtShape);
}
export function createStagingHealthHandler({getEnv,createConnection}={}){
 if(typeof getEnv!=='function'||typeof createConnection!=='function')throw Error('Trusted health dependencies required');
 let inFlight=false;
 return async req=>{
  try{
   if(req.method!=='POST'||getEnv('SUPABASE_URL')!==stageUrl||
      getEnv('PINE_TEASER_STAGE_HEALTH_ENABLED')!=='true'||
      !await authorised(req,getEnv))return response(404,false);
   if(inFlight)return response(503,false);
   inFlight=true;
   let connection,ok=false;
   try{
    // The date is deliberately fixed and no client input is passed to the DB.
    connection=createConnection({environment:'isolated-test',projectRef:'iiykbpyfgqnzuhapvubp',
     host:'db.iiykbpyfgqnzuhapvubp.supabase.co',username:'pine_teaser_test_login',
     password:getEnv('PINE_TEASER_STAGE_DB_PASSWORD'),ca:getEnv('PINE_TEASER_STAGE_DB_CA'),verifyWorker:p=>p==='health'});
    ok=await connection.store.loadRuntime('health','2000-01-01')===null;
   }catch{ok=false;}
   finally{try{if(connection)await connection.close();}catch{ok=false;}inFlight=false;}
   return response(ok?200:503,ok);
  }catch{return response(404,false);}
 };
}
