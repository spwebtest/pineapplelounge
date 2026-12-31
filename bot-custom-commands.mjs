import {builtins, commandMediaPattern, identifyCommandFile, mediaTypes, reserved} from './bot-command-kit.mjs';

const menus=new Set(builtins.filter(([key])=>!['faq','lock','pass'].includes(key)).map(([key])=>'/'+key));
// Called only in the verified Test group, after independent handlers and Close.
export async function allowTestMenu(cmd,store){
  if(!menus.has(cmd)&&!/^(?:club|page|list|detail):/.test(cmd))return true;
  try{return (await store().rpc('menu',{}))?.enabled===true;}
  catch{return false;}
}

const positive=n=>Number.isSafeInteger(n)&&n>0;
const validName=s=>typeof s==='string'&&/^[a-z][a-z0-9_]{0,31}$/.test(s)&&!reserved.includes(s);
const request=/^\/([a-z][a-z0-9_]{0,31})(?:@PineappleLoungeBot)?\s*$/i;

// Only known server-side groups are eligible. General is Telegram's implicit
// topic. Never reuse the test topic number for a similarly named live topic.
export function commandScope(m,rooms){
  if(m?.chat?.type!=='supergroup'||!Number.isSafeInteger(m.chat.id)||m.chat.id>=0||
    !rooms?.test||!rooms.live||rooms.test.chat===rooms.live.chat)return;
  const environment=m.chat.id===rooms.test.chat?'test':m.chat.id===rooms.live.chat?'live':null;
  if(!environment)return;
  const group=rooms[environment];
  const thread=m.message_thread_id??(m.is_topic_message?null:1);
  if(!positive(thread))return;
  const topic=Object.entries(group.topics).find(([,id])=>id===thread)?.[0]||'other';
  if(environment==='live'&&topic!=='main')return;
  return {environment,topic,address:{chat_id:group.chat,...(thread===1?{}:{message_thread_id:thread})}};
}
export function commandStore(env,fetcher=fetch){
  const base=env('SUPABASE_URL'),key=env('SUPABASE_SERVICE_ROLE_KEY');
  if(!key||base!=='https://gbmsovbnvokdqxvihyek.supabase.co')throw Error('Unavailable');
  const headers={apikey:key,Authorization:'Bearer '+key};
  return {
    async rpc(op,p){
      const r=await fetcher(base+'/rest/v1/rpc/pine_commands_worker_v1',{
        method:'POST',signal:AbortSignal.timeout(4500),redirect:'error',
        headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({op,p})
      });
      if(!r.ok)throw Error('Command unavailable');
      return r.json();
    },
    async media(path){
      if(!commandMediaPattern.test(path))throw Error('Invalid file');
      const type=path.split('.').pop(),max=type==='mp4'?20000000:9000000;
      const r=await fetcher(base+'/storage/v1/object/authenticated/command-media/'+path,
        {headers,redirect:'error',signal:AbortSignal.timeout(16000)});
      if(!r.ok||Number(r.headers.get('content-length'))>max)throw Error('Media unavailable');
      const blob=await r.blob();
      if(!blob.size||blob.size>max||blob.type!==mediaTypes[type]||
        identifyCommandFile(new Uint8Array(await blob.slice(0,12).arrayBuffer()))!==type)throw Error('Media unavailable');
      return blob;
    }
  };
}

export function memberCommands(rows){
  if(!Array.isArray(rows))return '';
  const lines=rows.filter(r=>validName(r?.name)&&typeof r.description==='string'&&r.description.length&&
    !/[\r\n]/.test(r.description)).slice(0,25).map(r=>{
      let desc=r.description;
      if(desc.length>65)desc=Array.from(desc).slice(0,32).join('')+'…';
      return '/'+r.name+' — '+desc;
    });
  return lines.length?'Custom commands in this topic\n'+lines.join('\n'):'';
}
export async function listCommands(m,rooms,store){
  const scope=commandScope(m,rooms);
  if(!scope)return '';
  const {environment,topic}=scope;
  try{
    const r=await store().rpc('list',{environment,topic});
    return r?.ok===true?memberCommands(r.rows):'';
  }catch{return '';}
}

