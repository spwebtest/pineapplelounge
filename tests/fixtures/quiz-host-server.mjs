/** Loopback-only browser fixture. Never deploy this as a website or real bot route. */
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import {createTestQuizController} from '../../components/server/quiz-host-controller.mjs';
const token=randomBytes(24).toString('hex');
const controller=createTestQuizController({
 environment:'isolated-test',presetId:'clue-lock-in',testGroupId:'-12345',
 rounds:[{id:'fruit',clues:['A fruit','Green and grows on trees'],answer:'pear'},
 {id:'colour',clues:['A colour'],answer:'blue'}],
 roster:[{playerId:'101',alias:'Pine Star'},{playerId:'102',alias:'Pine Rocket'}],
 verifyHost:p=>p===token,verifyTestMember:({playerId})=>['101','102'].includes(playerId),serverNow:Date.now
});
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
   if(req.headers['x-fixture-host']!==token)return send(res,403,{error:'Host access denied'});
   return send(res,200,await controller.hostAction(token,await body(req)));
  }
  if(req.method==='POST'&&url.pathname==='/simulate'){
   if(req.headers['x-fixture-host']!==token)return send(res,403,{error:'Host access denied'});
   const {playerId,roundId,guess}=await body(req);
   if(![101,102].includes(playerId)||typeof guess!=='string'||guess.length>256)throw Error('Invalid fictional guess');
   const reply=await controller.intake({update_id:++eventId,message:{from:{id:playerId},chat:{id:playerId,type:'private'},text:'/guess '+roundId+' '+guess}},{verifiedWebhook:true});
   return send(res,200,{text:reply?.text??'Ignored'}); // Never send any real message.
  }
  return send(res,404,{error:'Not found'});
 }catch(e){return send(res,400,{error:e.message})}
});
server.listen(0,'127.0.0.1',()=>console.log(JSON.stringify({port:server.address().port,token})));
