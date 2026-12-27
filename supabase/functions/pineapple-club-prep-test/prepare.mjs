// Shared layout, question wording, time, link, event and PNG checks. The
// preparer can return a future reservation. It never calls a delivery method.
import {prepareBooking,validWeek} from '../pineapple-attendance-test/club-week.mjs';
import {validateBatch} from '../pineapple-attendance-test/weekly.mjs';
import {formatLine} from '../../../bot-message-text.mjs';
import {draft} from '../../../club-preview.mjs';
import {makeCanvas} from './poster.mjs';
const {whatsOn,fromSnapshot,images}=globalThis.PineappleEventLists;
const london=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});

// Same receipt key as the existing named-poll sender, including older polls.
async function identify(item){
  const p=item.poll;
  const key=JSON.stringify([item.topic,'[TEST] '+p.question,p.options,p.multiple_answers,false]);
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key));
  return {...item,fingerprint:Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('')};
}

function nine(week,due){
  const parts=Object.fromEntries(london.formatToParts(Date.parse(due)).map(x=>[x.type,x.value]));
  return [parts.year,parts.month,parts.day].join('-')===week && parts.hour==='09' && parts.minute==='00';
}
async function encode(file){
  const bytes=new Uint8Array(await file.arrayBuffer());
  let binary='';
  for(let at=0;at<bytes.length;at+=16384)binary+=String.fromCharCode(...bytes.subarray(at,at+16384));
  return btoa(binary);
}

export async function buildClub(review,topic){
  const week=review.range_start;
  const card=review.clubs?.find(c=>c.topic===topic);
  if(!validWeek(week)||!Object.hasOwn(whatsOn.clubNames,topic)||!card||review.status!=='ok'||
     review.clock_active!==true||!Array.isArray(card.events))return {status:'review'};
  const {events,version,booking}=card;
  if(booking?.attached)return {status:'existing'};
  if(booking&&(booking.status!=='queued'||!nine(week,booking.due)))return {status:'manual'};
  const last=new Date(Date.parse(week+'T12:00Z')+6*86400000).toISOString().slice(0,10);
  const rows=events.filter(e=>e.event_date>=week&&e.event_date<=last)
    .sort((a,b)=>a.event_date.localeCompare(b.event_date)||String(a.event_time||'').localeCompare(String(b.event_time||'')));
  if(!rows.length)return {status:booking?'review':'skipped'};
  if(card.blocked||rows.length>10||events.length>60||events.some(e=>!e.title?.trim()||
    e.title.length>512||/^(cancelled)$/i.test(String(e.availability||'').trim())||
    (e.approval_status&&e.approval_status!=='Approved')))return {status:'review'};
  const {poll,ambiguous}=booking?{poll:booking.poll}:draft(rows,whatsOn.clubNames[topic],week,last,
    question=>formatLine({attendance:review.wording},'attendance',{question},290));
  if(ambiguous)return {status:'review'};
  const {packs,unassigned}=fromSnapshot({events,range_start:week,range_end:review.range_end},review.links);
  const pack=packs.find(p=>p.topic===topic);
  if(unassigned||pack.rows.length!==events.length||
     pack.rows.some(r=>r.date===week&&r.minute<=540))return {status:'review'};
  const files=await images(pack,makeCanvas);
  const input={topic,week,version,ref:booking?.ref??null,poll,
    local_time:booking?null:week+'T09:00',images:await Promise.all(files.map(encode))};
  const reservation=await prepareBooking(input,review,identify);
  // Attachments must pass the same future-start check as a new timed poll.
  if(booking)validateBatch({week,items:[reservation.item],local_time:week+'T09:00'});
  return {status:'ready',reservation};
}
