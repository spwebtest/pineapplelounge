import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHealthHandler} from '../supabase/functions/pineapple-health-check/health.mjs';

const origin='https://thepineapplelounge.co.uk';
const project='https://gbmsovbnvokdqxvihyek.supabase.co';
const endpoint=project+'/functions/v1/pineapple-health-check';
const stamp='2026-12-31T20:35:00Z', token='17:fake-value';
const environment={SUPABASE_URL:project,TELEGRAM_BOT_TOKEN:token};
const headers={origin,authorization:'Bearer local.session.test',apikey:'example'};
const db={ok:true,checkedAt:stamp,artwork:{ready:4,missing:0,total:8},clocks:{total:6,paused:0,missing:0},alerts:0};
const tg={getMe:{id:17,is_bot:true,username:'PineappleLoungeBot'},
 getWebhookInfo:{url:project+'/functions/v1/pineapple-telegram-bot',pending_update_count:0,
   allowed_updates:['message','callback_query','poll','poll_answer']}};

async function run({env={},request={},status=200,data=db,network=false,telegram=tg}={}){
 const calls=[];
 const handler=createHealthHandler(key=>({...environment,...env})[key],async(url,args)=>{
   calls.push({url,args});
   if(url.startsWith(project+'/rest/')){
     if(network==='db')throw Error('Unavailable');
     return Response.json(data,{status});
   }
   if(network==='tg')throw Error(token);
   const result=telegram[url.split('/').pop()];
   return result?Response.json({ok:true,result}):Response.json({ok:false},{status:401});
 });
 const res=await handler(new Request(endpoint,{headers,method:'POST',body:'{}',...request}));
 const text=await res.text(),body=text?JSON.parse(text):{};
 assert.doesNotMatch(text,/fake-value|local.session|telegram.org|supabase.co|internal diagnostic/);
 return {res,calls,body,state:id=>body.checks?.find(c=>c.id===id)?.state};
}

test('Anonymous, unknown origins, non-owner, wrong projects and unexpected payloads fail before Telegram',async()=>{
 for(const [input,status,expected] of [
   [{request:{method:'OPTIONS',body:null}},204,0],
   [{request:{method:'GET',body:null}},405,0],
   [{request:{headers:{...headers,origin:'https://other.example'}}},403,0],
   [{request:{headers:{origin}}},401,0],
   [{request:{body:'{"action":"send"}'}},400,0],
   [{env:{SUPABASE_URL:'https://other.example'}},503,0],
   [{status:401},401,1],[{status:403},403,1],[{status:500},503,1],
   [{network:'db'},503,1],[{data:{ok:false}},503,1],[{data:{ok:true}},503,1]
 ]){
   const out=await run(input);assert.equal(out.res.status,status);assert.equal(out.calls.length,expected);
   assert.ok(!out.body.ok);
 }
});
test('Owner check calls one read-only RPC and two read-only Telegram endpoints with independent credentials',async()=>{
 const {res,calls,body}=await run();
 assert.equal(res.status,200);
 assert.equal(res.headers.get('access-control-allow-origin'),origin);
 assert.equal(res.headers.get('cache-control'),'no-store');
 assert.equal(body.checkedAt,stamp);
 assert.deepEqual(body.checks.map(c=>c.id),['database','telegram','webhook','schedules','artwork','delivery']);
 assert.ok(body.checks.every(c=>c.state==='ok'));
 assert.deepEqual(calls.map(c=>c.url),[project+'/rest/v1/rpc/pine_health_status_v1',
   'https://api.telegram.org/bot'+token+'/getMe','https://api.telegram.org/bot'+token+'/getWebhookInfo']);
 assert.equal(calls[0].args.headers.Authorization,headers.authorization);
 assert.equal(calls[0].args.headers.apikey,headers.apikey);
 for(const call of calls.slice(1)){
   assert.equal(call.args.headers,undefined);assert.equal(call.args.method,'GET');
   assert.equal(call.args.body,undefined);assert.equal(call.args.redirect,'error');
 }
});
test('Missing clocks and artwork, pauses, and undelivered items are visible without acknowledging anything',async()=>{
 const out=await run({data:{...db,artwork:{ready:2,missing:1,total:2},clocks:{total:6,paused:1,missing:1},alerts:2}});
 assert.equal(out.state('artwork'),'review');assert.equal(out.state('schedules'),'error');
 assert.equal(out.state('delivery'),'review');
 assert.equal((await run({data:{...db,clocks:{total:6,paused:1,missing:0}}})).state('schedules'),'review');
 const missing=await run({data:{...db,artwork:null,clocks:null,alerts:null}});
 for(const k of ['schedules','delivery','artwork'])assert.equal(missing.state(k),'unknown');
});
test('Mismatched bot and webhook, update subscriptions, backlog and recent errors need attention',async()=>{
 const hook=tg.getWebhookInfo;
 for(const [change,state] of [
   [{url:''},'error'],[{url:'https://other.example/'},'error'],[{allowed_updates:['poll']},'error'],
   [{allowed_updates:[]},'ok'],[{pending_update_count:4},'review'],[{last_error_date:Date.parse(stamp)/1000-60,last_error_message:'internal diagnostic'},'review'],
   [{last_error_date:Date.parse(stamp)/1000-90000},'ok'],[{pending_update_count:null},'unknown']
 ]){
   const out=await run({telegram:{...tg,getWebhookInfo:{...hook,...change}}});
   assert.equal(out.state('webhook'),state);
 }
 const other=await run({telegram:{...tg,getMe:{...tg.getMe,username:'another'}}});
 assert.equal(other.state('telegram'),'error');
 assert.equal((await run({env:{TELEGRAM_BOT_TOKEN:''}})).calls.length,1);
 const failed=await run({network:'tg'});
 assert.equal(failed.state('database'),'ok');assert.equal(failed.state('telegram'),'unknown');
 assert.equal(failed.state('webhook'),'unknown');
});
