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
