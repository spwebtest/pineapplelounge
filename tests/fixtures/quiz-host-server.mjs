/** Loopback-only browser fixture. Never deploy this as a website or real bot route. */
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import {createTestQuizController} from '../../components/server/quiz-host-controller.mjs';
import {createHostAuthorizer} from '../../components/server/host-authorizer.mjs';
import {createTestTelegramMembership,createTestTelegramWebhook} from '../../components/server/telegram-test-gateway.mjs';
import {createQuizHostAccess} from '../../components/server/quiz-host-access.mjs';
// Fictional identities and ephemeral credentials. No actual auth or Telegram calls.
const roles=['owner','restricted-host','owner','restricted-host','member','restricted-host'];
const ids=roles.map((_,i)=>'00000000-0000-0000-0000-00000000000'+(i+1));
const tokens=roles.map(()=>randomBytes(24).toString('hex'));
const token=tokens[0];
const grants=new Map(ids.map((id,i)=>[id,{enabled:i!==5,role:roles[i],quizScopes:[i===3?'other-quiz':'clue-lock-in']}]));
const authorize=createHostAuthorizer({
 authOrigin:'https://fixture.invalid',publishableKey:'fictional',
 fetchImpl:async (url,opts)=>{
  if(url!=='https://fixture.invalid/auth/v1/user')throw Error('Unexpected provider');
  const id=ids[tokens.indexOf(opts.headers.Authorization.slice(7))];
  return new Response(JSON.stringify(id?{id,user_metadata:{role:'owner'}}:{}),{status:id?200:401});
 },
 lookupGrant:async id=>grants.get(id)
});
const verifyHost=createQuizHostAccess({authorize,sessionId:'fixture-quiz-1',quizScope:'clue-lock-in',
 // Both permitted hosts are assigned to this quiz; another owner is not.
 lookupSessionGrant:async ({sessionId,owner})=>sessionId==='fixture-quiz-1'&&[ids[0],ids[1],ids[3],ids[5]].includes(owner)
});
const testGroupId='-12345',webhookSecret=randomBytes(32).toString('hex'),botId=999;
const verifyTestMember=createTestTelegramMembership({environment:'isolated-test',testGroupId,forbiddenGroupIds:['-99999'],botId,
 callBot:async (method,{chat_id,user_id})=>{
  if(method!=='getChatMember'||chat_id!==testGroupId)throw Error('Unexpected test bot method');
  return {ok:true,result:{user:{id:user_id,is_bot:user_id===botId},status:user_id===botId?'administrator':[101,102].includes(user_id)?'member':'left'}};
 }});
const controller=createTestQuizController({
 environment:'isolated-test',presetId:'clue-lock-in',testGroupId:'-12345',
 rounds:[{id:'fruit',clues:['A fruit','Green and grows on trees'],answer:'pear'},
 {id:'colour',clues:['A colour'],answer:'blue'}],
 roster:[{playerId:'101',alias:'Pine Star'},{playerId:'102',alias:'Pine Rocket'}],
 verifyHost,verifyTestMember,serverNow:Date.now
});
const webhook=createTestTelegramWebhook({environment:'isolated-test',secret:webhookSecret,intake:controller.intake});
const assets=new Map([
 ['/host.html',new URL('./quiz-host-fixture.html',import.meta.url)],
 ['/game-results-board.js',new URL('../../game-results-board.js',import.meta.url)]
]);
function send(res,status,body,type='application/json'){res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(type==='application/json'?JSON.stringify(body):body)}
async function body(req){let value='';for await(const chunk of req){value+=chunk;if(value.length>4096)throw Error('Request too large')}return JSON.parse(value)}
let eventId=0;
const server=createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,'http://127.0.0.1');
  if(req.method==='GET'&&assets.has(url.pathname))return send(res,200,await readFile(assets.get(url.pathname)),url.pathname.endsWith('.js')?'text/javascript':'text/html; charset=utf-8');
  if(req.method==='GET'&&url.pathname==='/public')return send(res,200,controller.publicView());
  if(req.method==='POST'&&url.pathname==='/host'){
   if(!await verifyHost(req.headers.authorization))return send(res,403,{error:'Host access denied'});
   return send(res,200,await controller.hostAction(req.headers.authorization,await body(req)));
  }
  if(req.method==='POST'&&url.pathname==='/simulate'){
   if(!await verifyHost(req.headers.authorization))return send(res,403,{error:'Host access denied'});
   const {playerId,roundId,guess}=await body(req);
   if(![101,102].includes(playerId)||typeof guess!=='string'||guess.length>256)throw Error('Invalid fictional guess');
   const result=await webhook({method:'POST',secretHeader:webhookSecret,contentType:'application/json',body:JSON.stringify({update_id:++eventId,message:{from:{id:playerId,is_bot:false},chat:{id:playerId,type:'private'},text:'/guess '+roundId+' '+guess}})});
   if(result.status!==200)return send(res,result.status,{error:'Test webhook unavailable'});
   return send(res,200,{text:result.replyIntent?.text??'Ignored'}); // No actual sendMessage call.
  }
  return send(res,404,{error:'Not found'});
 }catch(e){return send(res,400,{error:e.message})}
});
server.listen(0,'127.0.0.1',()=>console.log(JSON.stringify({port:server.address().port,token,tokens})));
