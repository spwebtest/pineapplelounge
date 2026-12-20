import postgres from 'npm:postgres@3.4.8';
import {createLockInTestRelay} from './lock-in-test-relay.mjs';
const config={mode:'schedule',environment:'isolated-test',enabled:true,ingressDigest:'__INGRESS_DIGEST__',workerDigest:'__WORKER_DIGEST__'};
const db={projectRef:'iiykbpyfgqnzuhapvubp',password:Deno.env.get('PINE_TEASER_STAGE_DB_PASSWORD'),ca:Deno.env.get('PINE_TEASER_STAGE_DB_CA'),postgresFactory:postgres};
Deno.serve(createLockInTestRelay({config,db,projectUrl:Deno.env.get('SUPABASE_URL')}));
