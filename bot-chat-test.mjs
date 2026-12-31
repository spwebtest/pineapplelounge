// The verified webhook supplies the fixed test room and Telegram API. This module
// never derives a destination from a message or sends a transcript to the RPC.
import {dailyVoice,decide,library,pickVoice,voices} from './bot-personality.mjs';
import {conversationAllowed,conversationFor} from './pineapple-conversation.mjs';
const tag='@pineappleloungebot';
const positive=n=>Number.isSafeInteger(n)&&n>0;

export function addressed(m,botId){
  if(!positive(botId)||!positive(m?.from?.id)||m.from.is_bot!==false||m.sender_chat||m.via_bot||
    m.forward_origin||m.forward_from||m.forward_from_chat||m.is_automatic_forward||m.forward_date||
    typeof m.text!=='string'||m.text.length>500||!m.text.trim()||/^\s*\//.test(m.text))return;
  const entities=Array.isArray(m.entities)?m.entities:[];
  if(entities.some(e=>e.type==='bot_command'))return;
  const parent=m.reply_to_message;
  const reply=parent?.from?.id===botId&&parent.from.is_bot===true&&parent.chat?.id===m.chat.id&&
    !parent.forum_topic_created&&!parent.forward_origin&&parent.message_id!==m.message_thread_id;
  let mention=false,text=m.text;
  // Telegram offsets and JS String.slice both count UTF-16 code units.
  for(const e of entities.filter(e=>e.type==='mention').sort((a,b)=>b.offset-a.offset)){
    if(!Number.isInteger(e.offset)||e.offset<0||e.length!==tag.length||
      m.text.slice(e.offset,e.offset+e.length).toLowerCase()!==tag)continue;
    mention=true;
    text=text.slice(0,e.offset)+' '+text.slice(e.offset+e.length);
  }
  if(!mention&&!reply)return;
  text=text.trim();
  if(/^\//.test(text))return;
  return {via:reply?'reply':'mention',text:text||'Hello'};
}

export function chatRpc(env,fetcher=fetch){
  const base=env('SUPABASE_URL'),key=env('SUPABASE_SERVICE_ROLE_KEY');
  if(!key||base!=='https://gbmsovbnvokdqxvihyek.supabase.co')throw Error('Chat unavailable');
  return async(op,p={})=>{
    const r=await fetcher(base+'/rest/v1/rpc/pine_test_chat_worker_v1',{
      method:'POST',signal:AbortSignal.timeout(3500),redirect:'error',
      headers:{'Content-Type':'application/json',apikey:key,Authorization:'Bearer '+key},
      body:JSON.stringify({op,p})
    });
    if(!r.ok)throw Error('Chat unavailable');
    return r.json();
  };
}
async function digest(secret,value){
  const encode=s=>new TextEncoder().encode(s);
  const key=await crypto.subtle.importKey('raw',encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const bytes=await crypto.subtle.sign('HMAC',key,encode(value));
  return Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');
}
const topics=new Set(['joke','patter','day','work','weekend','general','hello','thanks','bold','tease','slow','crown','callback']);
const chatTypes=new Set(['joke','patter','day','work','weekend','general','hello','thanks','bold','tease','slow']);
function eligible(m,turn,choice,previous){
  // Telegram can attach the topic's creation message to a top-level mention.
  const root=m.reply_to_message?.forum_topic_created&&m.reply_to_message.message_id===m.message_thread_id;
  if(!chatTypes.has(choice.key)||['listen','boundary','admin'].includes(previous)||
    m.quote||m.external_reply||m.reply_to_story||m.checklist||m.business_connection_id||
    m.reply_to_message&&!root&&turn.via!=='reply')return false;
  if((m.entities||[]).some(e=>!['mention','bold','italic','underline','strikethrough','spoiler','custom_emoji'].includes(e.type)))return false;
  return conversationAllowed(turn.text);
}
export async function routeTestChat(update,{verified,room,botId,secret,store,api,env,fetcher,now=Date.now()}){
  const m=update?.message;
  if(verified!==true||!secret||room?.locked!==false||!positive(room.thread)||m?.chat?.type!=='supergroup'||
    m.chat.id!==room.chat||m.message_thread_id!==room.thread||!positive(update.update_id)||
    !positive(m.message_id)||!positive(m.date)||now-m.date*1000>90000||m.date*1000-now>15000)return false;
  const turn=addressed(m,botId);
  if(!turn)return false;
  // Read-only previews are never used as delivery requests. Stop requests stay silent.
  if(!decide(turn).lines.length)return true;
  try{
    const actor=await digest(secret,'pine-test-chat/'+Math.floor(now/3600000)+'/'+m.from.id);
    const signature=line=>digest(secret,'pine-test-chat-reply/'+actor+'/'+line);
    const event=update.update_id,rpc=store(),date=new Date(now);
    const result=await rpc('read',{event,actor,daily:dailyVoice(date)});
    const options=result?.chat;
    if(result?.ok!==true||options?.enabled!==true||!positive(options.revision))return true;
    const voice=pickVoice(options,date);
    const custom=options.useLibrary===true?library(result.custom):{};
    const lastJoke=!result.tag&&['joke','patter'].includes(result.previous)&&Number.isInteger(result.line)?result.line:undefined;
    const choice=decide({...turn,options,now:date,previous:result.previous,previousJoke:lastJoke,custom});
    if(!choice.lines.length)return true;
    const mood=['scott','boundary','listen','admin'].includes(choice.key)?choice.key:'other';
    const topic=topics.has(choice.key)?choice.key:null;
    const size=choice.lines.length;
    let index=event%size;
    if(choice.key==='joke'&&lastJoke!==undefined)index=(lastJoke+1)%size;
    else if(choice.key===result.previous&&index===result.line)index=(index+1)%size;
    const line=choice.key==='patter'?lastJoke:topic?index:undefined;
    let text=choice.key==='help'?'Try /commands for help, /topics to find a post or /rules for the group rules.':
      choice.lines[index];
    // Explicit custom replies, admin concerns and help never need a model.
    const edited=custom[voice]?.[choice.key];
    const override=edited&&JSON.stringify(edited)!==JSON.stringify(voices[voice][choice.key]);
    const generate=options.ai_remaining>0&&!override&&eligible(m,turn,choice,result.previous)?
      conversationFor(env,m.from.id,fetcher):null;
    const ticket={event,actor,revision:options.revision};
    const claim=await rpc('claim',{...ticket,mood,topic,line,wantAI:!!generate});
    if(claim?.ok!==true)return true;
    if(generate&&claim.ai===true){
      // Only the bot's own most recent model reply to this same tester can be
      // used as context. Never copy a quoted member, a welcome or a transcript.
      const parent=turn.via==='reply'&&m.reply_to_message?.text;
      const previousReply=typeof parent==='string'&&parent.length<=350&&result.tag&&
        await signature(parent)===result.tag?parent:undefined;
      const generated=await generate({text:turn.text,previousReply,voice,level:options.level,
        match:options.match,jokes:options.jokes});
      if(generated)text=generated;
      const confirm=await rpc('confirm',{...ticket,tag:generated?await signature(generated):null});
      if(confirm?.ok!==true)return true;
    }
    await api('sendMessage',{chat_id:room.chat,message_thread_id:room.thread,
      reply_parameters:{message_id:m.message_id,allow_sending_without_reply:false},
      text,disable_notification:true,link_preview_options:{is_disabled:true}});
  }catch{
    // A timeout may follow a successful send. Never retry a conversational reply.
    console.warn('Test chat reply unavailable');
  }
  return true;
}

export function memberGuide(cmd,status){
  const chat=status?.enabled===true?'Tag @PineappleLoungeBot or reply directly to it in Main Chat for a bit of banter.':
    status?.enabled===false?'Chat replies are off.':'Chat reply status unavailable.';
  const faq=status?.faqEnabled===true?'/faq — Group FAQ in Pineapple Games only':
    status?.faqEnabled===false?'The group FAQ is off.':'/faq — Pineapple Games only, when enabled';
  if(cmd==='/topics')return [
    '🍍 WHERE TO FIND POSTS · TEST GROUP','',
    'Main Chat — Welcomes and the Daily Pineapple. '+chat,
    'Daily Themes — The day’s photo prompt.',
    'Pineapple Games — Morning Glory, Scotty’s Quickie, game announcements, lobbies, rounds and Showdown.',
    'Game polls — Standalone polls, quizzes and their results.',
    'CJ’s, Afterdark, Ecclesia and Independent socials — Look in the matching topic for event posts and attendance polls.',
    '',faq,'/commands — What you can ask me'
  ].join('\n');
  return [
    '🍍 MEMBER COMMANDS · TEST GROUP','',
    '/topics — Where posts go','/menu — Main menu, also /start or /heypineapple',
    '/rules — Group rules','/links — Useful links','/forms — Community forms',faq,'',
    '/events — Events menu','/schedule — Upcoming events','/weekend — This weekend',
    '/nextweekend — Next weekend','/clubs — Browse by club','/clubwebsites — Club websites','',
    'Playing Lock In? Open the round link and send your answer privately. Use /lock followed by your answer or /pass to skip. Keep answers out of the group.',
    '',chat,'/help or /commands — Show this list again'
  ].join('\n');
}
