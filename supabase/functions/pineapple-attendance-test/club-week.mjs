// The website and the test worker use the same defaults and link validation.
import '../../../weekly-event-lists.js';
import {validateBatch} from './weekly.mjs';
const {whatsOn}=globalThis.PineappleEventLists;
const error=()=>{throw Error('Regenerate and review the selected club week.')};
const sha=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
function poster(encoded){
  if(typeof encoded!=='string'||!encoded.startsWith('iVBORw0KGgo'))error();
  const raw=atob(encoded), bytes=new Uint8Array(raw.length);
  for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
  if(bytes.length<45||bytes.length>5000000)error();
  const view=new DataView(bytes.buffer);
  const w=view.getUint32(16),h=view.getUint32(20);
  if(view.getUint32(12)!==0x49484452||w!==1080||!h||w+h>10000||Math.max(w/h,h/w)>20||
     view.getUint32(bytes.length-8)!==0x49454e44)error();
  return bytes;
}
export function validWeek(d){
  return typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d)&&
    new Date(d+'T12:00Z').getUTCDay()===1&&new Date(d+'T12:00Z').toISOString().slice(0,10)===d;
}
export async function prepareBooking(b,review,identify){
  const {week,topic,version,ref,images}=b;
  if(!Object.hasOwn(whatsOn.clubNames,topic)||!validWeek(week)||review.range_start!==week||review.clock_active!==true)error();
  const card=review.clubs.find(c=>c.topic===topic);
  if(!card||card.blocked||card.version!==version||!version)error();
  const existing=card.booking;
  if(existing){
    if(!ref||existing.ref!==ref||existing.attached||existing.status!=='queued'||b.local_time!==null||
       Date.parse(existing.due)<Date.now()+120000)error();
  }else if(ref!==null||typeof b.local_time!=='string')error();
  const last=new Date(Date.parse(week+'T12:00Z')+6*86400000).toISOString().slice(0,10);
  const events=card.events.filter(e=>e.event_date>=week&&e.event_date<=last).map(e=>({
    source:e.category==='Community Socials'?'socials':'clubs',id:e.id,date:e.event_date,title:e.title,
    time:e.event_time||'',club:e.club||'',association:e.category==='Community Socials'?e.associated_club||'':''
  }));
  if(new Set(events.map(e=>e.id)).size!==events.length)error();
  const checked=validateBatch({week,items:[{topic,events,poll:existing?existing.poll:b.poll}],local_time:b.local_time});
  const item=await identify(checked.items[0]);
  if(!Array.isArray(images)||!images.length||images.length!==Math.ceil(card.events.length/10)||
    images.length>6||images.reduce((sum,p)=>sum+p.length,0)>6250000)error();
  const links=whatsOn.clubLinks(topic,review.links);
  const announcement=links.map(l=>l.label+'\n'+l.url).join('\n\n');
  // Match the separate calendar sender's reservation exactly, including image order.
  const hashes=await Promise.all(images.map(image=>sha(poster(image))));
  const fingerprint=await sha(new TextEncoder().encode(JSON.stringify([topic,announcement,hashes])));
  item.clubPack={version,images,links,fingerprint};
  return {topic,week,ref,version,scheduled_at:checked.scheduled_at,item};
}

function linkBody(links){
  let text='[TEST] ';
  const entities=[];
  for(const {label,url} of links){
    if(entities.length)text+='\n';
    entities.push({type:'text_link',url,offset:text.length,length:label.length});
    text+=label;
  }
  const body=new FormData();
  body.set('text',text);
  body.set('entities',JSON.stringify(entities));
  body.set('link_preview_options',JSON.stringify({is_disabled:true}));
  return body;
}

