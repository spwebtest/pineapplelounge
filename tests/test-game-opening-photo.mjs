import assert from 'node:assert/strict';
import {createTrialTransport} from '../components/server/calendar-trial-transport.mjs';
import {openingPhotoFor,loadGameCover} from '../components/server/game-opening-photo.mjs';
const cred={key:'private-fixture-only',projectUrl:'https://gbmsovbnvokdqxvihyek.supabase.co'};
const message={chat_id:-1003721235759,message_thread_id:806,disable_notification:true,text:'Fixture'};
const receipt={message_id:42,chat:{id:message.chat_id},message_thread_id:806};
const count={photos:0,text:0};
const options={releaseAt:1,closeAt:70000,until:71000,now:()=>100,token:'only-for-local-fixture-do-not-use',
 fetcher:async url=>{assert.ok(url.endsWith('/sendMessage'));count.text++;return Response.json({ok:true,result:receipt});}};
const normal=createTrialTransport({...options,openingPhoto:async({canDispatch})=>{
 assert.ok(await canDispatch());count.photos++;return receipt;
}});
const start={kind:'start',canDispatch:async()=>true};
assert.deepEqual(await normal.api('sendMessage',message,start),receipt);
assert.equal(normal.diagnostic(),'confirmed_photo');
for(const kind of ['feedback','notice','hint-1','reveal'])await normal.api('sendMessage',message,{...start,kind});
assert.deepEqual(count,{photos:1,text:4});
await assert.rejects(normal.api('sendMessage',{...message,message_thread_id:999},start));
const bad=async()=>new Response('unapproved');
await assert.rejects(loadGameCover('arbitrary',{...cred,fetcher:bad}));
await assert.rejects(loadGameCover('daily-teaser',{...cred,fetcher:bad}));
for(const game of ['daily-teaser','wheres-scotty-hot-cold']){
 const fallback=createTrialTransport({...options,openingPhoto:openingPhotoFor(game,{...cred,fetcher:bad})});
 await fallback.api('sendMessage',message,start);
 await assert.rejects(fallback.api('sendMessage',message,{...start,canDispatch:async()=>false}));
}
const missingReceipt=createTrialTransport({...options,openingPhoto:async()=>{throw Error('lost receipt')}});
await assert.rejects(missingReceipt.api('sendMessage',message,start));
assert.equal(missingReceipt.diagnostic(),'photo_unconfirmed');
assert.deepEqual(count,{photos:1,text:6});
console.log('PASS covers on start only, scope, claim recheck, media verification and no resend on an unknown receipt');

// Mimic Creative Hub storage, including both current hash filenames and older UUIDs.
const png=Uint8Array.of(137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82);
const jpg=Uint8Array.of(255,216,255,224,0,16,74,70,73,70,0,1,255,217);
const webp=Uint8Array.of(82,73,70,70,16,0,0,0,87,69,66,80,86,80,56,32);
const id='abcdef01-a1b2-4d51-8516-010205abcdef';
const hash=Buffer.from(await crypto.subtle.digest('SHA-256',png)).toString('hex');
const file=(stamp,ext='png',digest='')=>stamp+'-'+(digest?digest+'-':'')+id+'.'+ext;
const requests=[];
function storage(paths={}){
 return async(url,opts)=>{
  assert.equal(opts.redirect,'error');
  assert.equal(opts.headers.Authorization,'Bearer '+cred.key);
  assert.ok(opts.signal);
  assert.equal(new URL(url).origin,cred.projectUrl);
  if(opts.method==='POST'){
   assert.equal(url,cred.projectUrl+'/storage/v1/object/list/game-media');
   const {prefix,limit,sortBy}=JSON.parse(opts.body);
   assert.equal(limit,1);
   assert.deepEqual(sortBy,{column:'name',order:'desc'});
   requests.push(prefix);
   const entry=paths[prefix];
   return Response.json(entry?[{name:entry[0],metadata:{size:entry[1].byteLength}}]:[]);
  }
  const path=url.slice((cred.projectUrl+'/storage/v1/object/game-media/').length);
  requests.push(path);
  const [folder,slot,name]=path.split('/');
  const entry=paths[folder+'/'+slot];
  assert.equal(name,entry[0]);
  return new Response(entry[1]);
 };
}
const movie='guess-the-movie-lock-in-or-pass/thumbnail';
const hot='wheres-scotty-hot-cold/thumbnail';
const alias='wheres-scotty-hot-and-cold/thumbnail';
const files={
 [movie]:[file(1797110000000,'png',hash),png],
 [movie+'-alternative']:[file(1797999999999,'webp'),webp],
 [hot]:[file(1797000000000),png],
 [alias]:[file(1797200000000,'jpg'),jpg],
 'daily-teaser/thumbnail-alternative':[file(1797111111111),png],
 'teaser-tuesday/thumbnail':[file(1797333333333),png],
 'daily-teaser/thumbnail-christmas':[file(1797444444444),png]
};
const fetcher=storage(files);
assert.equal((await loadGameCover('lock-in-or-pass',{...cred,fetcher})).type,'image/png');
assert.equal((await loadGameCover('wheres-scotty-hot-cold',{...cred,fetcher})).type,'image/jpeg');
assert.equal(await loadGameCover('daily-teaser',{...cred,fetcher}),null);
assert.ok(requests.every(p=>!/(alternative|christmas|bot-openers|teaser-tuesday|header|inbox)/.test(p)));
assert.equal((await loadGameCover('lock-in-or-pass',{...cred,fetcher,version:'alternative'})).type,'image/webp');
for(const version of ['../thumbnail','__proto__','random'])await assert.rejects(loadGameCover('daily-teaser',{...cred,fetcher,version}));
files['daily-teaser/thumbnail']=[file('0000000000000'),png];
assert.equal(await loadGameCover('daily-teaser',{...cred,fetcher}),null);
files['daily-teaser/thumbnail']=[file(1797800000010),jpg];
await assert.rejects(loadGameCover('daily-teaser',{...cred,fetcher}),/Invalid poster/);
files['daily-teaser/thumbnail']=[file(1797800000010,'png','0'.repeat(64)),png];
await assert.rejects(loadGameCover('daily-teaser',{...cred,fetcher}),/content changed/);
files['daily-teaser/thumbnail']=['../../other.png',png];
await assert.rejects(loadGameCover('daily-teaser',{...cred,fetcher}),/filename/);
files['daily-teaser/thumbnail']=[file(1797800000010,'png',hash),png];
assert.equal((await loadGameCover('daily-teaser',{...cred,fetcher})).type,'image/png');
const pic=openingPhotoFor('wheres-scotty-hot-cold',{...cred,fetcher});
let uploads=0;
const post={token:options.token,text:'Fixture',canDispatch:async()=>true,telegramFetch:async(url,o)=>{
 uploads++;
 assert.ok(url.endsWith('/sendPhoto'));
 assert.equal(o.body.get('photo').type,'image/jpeg');
 assert.equal(o.body.get('photo').name,'pineapple-games.jpg');
 return Response.json({ok:true,result:{...receipt,photo:[{}]}});
}};
assert.deepEqual(await pic(post),receipt);
await assert.rejects(pic({...post,canDispatch:async()=>false}));
assert.equal(uploads,1);
delete files['daily-teaser/thumbnail'];
assert.equal(await openingPhotoFor('daily-teaser',{...cred,fetcher})(post),null);
assert.equal(uploads,1);
console.log('PASS latest main posters, alias resolution, art slot isolation, archived and missing art, content hashes, image formats and post-load claim verification');
