// Test project only. Deployment injects one explicitly verified Pineapple owner
// UUID and the site's publishable Auth key. No account matching by email or metadata.
import {createCalendarOwnerAPI} from './calendar-owner-api.mjs';
import {connectCalendarDrafts} from './staging-calendar-drafts.mjs';
const ref='iiykbpyfgqnzuhapvubp',host='db.'+ref+'.supabase.co';
export async function openDraftConnection({getEnv,postgresFactory}){
 if(getEnv('SUPABASE_URL')!=='https://'+ref+'.supabase.co')throw Error('Wrong environment');
 const ca=getEnv('PINE_TEASER_STAGE_DB_CA');
 if(!ca?.startsWith('-----BEGIN CERTIFICATE-----')||ca.length>20000)throw Error('Missing CA');
 let password=getEnv('PINE_CALENDAR_DRAFT_PASSWORD');
 if(!password){
  // Fixed read from the isolated project's Vault. No user data, SQL parameters
  // or calendar operations ever use this bootstrap connection.
  const url=new URL(getEnv('SUPABASE_DB_URL'));
  if(!['postgres:','postgresql:'].includes(url.protocol)||!url.password||
    !['postgres','postgres.'+ref].includes(decodeURIComponent(url.username)))throw Error('Wrong project credentials');
  const vault=postgresFactory({host,username:'postgres',password:decodeURIComponent(url.password),
   database:'postgres',port:5432,ssl:{ca,rejectUnauthorized:true},prepare:false,max:1,connect_timeout:5,
   connection:{statement_timeout:3000,application_name:'pine-test-draft-bootstrap'}});
  try{
   const secrets=await vault.unsafe("select decrypted_secret as credential from vault.decrypted_secrets where name='pine_private_calendar_writer_v1'");
   if(secrets.length!==1)throw Error('Draft unavailable');
   password=secrets[0].credential;
  }finally{await vault.end({timeout:2});}
 }
 return connectCalendarDrafts({projectRef:ref,password,ca,postgresFactory});
}
export function createCalendarOwnerEdge({ownerId,publishableKey,getEnv,postgresFactory}){
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(ownerId)||
  !publishableKey?.startsWith('sb_publishable_')||getEnv('SUPABASE_URL')!=='https://'+ref+'.supabase.co')throw Error('Owner configuration required');
 return createCalendarOwnerAPI({publishableKey,
  lookupGrant:async id=>id===ownerId?{role:'owner',enabled:true}:null,
  connect:()=>openDraftConnection({getEnv,postgresFactory})});
}