// Only used for a claimed, explicitly reviewed job. Preserve confirmed poll
// and calendar receipts separately. Never replay a partial delivery automatically.
export async function deliverClub(job,ctx){
  const {topic,clubPack:pack}=job.item;
  const {url,headers,token,chat,topics,clubRpc,publish}=ctx;
  const held={status:'held'}, uncertain={status:'uncertain'};
  if(!Object.hasOwn(whatsOn.clubNames,topic)||!Object.hasOwn(topics,topic)||
     !pack?.version||!Array.isArray(pack.images)||!pack.images.length||pack.images.length>6||
     !Array.isArray(pack.links)||pack.links.length!==2||!/^[a-f0-9]{64}$/.test(pack.fingerprint))return held;
  const verify=()=>clubRpc('check',{id:job.id,topic,week:job.week,version:pack.version});
  if((await verify())?.status!=='current')return held;
  const photos=pack.images.map(poster);
  const path=url+'/rest/v1/calendar_test_deliveries';
  const ids=[];
  const history=async(method,body)=>{
    const target=method==='POST'?path:path+'?fingerprint=eq.'+pack.fingerprint+'&status=eq.sending';
    const r=await fetch(target,{method,headers:{...headers,Prefer:'return=representation'},body:JSON.stringify(body),
      redirect:'error',signal:AbortSignal.timeout(6500)});
    if(!r.ok)throw Error('Calendar reservation unavailable');
    const rows=await r.json();
    if(!Array.isArray(rows)||rows.length!==1||rows[0].fingerprint!==pack.fingerprint||
       rows[0].status!==body.status||rows[0].topic!==topic||
       (method==='PATCH'&&JSON.stringify(rows[0].message_ids)!==JSON.stringify(ids)))throw Error('Receipt not recorded');
  };
  const record=status=>history('PATCH',{status,message_ids:ids,updated_at:new Date().toISOString()});
  let started=false,finished=false,pollReceipt=null;
  async function send(method,body){
    body.set('chat_id',chat);body.set('message_thread_id',String(topics[topic]));
    const r=await fetch('https://api.telegram.org/bot'+token+'/'+method,{
      method:'POST',body,redirect:'error',signal:AbortSignal.timeout(12000)});
    const data=await r.json(),m=data?.result;
    if(!r.ok||data?.ok!==true||String(m?.chat?.id)!==chat||m.message_thread_id!==topics[topic]||
       !Number.isSafeInteger(m.message_id)||m.message_id<=0||ids.includes(m.message_id)||m.message_id===pollReceipt?.message_id)throw Error('Unconfirmed post');
    ids.push(m.message_id);
    if(method==='sendPhoto'){
      if(!m.photo?.length)throw Error('Unconfirmed photo');
    }else{
      const expected=JSON.parse(body.get('entities'));
      if(m.text!==body.get('text')||!expected.every(e=>m.entities?.some(s=>s.type==='text_link'&&
        s.offset===e.offset&&s.length===e.length&&new URL(s.url).href===new URL(e.url).href)))
        throw Error('Unconfirmed links');
    }
    await record(method==='sendPhoto'?'sending':'sent');
  }
  try{
    await history('POST',{fingerprint:pack.fingerprint,topic,status:'sending'});
    started=true;
    for(const bytes of photos){
      const body=new FormData();
      body.set('photo',new Blob([bytes],{type:'image/png'}),'whatson.png');
      body.set('caption','[TEST] What’s On · '+whatsOn.clubNames[topic]);
      await send('sendPhoto',body);
    }
    // Attendance is independent of the information link. Once the opening
    // artwork is confirmed, send and verify the named poll before the links.
    // A late link/receipt failure must never discard a confirmed poll or
    // stop other clubs in the batch; preserve the separate calendar review.
    if((await verify())?.status!=='current')throw Error('Booking changed after artwork');
    const checked=validateBatch({week:job.week,items:[job.item]});
    const result=await publish(checked.items[0]);
    if(result.status!=='sent'){
      try{await record('uncertain')}catch{}
      return result;
    }
    if(ids.includes(result.message_id))throw Error('Reused message receipt');
    pollReceipt=result;
    if((await verify())?.status!=='current')throw Error('Booking changed after poll');
    await send('sendMessage',linkBody(pack.links));
    finished=true;
    return pollReceipt;
  }catch{
    if(started&&!finished)try{await record('uncertain')}catch{}
    return pollReceipt||uncertain;
  }
}