function validItem(item,p){
  if(!item||item.name!==p.name||item.environment!==p.environment||!positive(item.revision)||
    !item.id||item.enabled!==true||!['members','admins'].includes(item.access)||!Array.isArray(item.topics)||
    !(item.topics.includes(p.topic)||(p.environment==='test'&&item.topics.includes('any')))||
    typeof item.text!=='string'||!item.text.trim()||Array.from(item.text).length>1000||
    typeof item.url!=='string'||typeof item.media!=='string'||(item.media&&!commandMediaPattern.test(item.media)))return false;
  if(item.url){
    try{
      const u=new URL(item.url);
      if(u.protocol!=='https:'||u.username||u.password||item.url.length>512)return false;
    }catch{return false;}
  }
  return true;
}

async function sendFile(token,fields,blob,fetcher){
  const video=blob.type==='video/mp4';
  const method=video?'sendVideo':'sendPhoto';
  const data=new FormData();
  for(const [key,value] of Object.entries(fields))data.set(key,typeof value==='object'?JSON.stringify(value):String(value));
  data.set(video?'video':'photo',blob,video?'clip.mp4':blob.type==='image/png'?'artwork.png':'artwork.jpg');
  const sent=await fetcher('https://api.telegram.org/bot'+token+'/'+method,{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(28000),body:data
  });
  if(!sent.ok||(await sent.json()).ok!==true)throw Error('Media delivery uncertain');
}

export async function routeCommand(u,{verified,rooms,api,store,token,fetcher=fetch,now=Date.now()}){
  const m=u?.message;
  if(verified!==true||!positive(u?.update_id)||u.callback_query||typeof m?.text!=='string'||
    !positive(m.date)||now-m.date*1000>90000||m.date*1000-now>15000||!positive(m.message_id)||
    !positive(m.from?.id)||m.from.is_bot!==false||m.sender_chat||m.via_bot||m.forward_origin||
    m.forward_from||m.forward_from_chat||m.forward_date||m.is_automatic_forward)return false;
  const name=request.exec(m.text)?.[1]?.toLowerCase();
  if(!name)return false;
  const scope=commandScope(m,rooms);
  if(!scope)return false;
  const {environment,topic,address}=scope;
  const delivery={...address,reply_parameters:{message_id:m.message_id,allow_sending_without_reply:false},disable_notification:true};
  try{
    // Preserve the full test help menu. Live has only its explicitly enabled
    // custom member entries and stays silent when there are none.
    if(environment==='live'&&['commands','help'].includes(name)){
      const text=await listCommands(m,rooms,store);
      if(text)await api('sendMessage',{...delivery,text,link_preview_options:{is_disabled:true}});
      return true;
    }
    if(!validName(name))return false;
    const db=store(),p={name,environment,topic};
    const r=await db.rpc('read',p),item=r?.item;
    if(r?.ok!==true||!validItem(item,p))return true;
    const admin=item.access==='admins';
    if(admin){
      const member=await api('getChatMember',{chat_id:address.chat_id,user_id:m.from.id});
      if(member?.user?.id!==m.from.id||!['administrator','creator'].includes(member.status))return true;
    }
    const file=item.media?await db.media(item.media):null;
    if(item.media&&!file)return true;
    const claim=await db.rpc('claim',{...p,event:u.update_id,id:item.id,revision:item.revision,admin});
    if(claim?.ok!==true)return true;
    if(item.url)delivery.reply_markup={inline_keyboard:[[{text:'Open link',url:item.url}]]};
    if(file)await sendFile(token,{...delivery,caption:item.text},file,fetcher);
    else await api('sendMessage',{...delivery,text:item.text,link_preview_options:{is_disabled:true}});
  }catch{
    // Do not repeat an uncertain Telegram delivery, or expose request data to logs.
    console.warn('Custom command unavailable');
  }
  return true;
}
