// Isolated test prep. No database or Telegram connection.
import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {buildClub} from '../supabase/functions/pineapple-club-prep-test/prepare.mjs';
const entry=new URL('../supabase/functions/pineapple-club-prep-test/index.ts',import.meta.url);
const old={now:Date.now,fetch:globalThis.fetch,Deno:globalThis.Deno};
const uid=n=>'12345678-abcd-4321-8000-'+String(n).padStart(12,'0');
const week='2026-12-28';
const item={event_time:'20:00:00',club:'Afterdark',event_date:'2026-12-30',id:uid(10),title:'Doors open',category:'Club Events',ticket_price:'£10'};
const social={...item,title:'Pre-drinks',club:'Independent',id:uid(11),associated_club:'afterdark',category:'Community Socials',event_time:'17:00:00'};
function sample(events=[item,social],other={}){
  return {status:'ok',range_start:week,range_end:'2027-01-28',clock_active:true,wording:'Lounge · {question}',
    links:{afterdarkLabel:'Book here'},clubs:[{topic:'afterdark',version:'c'.repeat(64),events,blocked:false,...other}]};
}
Date.now=()=>Date.parse('2026-12-27T06:00:00Z');
after(()=>{Date.now=old.now;globalThis.fetch=old.fetch;globalThis.Deno=old.Deno});
test('combines linked pre-drinks, renders every monthly page and uses the weekly poll and saved link',async()=>{
  const more=Array.from({length:14},(_,i)=>({...item,id:uid(30+i),event_date:'2027-01-10',title:'Additional club night '+i}));
  const {status,reservation:r}=await buildClub(sample([item,social,...more]),'afterdark');
  assert.equal(status,'ready');assert.equal(r.scheduled_at,week+'T09:00:00.000Z');
  assert.equal(r.item.clubPack.images.length,2);
  for(const png of r.item.clubPack.images)assert.equal(Buffer.from(png,'base64').readUInt32BE(16),1080);
  assert.equal(r.item.clubPack.links[1].label,'Book here');
  assert.equal(r.item.events.length,2);assert.equal(r.item.poll.anonymous,false);
  assert.equal(r.item.poll.multiple_answers,false);assert.ok(r.item.poll.options.includes('Both'));
  assert.match(r.item.poll.question,/^Lounge · Who’s going to Pre-drinks \+ Doors open/);
  assert.match(r.item.fingerprint,/^[a-f0-9]{64}$/);
});
test('DST and single-event poll',async()=>{
  Date.now=()=>Date.parse('2027-03-28T05:00Z');
  try{
    const sampleBST={...sample([{...item,event_date:'2027-03-30'}]),range_start:'2027-03-29',range_end:'2027-04-29'};
    const {reservation:r}=await buildClub(sampleBST,'afterdark');
    assert.equal(r.scheduled_at,'2027-03-29T08:00:00.000Z');assert.equal(r.item.poll.multiple_answers,false);
  }finally{Date.now=()=>Date.parse('2026-12-27T06:00Z')}
});
test('keeps existing bookings, manual times and the original queued poll',async()=>{
  const booking={status:'queued',ref:uid(7),poll:{question:'Still joining us?',options:['Yes','Maybe'],anonymous:false,multiple_answers:false},due:week+'T09:00Z'};
  const run=changes=>buildClub(sample([item],{booking:{...booking,...changes}}),'afterdark');
  assert.equal((await run({attached:true})).status,'existing');
  assert.equal((await run({due:week+'T09:30Z'})).status,'manual');
  for(const status of ['sent','cancelled','failed','uncertain','held'])assert.equal((await run({status})).status,'manual');
  const {reservation:r}=await run({});
  assert.equal(r.ref,booking.ref);assert.equal(r.scheduled_at,null);
  assert.deepEqual(r.item.poll,booking.poll);
});
test('empty, ambiguous, past, oversized and unsupported clubs are never automatically booked',async()=>{
  assert.equal((await buildClub(sample([]),'afterdark')).status,'skipped');
  assert.equal((await buildClub(sample([{...item,event_date:'2027-01-10'}]),'afterdark')).status,'skipped');
  for(const data of [sample([item,{...item,id:uid(12)}]),sample(Array(11).fill(item)),
    sample([{...item,availability:'Cancelled'}]),sample([{...item,event_date:week,event_time:'08:30'}]),
    {...sample(),clock_active:false},sample([item],{blocked:true})]){
    assert.equal((await buildClub(data,'afterdark')).status,'review');
  }
  assert.equal((await buildClub(sample(),'socials')).status,'review');
  await assert.rejects(buildClub(sample([{...item,title:'Unknown glyph 🪩'}]),'afterdark'));
});
test('worker rejects foreign requests and cannot be told which club, poll, week or time to book',async()=>{
  let handle,owner=false,used=false,saved;
  const operations=[];
  globalThis.Deno={env:{get:k=>k==='SUPABASE_URL'?'https://test.invalid':'offline'},serve:h=>handle=h};
  const loader=registerHooks({load(url,context,next){
    if(url!==entry.href)return next(url,context);
    const source=readFileSync(entry,'utf8').replace(/const owner="[^"]+";/,'const owner="offline-owner";');
    return {format:'module-typescript',source,shortCircuit:true};
  }});
  try{await import(entry.href)}finally{loader.deregister()}
  const json=data=>Response.json(data);
  globalThis.fetch=async(url,opts)=>{
    if(url==='https://test.invalid/auth/v1/user')return json({id:owner?'offline-owner':'guest'});
    assert.equal(url,'https://test.invalid/rest/v1/rpc/pine_club_auto_v1');
    const {op,data}=JSON.parse(opts.body);operations.push(op);
    if(op==='settings')return json({status:'ok',week,mode:'auto',revision:1});
    if(op==='start'){
      if(data.ticket!==uid(1)||used)return json({status:'denied'});
      used=true;return json({status:'ready',review:sample(),topic:'afterdark',lease:uid(2)});
    }
    if(op==='complete'){saved=data;return json({status:'queued'})}
    throw Error('Unexpected action');
  };
  const post=(body,headers={})=>handle(new Request('https://test.invalid',{method:'POST',headers,
    body:JSON.stringify({environment:'test',week,...body})}));
  const auth={Authorization:'Bearer offline'},ticket={'x-club-prep':uid(1)};
  assert.equal((await post({action:'settings'},auth)).status,403);
  assert.equal((await post({action:'prepare'},auth)).status,403);
  assert.equal((await post({action:'prepare',environment:'main'},ticket)).status,403);
  assert.equal((await post({action:'send'},ticket)).status,403);
  owner=true;
  assert.equal((await post({action:'settings',mode:'auto'},auth)).status,403);
  assert.equal((await post({action:'settings'},auth)).status,200);
  assert.equal((await post({action:'prepare',week:'2027-01-04',topic:'socials',scheduled_at:null},ticket)).status,200);
  assert.equal(saved.lease,uid(2));assert.equal(saved.reservation.topic,'afterdark');
  assert.equal(saved.reservation.scheduled_at,week+'T09:00:00.000Z');
  assert.equal((await post({action:'prepare'},ticket)).status,403);
  assert.deepEqual(operations,['settings','start','complete','start']);
});
