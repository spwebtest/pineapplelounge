// Game Artwork Library is the source of truth. Only the server selects the
// game and poster slot. Never accept a storage path or URL from a player.
const origin='https://gbmsovbnvokdqxvihyek.supabase.co';
const chat=-1003721235759,topic=806;
const games=Object.freeze({
 'lock-in-or-pass':['guess-the-movie-lock-in-or-pass','lock-in-movie'],
 'lock-in-song':['lock-in-song','guess-the-song'],
 'lock-in-celebrity':['lock-in-celebrity','celebrity-lock-in','guess-the-celebrity'],
 'lock-in-scotty':['lock-in-scotty','wheres-scotty-lock-in','wheres-scotty'],
 'lock-in-mystery-monday':['lock-in-mystery-monday'],
 'lock-in-mystery-member':['lock-in-mystery-member'],
 'lock-in-custom':['lock-in-custom','custom-lock-in'],
 'wheres-scotty-hot-cold':['wheres-scotty-hot-cold','wheres-scotty-hot-and-cold','wheres-scotty-hot-or-cold'],
 'daily-teaser':['daily-teaser']
});
const slots=Object.freeze({main:'thumbnail',alternative:'thumbnail-alternative',christmas:'thumbnail-christmas'});
const formats=Object.freeze({'image/png':'png','image/jpeg':'jpg','image/webp':'webp'});
const fileName=/^([1-9]\d{12})-(?:([a-f0-9]{64})-)?[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.(png|jpe?g|webp)$/i;
const maxBytes=10000000;
function imageType(bytes){
 const u=new Uint8Array(bytes);
 if(u.length<12)return '';
 if([137,80,78,71,13,10,26,10].every((b,i)=>u[i]===b))return 'image/png';
 if(u[0]===255&&u[1]===216&&u[2]===255)return 'image/jpeg';
 if([82,73,70,70,87,69,66,80].every((b,i)=>u[i<4?i:i+4]===b))return 'image/webp';
 return '';
}
export async function loadGameCover(game,{key,projectUrl,fetcher=fetch,version='main'}){
 if(!Object.hasOwn(games,game)||!Object.hasOwn(slots,version)||projectUrl!==origin||
    typeof key!=='string'||key.length<16)throw Error('Invalid media source');
 const signal=AbortSignal.timeout(8000);
 const auth={apikey:key,Authorization:'Bearer '+key};
 const folder=slots[version];
 // Match Creative Hub's newest upload, including earlier titles of the same
 // game. Archived names start with 0000000000000 and are never candidates.
 const candidates=await Promise.all(games[game].map(async id=>{
  const prefix=id+'/'+folder;
  const r=await fetcher(origin+'/storage/v1/object/list/game-media',{
   method:'POST',headers:{...auth,'Content-Type':'application/json'},redirect:'error',signal,
   body:JSON.stringify({prefix,limit:1,sortBy:{column:'name',order:'desc'}})});
  if(!r.ok)throw Error('Poster list unavailable');
  const rows=await r.json();
  if(!Array.isArray(rows)||rows.length>1)throw Error('Invalid poster list');
  if(!rows.length||rows[0]?.name?.startsWith('0000000000000-'))return null;
  const {name,metadata}=rows[0];
  const match=typeof name==='string'&&fileName.exec(name);
  if(!match)throw Error('Invalid poster filename');
  return {prefix,name,hash:match[2]?.toLowerCase(),ext:match[3].toLowerCase().replace('jpeg','jpg'),size:Number(metadata?.size)};
 }));
 const main=candidates.filter(Boolean).sort((a,b)=>b.name.localeCompare(a.name))[0];
 if(!main)return null; // No other slot, weekday theme or old bot image is a default.
 if(main.size>maxBytes)throw Error('Poster too large');
 const r=await fetcher(origin+'/storage/v1/object/game-media/'+main.prefix+'/'+encodeURIComponent(main.name),
  {headers:auth,redirect:'error',signal});
 if(!r.ok||Number(r.headers.get('content-length'))>maxBytes)throw Error('Missing cover');
 const bytes=await r.arrayBuffer();
 const type=imageType(bytes);
 if(!type||formats[type]!==main.ext||bytes.byteLength>maxBytes||
    (Number.isFinite(main.size)&&main.size!==bytes.byteLength))throw Error('Invalid poster');
 if(main.hash){
  const actual=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');
  if(main.hash!==actual)throw Error('Poster content changed');
 }
 return new Blob([bytes],{type});
}

// Only a problem before contacting Telegram can fall back to a text opener.
export function openingPhotoFor(game,options){
 if(!['daily-teaser','wheres-scotty-hot-cold'].includes(game))throw Error('Unknown game');
 return async post=>{
  const cover=await loadGameCover(game,options).catch(()=>null);
  return cover?deliverGamePost({...post,cover,clue:0}):null;
 };
}
export async function deliverGamePost({token,text,cover=null,clue=0,roundTag='',canDispatch,telegramFetch=fetch}){
 if(typeof roundTag!=='string'||!/^[a-z0-9]{0,12}$/.test(roundTag))throw Error('Invalid round tag');
 if(typeof token!=='string'||token.length<25||typeof text!=='string'||!text.trim()||
   text.length>(cover?1024:4096)||!Number.isInteger(clue)||clue<0||clue>6||
   (cover&&(!(cover instanceof Blob)||!Object.hasOwn(formats,cover.type)||!cover.size||cover.size>maxBytes)))throw Error('Invalid post');
 const fields={chat_id:chat,message_thread_id:topic,disable_notification:true};
 if(clue)fields.reply_markup={inline_keyboard:[[{text:'🔒 Lock or pass privately',url:'https://t.me/PineappleLoungeBot?start=pine_lock_'+clue+(roundTag?'_'+roundTag:'')}]]};
 const options={method:'POST',redirect:'error'};
 if(cover){
  const data=new FormData();
  for(const [k,v] of Object.entries(fields))data.set(k,typeof v==='object'?JSON.stringify(v):String(v));
  data.set('photo',cover,'pineapple-games.'+formats[cover.type]);
  data.set('caption',text);options.body=data;
 }else{
  options.headers={'Content-Type':'application/json'};
  options.body=JSON.stringify({...fields,text});
 }
 if(await canDispatch()!==true)throw Error('Claim inactive');
 return sendGameRequest(token,cover?'sendPhoto':'sendMessage',options,telegramFetch,
  msg=>!cover||(Array.isArray(msg.photo)&&msg.photo.length));
}

// No generic poll API. The only destination is the existing test topic.
export async function deliverShowdownPoll({token,question,choices,closesAt,now,canDispatch,telegramFetch=fetch}){
 if(typeof token!=='string'||token.length<25||typeof question!=='string'||!question.trim()||question.length>300||
    !Array.isArray(choices)||choices.length!==2||
    choices.some(x=>typeof x!=='string'||!x.trim()||x.length>60||/[\r\n\0]/.test(x))||
    choices[0].trim().toLowerCase()===choices[1].trim().toLowerCase())throw Error('Invalid Showdown');
 if(await canDispatch()!==true)throw Error('Claim inactive');
 const seconds=Math.floor((closesAt-now())/1000);
 if(!Number.isSafeInteger(seconds)||seconds<5||seconds>360)throw Error('Invalid poll window');
 const fields={chat_id:chat,message_thread_id:topic,disable_notification:true,question,
  options:choices.map(text=>({text})),is_anonymous:true,type:'regular',allows_multiple_answers:false,open_period:seconds};
 return sendGameRequest(token,'sendPoll',{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},
  body:JSON.stringify(fields)},telegramFetch,({poll})=>poll?.type==='regular'&&poll.is_anonymous===true&&
  poll.allows_multiple_answers===false&&Array.isArray(poll.options)&&poll.options.length===2&&
  poll.options.every((option,i)=>option.text===choices[i]));
}

async function sendGameRequest(token,method,options,telegramFetch,confirmed){
 options.signal=AbortSignal.timeout(12000);
 const response=await telegramFetch('https://api.telegram.org/bot'+token+'/'+method,options);
 const data=await response.json(),msg=data?.result;
 if(!response.ok||data?.ok!==true||msg?.chat?.id!==chat||msg.message_thread_id!==topic||
    !Number.isSafeInteger(msg.message_id)||msg.message_id<1||!confirmed(msg))throw Error('Unconfirmed game post');
 return {chat:{id:chat},message_thread_id:topic,message_id:msg.message_id};
}
