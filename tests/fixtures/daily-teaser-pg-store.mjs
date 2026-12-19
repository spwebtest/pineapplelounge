/** CI-only PostgreSQL adapter, no production client or secrets.
 * SQL inputs use fixed validation or hex-encoded JSON; fixtureSql has local DB guard. */
import {fixtureSql} from './quiz-db-store.mjs';
import {prepareTeaserRevision,bindTeaserDate} from '../../components/server/daily-teaser-library.mjs';
const dateSql=d=>{if(typeof d!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(d))throw Error('Invalid date');return "'"+d+"'::date";};
const quoted=(v,re)=>{if(typeof v!=='string'||!re.test(v))throw Error('Invalid fixture value');return "'"+v+"'";};
const hash=h=>quoted(h,/^[a-f0-9]{64}$/);
const uuid=u=>quoted(u,/^[a-f0-9-]{36}$/)+'::uuid';
const event=e=>quoted(e,/^telegram:[0-9]{1,16}$/);
const integer=n=>{if(!Number.isSafeInteger(n)||n<0)throw Error('Invalid number');return String(n);};
const json=v=>"convert_from(decode('"+Buffer.from(JSON.stringify(v)).toString('hex')+"','hex'),'UTF8')::jsonb";
const query=s=>fixtureSql('set role pine_teaser_fixture_worker; '+s);
const parsed=v=>v?JSON.parse(v):null;
export async function seedTeaserDate(date,value){
 const prepared=prepareTeaserRevision(value),{plan}=bindTeaserDate(prepared,date,{active:true});
 await fixtureSql('insert into pine_teaser_fixture.reservations(day,prepared,release_at,close_at,active) values('+dateSql(date)+','+json(prepared)+','+integer(plan.releaseAt)+','+integer(plan.closeAt)+',true);');
 return plan;
}
export const setFixtureTime=n=>fixtureSql('update pine_teaser_fixture.fixture_clock set now_ms='+integer(n)+' where singleton;');
export const cancelFixtureDate=d=>fixtureSql('update pine_teaser_fixture.reservations set active=false where day='+dateSql(d)+';');
export async function fixtureReplies(d){return parsed(await fixtureSql("select coalesce(jsonb_agg(jsonb_build_object('eventId',event_id,'recipient',recipient,'kind',kind,'state',state,'attempts',attempts) order by event_id),'[]') from pine_teaser_fixture.replies where day="+dateSql(d)+";"));}
export function createPgTeaserFixtureStore({environment,verifyHost}={}){
 if(environment!=='isolated-test'||typeof verifyHost!=='function')throw Error('Disposable PostgreSQL only');
 const host=p=>{if(verifyHost(p)!==true)throw Error('Host access denied');};
 return Object.freeze({
  async loadRuntime(p,d){host(p);return parsed(await query('select pine_teaser_fixture.load_runtime('+dateSql(d)+');'));},
  async commitRuntime(p,d,{revision,setupHash,checkpoint,canCommit}){host(p);if(canCommit()!==true)return false;
   const r=await query('select pine_teaser_fixture.commit_runtime('+dateSql(d)+','+integer(revision)+','+hash(setupHash)+','+json(checkpoint)+');');
   if(r==='ok')return true;if(r==='event-conflict')return r;if(r==='conflict')return false;throw Error('Unexpected fixture result');
  },
  async claimReply(p,d,_now,claim){host(p);return parsed(await query('select pine_teaser_fixture.claim_reply('+dateSql(d)+','+uuid(claim)+');'));},
  async readyReply(p,d,e,claim,_now){host(p);return (await query('select pine_teaser_fixture.ready_reply('+dateSql(d)+','+event(e)+','+uuid(claim)+');'))==='t';},
  async finishReply(p,d,e,claim,_now,outcome,delay=0){host(p);return query('select pine_teaser_fixture.finish_reply('+dateSql(d)+','+event(e)+','+uuid(claim)+','+quoted(outcome,/^(sent|retry|failed|uncertain)$/)+','+integer(delay)+');');}
 });
}
