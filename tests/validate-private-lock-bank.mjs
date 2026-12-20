// Offline only. Pass a private import file outside the repository. Never print any answers.
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {parseLockRequest} from '../components/server/lock-in-owner.mjs';
import {createLockInPrivate} from '../components/server/lock-in-private.mjs';
const src = await readFile(new URL('../bot-lock-bank.js',import.meta.url));
const {buildClues} = await import('data:text/javascript;base64,' + src.toString('base64'));
const cards=JSON.parse(await readFile(process.argv[2],'utf8'));
const ids=new Set(), answers=new Set(), pool=new Set();
const normal=s=>s.normalize('NFKC').trim().toLowerCase().replace(/\s+/gu,' ');
const phrase=s=>' '+normal(s).normalize('NFKD').replace(/\p{M}/gu,'').replace(/[^\p{L}0-9]+/gu,' ').trim()+' ';
let choices=0, replies=0, commands=0;
for(const card of cards){
 const {id,game,answer,aliases,indirect,direct}=card;
 assert.ok(/^[a-z][a-z0-9-]{1,39}$/.test(id)&&!ids.has(id), 'Duplicate or invalid ID');
 ids.add(id);
 assert.ok(!['lock-in-custom','lock-in-mystery-member'].includes(game));
 const key=game+' '+normal(answer);
 assert.ok(!answers.has(key),id);
 answers.add(key);
 assert.equal(indirect.length,10,id);
 assert.equal(direct.length,6,id);
 const names=[answer,...aliases];
 assert.equal(new Set(names.map(normal)).size,names.length,id);
 for(const text of names)assert.ok(text.trim()&&!text.startsWith('/')&&text.length<=120,id);
 for(const text of [...indirect,...direct]){
  assert.ok(!pool.has(normal(text)),id+' duplicate clue');
  assert.ok(!names.some(t=>phrase(text).includes(phrase(t))),id+' check possible giveaway');
  pool.add(normal(text));
 }
 for(const level of ['easy','medium','hard','expert','nightmare']){
  for(const flag of [true,false]){
   const {clues}=buildClues(card,level,flag);
   const plan=parseLockRequest({op:'schedule',game,date:'2027-01-20',time:'22:15',minutes:2,
    answer,aliases,clues},Date.parse('2027-01-15T00:00:00Z'));
   assert.equal(plan.clues.length,6,id);
   assert.equal(plan.game,game,id);
   choices++;
  }
 }
 const config={environment:'isolated-test',enabled:true,roundId:'lock-offline',opensAt:60000,stepMs:60000,closesAt:420000,until:720000,game};
 const route=createLockInPrivate({config,now:()=>62000});
 const msg={chat:{id:91,type:'private'},from:{id:91,is_bot:false},date:62};
 const records=[],messages=[];
 const services={verifiedWebhook:true,api:async(method,body)=>{
  if(method==='getChatMember')return {user:msg.from,status:'member'};
  messages.push(body.text);
 },submit:async p=>{records.push(p.guess);return 'locked';}};
 const run=(text,reply_to_message)=>route({update_id:11+messages.length,message:{...msg,text,reply_to_message}},services);
 await run('/start pine_lock_1_'+config.opensAt.toString(36));
 const prompt={chat:msg.chat,from:{is_bot:true,username:'pineappleloungebot'},date:61,text:messages[0]};
 for(const t of names) {
  const input=t.toUpperCase().replaceAll(' ','   ');
  await run(input,prompt);
  assert.ok(records.pop()===normal(t),id+' reply');
  replies++;
  // The legacy numbered command grammar reserves one- and two-digit prefixes.
  if(t===answer||!/^\d{1,2}(?!\d)/.test(t)){
   await run('/lock '+input);
   assert.ok(records.pop()===normal(t),id+' command');
   commands++;
  }
 }
}
console.log('PASS',ids.size,'rounds,',choices,'level/style combinations,',pool.size,'unique clues,',replies,'private replies and',commands,'lock commands. No delivery.');
