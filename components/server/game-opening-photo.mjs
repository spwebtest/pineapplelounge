// Fixed, reviewed game covers in the original project's private media bucket.
// Only the verified Telegram test topic can receive an illustrated post.
const origin='https://gbmsovbnvokdqxvihyek.supabase.co';
const chat=-1003721235759,topic=806;
const photos=Object.freeze({
 'lock-in-or-pass':'7deb87a2f6a1143c0e656267e12864c998b6127d87207a84080dd6b0650d360e',
 'wheres-scotty-hot-cold':'c2cbd7eb54783d8938af2951889893b0a0deb3ded332cef345e199ab86e5d285',
 'daily-teaser':'369a9500dcf4684ae0cec2006e5ace8372e7e4af70610cd35d393b7be6cb8bb6'
});
// Only a pre-send storage failure may fall back to text. A network fault while
// posting to Telegram has an unknown outcome and must go through normal review.
export function openingPhotoFor(game,{key,projectUrl,fetcher=fetch}){
 if(!['daily-teaser','wheres-scotty-hot-cold'].includes(game))throw Error('Unknown game');
 return async options=>{
  let cover;
  try{cover=await loadGameCover(game,{key,projectUrl,fetcher});}catch{return null;}
  return deliverGamePost({...options,cover,clue:0});
 };
}
export async function loadGameCover(game,{key,projectUrl,fetcher=fetch}){
 if(!Object.hasOwn(photos,game)||projectUrl!==origin||typeof key!=='string'||key.length<16)throw Error('Invalid media source');
 const r=await fetcher(origin+'/storage/v1/object/game-media/bot-openers/'+game+'/20261220.png',{
  headers:{apikey:key,Authorization:'Bearer '+key},redirect:'error',signal:AbortSignal.timeout(8000)});
 if(!r.ok||Number(r.headers.get('content-length'))>4000000)throw Error('Missing cover');
 const bytes=await r.arrayBuffer();
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');
 if(hash!==photos[game])throw Error('Cover changed');
 return new Blob([bytes],{type:'image/png'});
}
export async function deliverGamePost({token,text,cover=null,clue=0,canDispatch,telegramFetch=fetch}){
 if(typeof token!=='string'||token.length<25||typeof text!=='string'||!text.trim()||
   text.length>(cover?1024:4096)||!Number.isInteger(clue)||clue<0||clue>6||
   (cover&&(!(cover instanceof Blob)||cover.type!=='image/png'||cover.size>4000000)))throw Error('Invalid post');
 const fields={chat_id:chat,message_thread_id:topic,disable_notification:true};
 if(clue)fields.reply_markup={inline_keyboard:[[{text:'🔒 Lock or pass privately',url:'https://t.me/PineappleLoungeBot?start=pine_lock_'+clue}]]};
 const options={method:'POST',redirect:'error'};
 if(cover){
  const data=new FormData();
  for(const [k,v] of Object.entries(fields))data.set(k,typeof v==='object'?JSON.stringify(v):String(v));
  data.set('photo',cover,'pineapple-games.png');
  data.set('caption',text);options.body=data;
 }else{
  options.headers={'Content-Type':'application/json'};
  options.body=JSON.stringify({...fields,text});
 }
 if(await canDispatch()!==true)throw Error('Claim inactive');
 options.signal=AbortSignal.timeout(12000);
 const response=await telegramFetch('https://api.telegram.org/bot'+token+(cover?'/sendPhoto':'/sendMessage'),options);
 const data=await response.json(),msg=data?.result;
 if(!response.ok||data?.ok!==true||msg?.chat?.id!==chat||msg.message_thread_id!==topic||
    !Number.isSafeInteger(msg.message_id)||msg.message_id<1||
    (cover&&(!Array.isArray(msg.photo)||!msg.photo.length)))throw Error('Unconfirmed game post');
 return {chat:{id:chat},message_thread_id:topic,message_id:msg.message_id};
}
