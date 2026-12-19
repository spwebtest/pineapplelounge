/** Loopback-only UI fixture; no live account, real question, secret or network integration. */
import {createServer} from 'node:http';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {createTeaserFixtureStore} from './daily-teaser-store.mjs';
const dir=await mkdtemp(join(tmpdir(),'pine-teaser-ui-'));
const token=randomBytes(24).toString('hex');
const store=createTeaserFixtureStore({environment:'isolated-test',path:join(dir,'preview.fixture.sqlite'),verifyHost:p=>p===token});
store.add(token,{id:'example-a',revision:1,clues:['I have keys but no locks. What am I?','I can play music.'],answer:'piano',hints:['12:00']});
store.add(token,{id:'example-b',revision:1,clues:['I travel around the world while staying in a corner.'],answer:'stamp'});
store.add(token,{id:'draft-only',revision:1,clues:['UNAPPROVED TEST CLUE'],answer:'unapproved'});
store.approve(token,'example-a',1);store.approve(token,'example-b',1);
const page=await readFile(new URL('../../daily-teaser-preview.html',import.meta.url),'utf8');
const script=await readFile(new URL('../../daily-teaser-preview.js',import.meta.url),'utf8');
const adapter=`window.PineTeaserFixture=Object.freeze({mode:'isolated-test',preview:date=>request('preview',{date}),reserve:(date,expected)=>request('reserve',{date,expected}),cancel:date=>request('cancel',{date})});
async function request(action,body){const r=await fetch('/fixture/'+action,{method:'POST',headers:{Authorization:'Bearer '+(sessionStorage.getItem('pine.teaser.fixture')||''),'Content-Type':'application/json'},body:JSON.stringify(body)});if(!r.ok)throw Error('Practice request failed');return r.json();}`;
function send(res,code,body,type='application/json'){
 res.writeHead(code,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"});
 res.end(type==='application/json'?JSON.stringify(body):body);
}
const server=createServer(async(req,res)=>{
 try{
  if(req.headers.host!==('127.0.0.1:'+server.address().port))return send(res,403,{error:'Loopback only'});
  const path=req.url;
  if(req.method==='GET'&&path==='/daily-teaser-preview.html')return send(res,200,page.replace('<script src="daily-teaser-preview.js" defer>','<script src="fixture-adapter.js" defer></script><script src="daily-teaser-preview.js" defer>'),'text/html; charset=utf-8');
  if(req.method==='GET'&&path==='/daily-teaser-preview.js')return send(res,200,script,'text/javascript; charset=utf-8');
  if(req.method==='GET'&&path==='/fixture-adapter.js')return send(res,200,adapter,'text/javascript; charset=utf-8');
  if(req.method!=='POST'||!['/fixture/preview','/fixture/reserve','/fixture/cancel'].includes(path))return send(res,404,{error:'Not found'});
  if(req.headers.authorization!=='Bearer '+token)return send(res,403,{error:'Practice host required'});
  if(req.headers.origin!==('http://127.0.0.1:'+server.address().port)||req.headers['content-type']!=='application/json')return send(res,403,{error:'Wrong origin'});
  let raw='';for await(const chunk of req){raw+=chunk;if(Buffer.byteLength(raw)>2048)return send(res,413,{error:'Too large'});}
  const body=JSON.parse(raw);
  if(!body||Array.isArray(body)||typeof body.date!=='string'||Object.keys(body).some(k=>!['date','expected'].includes(k)))return send(res,400,{error:'Invalid input'});
  if(path==='/fixture/preview')return send(res,200,store.preview(token,body.date));
  if(path==='/fixture/cancel')return send(res,200,store.cancel(token,body.date));
  if(!body.expected||typeof body.expected.teaserId!=='string'||!Number.isSafeInteger(body.expected.revision))return send(res,400,{error:'Preview required'});
  return send(res,200,store.reserve(token,body.date,body.expected));
 }catch{return send(res,400,{error:'Practice request failed'});}
});
server.listen(0,'127.0.0.1',()=>console.log(JSON.stringify({port:server.address().port,token})));
process.on('SIGTERM',()=>server.close(async()=>{store.close();await rm(dir,{recursive:true,force:true});process.exit(0);}));
