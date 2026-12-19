/** Loopback-only fictional host gateway. Never deploy; no real auth or live storage. */
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import {createRequire} from 'node:module';
import {runInNewContext} from 'node:vm';
import {createHostAuthorizer} from '../../components/server/host-authorizer.mjs';
import {fixtureSql} from './quiz-db-store.mjs';
const require=createRequire(import.meta.url),root=new URL('../../',import.meta.url);
const catalogueCode=await readFile(new URL('master-games.js',root),'utf8');
const context={window:{}};runInNewContext(catalogueCode,context,{timeout:1000});
const catalogue=require('../../game-component-catalogue.js').build(context.window.PineMasterGames);
if(!catalogue.ready)throw Error('Fixture catalogue missing');
const games=new Set(catalogue.games.map(g=>g.id));
const components=new Set(require('../../game-component-registry.js').components.map(c=>c.id));
const hosts=['00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002'];
const restricted='00000000-0000-0000-0000-000000000003';
const tokens=[...hosts,restricted].map(()=>randomBytes(24).toString('hex'));
const auth=new Map(tokens.map((t,i)=>[t,[...hosts,restricted][i]]));
const authorize=createHostAuthorizer({
 authOrigin:'https://fixture.invalid',publishableKey:'fictional',
 // Synthetic provider: no network or actual credentials.
 fetchImpl:async (url,options)=>{
  if(url!=='https://fixture.invalid/auth/v1/user')throw Error('Unexpected auth destination');
  const id=auth.get(options.headers.Authorization.slice(7));
  return new Response(JSON.stringify(id?{id,user_metadata:{role:'owner'}}:{}),{status:id?200:401});
 },
 lookupGrant:async id=>hosts.includes(id)?{enabled:true,role:'owner'}:id===restricted?{enabled:true,role:'restricted-host',quizScopes:['movie-lock-in']}:null
});
const assets=new Set(['master-games.js','game-component-catalogue.js','game-component-registry.js']);
function send(res,status,body,type='application/json'){
 res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
 res.end(type==='application/json'?JSON.stringify(body):body);
}
const adapter=`
window.PineFixtureDraftStore=Object.freeze({mode:'isolated-test',
 async load(){return request('GET')},async save(revision,plan){return request('POST',{revision,plan})}});
async function request(method,body){
 const r=await fetch('/fixture/draft',{method,headers:{'Authorization':'Bearer '+(sessionStorage.getItem('pine.fixture.host')||''),'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
 if(r.status===409)return {conflict:true};if(!r.ok)throw Error('Test draft request failed');return r.json();
}`;
function query(owner,sql){
 if(!hosts.includes(owner))throw Error('Unknown fixture host');
 return fixtureSql("begin; set local role pine_fixture_authenticated; set local pine_fixture.uid='"+owner+"'; "+sql+" commit;");
}
async function load(owner){
 const raw=await query(owner,"select jsonb_build_object('revision',revision,'plan',plan) from pine_draft_fixture.drafts;");
 return raw?JSON.parse(raw):{revision:0,plan:{version:1,assignments:{}}};
}
function validate(plan,previous){
 if(!plan||Object.keys(plan).sort().join(',')!=='assignments,version'||plan.version!==1||
   !plan.assignments||Array.isArray(plan.assignments)||typeof plan.assignments!=='object')throw Error('Invalid draft');
 const entries=Object.entries(plan.assignments);
 if(entries.length>500||Buffer.byteLength(JSON.stringify(plan))>65536)throw Error('Draft too large');
 for(const [id,values] of entries){
   if(!Array.isArray(values)||values.some(x=>!components.has(x))||new Set(values).size!==values.length)throw Error('Unknown or duplicate component');
   if(!games.has(id)&&(!Object.hasOwn(previous.assignments,id)||JSON.stringify(values)!==JSON.stringify(previous.assignments[id])))throw Error('Unknown game');
 }
 for(const [id,values] of Object.entries(previous.assignments))
   if(!games.has(id)&&JSON.stringify(plan.assignments[id])!==JSON.stringify(values))throw Error('Unavailable draft must be retained');
}
async function body(req){let v='';for await(const chunk of req){v+=chunk;if(Buffer.byteLength(v)>70000)throw Error('Too large')}return JSON.parse(v)}
const server=createServer(async(req,res)=>{
 try{
  const path=new URL(req.url,'http://127.0.0.1').pathname;
  if(req.method==='GET'&&path==='/game-component-manager.html'){
   const page=(await readFile(new URL('game-component-manager.html',root),'utf8')).replace('<script>\n\'use strict\';','<script src="/fixture/adapter.js"></script><script>\n\'use strict\';');
   return send(res,200,page,'text/html; charset=utf-8');
  }
  if(req.method==='GET'&&path==='/fixture/adapter.js')return send(res,200,adapter,'text/javascript');
  if(req.method==='GET'&&assets.has(path.slice(1)))return send(res,200,await readFile(new URL(path.slice(1),root)),'text/javascript');
  if(path!=='/fixture/draft')return send(res,404,{error:'Not found'});
  const grant=await authorize(req.headers.authorization,'manage-component-drafts');
  if(!grant.allowed)return send(res,403,{error:'Host access denied'});
  const owner=grant.owner;
  const old=await load(owner);
  if(req.method==='GET')return send(res,200,old);
  if(req.method!=='POST')return send(res,405,{error:'Method not allowed'});
  const input=await body(req);
  if(!input||Object.keys(input).sort().join(',')!=='plan,revision'||!Number.isSafeInteger(input.revision)||input.revision<0)throw Error('Invalid request');
  if(input.revision!==old.revision)return send(res,409,{conflict:true});
  validate(input.plan,old.plan);
  const hex=Buffer.from(JSON.stringify(input.plan)).toString('hex');
  const result=await query(owner,"select pine_draft_fixture.save_draft("+input.revision+",convert_from(decode('"+hex+"','hex'),'UTF8')::jsonb);");
  if(!result)return send(res,409,{conflict:true});
  return send(res,200,{revision:Number(result)});
 }catch(e){return send(res,400,{error:'Fixture draft rejected'})}
});
server.listen(0,'127.0.0.1',()=>console.log(JSON.stringify({port:server.address().port,tokens})));
