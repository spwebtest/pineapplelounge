// Only the supplied booking callback can write. Building previews is entirely local.
const day = 86_400_000;
const date = iso => new Date(iso+'T12:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'Europe/London'});
const stamp = iso => new Date(iso).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/London'})+' UK';
const london = new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
function ukMinute(ms){
  const p=Object.fromEntries(london.formatToParts(ms).map(x=>[x.type,x.value]));
  return p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute;
}
function instant(local){
  const utc=Date.parse(local+'Z');
  const matches=[utc-3600000,utc].filter(t=>Number.isFinite(t)&&ukMinute(t)===local);
  return matches.length===1?matches[0]:NaN;
}
function timingIssue(week,rows,local,booking){
  const at=booking?Date.parse(booking.due):instant(local);
  if(!Number.isFinite(at))return 'Choose a valid UK time outside a clock change.';
  if(at<Date.now()+120000)return booking?'This booking is due within two minutes or has passed. Check recent batches.':'Choose a time at least two minutes from now.';
  if(!booking&&(at>Date.now()+56*day||local.slice(0,10)<new Date(Date.parse(week+'T12:00Z')-7*day).toISOString().slice(0,10)))
    return 'Choose a time within eight weeks and no earlier than the Monday before this week.';
  const when=ukMinute(at);
  for(const row of rows){
    const time=String(row.event_time||'').trim();
    if(row.event_date<when.slice(0,10)||(row.event_date===when.slice(0,10)&&/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(time)&&when.slice(11)>=time.slice(0,5)))
      return 'The booking must be before the first event. Check the UK time.';
  }
  return '';
}
function node(tag,text,cls){
  const el=document.createElement(tag);
  if(text)el.textContent=text;
  if(cls)el.className=cls;
  return el;
}
function field(title,control){
  const label=node('label',title);
  label.append(control);
  return label;
}
function posterData(file){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>typeof reader.result==='string'&&reader.result.startsWith('data:image/png;base64,')?
      resolve(reader.result.slice('data:image/png;base64,'.length)):reject(Error('Invalid poster'));
    reader.onerror=reader.onabort=()=>reject(Error('Poster unavailable'));
    reader.readAsDataURL(file);
  });
}
export function draft(rows,name,week,last,formatQuestion){
  const first=rows[0],single=rows.length===1;
  const pair=rows.length===2&&rows[0].event_date===rows[1].event_date&&
    rows.some(r=>r.category==='Club Events')&&rows.some(r=>r.category==='Community Socials'&&/pre[ -]?drinks/i.test(r.title));
  const question=pair?'Who’s going to '+rows.map(r=>r.title).join(' + ')+'? · '+date(first.event_date):
    single?['Who’s going to '+first.title+'?',date(first.event_date),first.club,first.event_time].filter(Boolean).join(' · '):
    'Who’s joining us at '+name+' this week? · '+date(week)+' – '+date(last);
  const key=r=>r.event_date+' '+String(r.title).trim().toLowerCase();
  let ambiguous=false;
  const labels=rows.map(r=>{
    const repeated=rows.some(other=>other!==r&&key(other)===key(r));
    const time=repeated?String(r.event_time||'').replace(/^(\d\d:\d\d):00$/,'$1'):'';
    if(repeated&&!time)ambiguous=true;
    return [date(r.event_date),r.title,time].filter(Boolean).join(' · ');
  });
  if(new Set(labels.map(s=>s.toLowerCase())).size!==labels.length)ambiguous=true;
  const options=pair?['Pre-drinks only','Club only','Both','Still deciding','Can’t make it']:
    single?['I’m going!','We’re going!','Still deciding','Hoping to book','Can’t make it']:
    [...labels,'Still deciding','None of these'];
  return {poll:{question:formatQuestion(question),options,multiple_answers:!single&&!pair,anonymous:false},ambiguous};
}
function valid(poll){
  const {question,options}=poll;
  return typeof question==='string'&&question.trim()&&question.length<=290&&Array.isArray(options)&&
    options.length>=2&&options.length<=12&&options.every(v=>typeof v==='string'&&v.trim()&&v.length<=100)&&
    new Set(options.map(v=>v.trim().toLowerCase())).size===options.length&&poll.anonymous===false&&typeof poll.multiple_answers==='boolean';
}
const visibility='Anyone who can see the poll in Telegram can see each voter’s name and choices.';

export async function showClubWeek({root,week,data,request,current,refresh,formatQuestion=q=>q}){
  if(!current())return;
  const {whatsOn,fromSnapshot,images}=globalThis.PineappleEventLists;
  const monday=Date.parse(week+'T12:00Z');
  if(!Number.isFinite(monday)||new Date(monday).getUTCDay()!==1||data.range_start!==week||!Array.isArray(data.clubs))
    throw Error('Check the selected week and load the club previews again.');
  const last=new Date(monday+6*day).toISOString().slice(0,10);
  root.replaceChildren();
  root.append(node('p',date(week)+' – '+date(last)+' · Test group only','cw-week'));
  for(const [topic,name] of Object.entries(whatsOn.clubNames)){
    if(!current())return;
    const card=node('article','','cw-card');
    card.dataset.topic=topic;
    const active=()=>current()&&root.contains(card);
    const title=node('h3',name);
    card.append(title);
    root.append(card);
    const club=data.clubs.find(item=>item.topic===topic);
    if(!club||!Array.isArray(club.events)){
      card.append(node('p','Calendar unavailable for this club. Refresh the preview.','cw-skipped'));continue;
    }
    const {events,booking,version}=club;
    const rows=events.filter(e=>e.event_date>=week&&e.event_date<=last)
      .sort((a,b)=>a.event_date.localeCompare(b.event_date)||String(a.event_time||'').localeCompare(String(b.event_time||'')));
    if(!rows.length){
      card.append(node('p','Skipped · No events this week. No club post or poll to book.','cw-skipped'));continue;
    }
    const posterBox=node('div','','cw-posters');
    const links=node('div','','cw-links');
    let files;
    try{
      // Old social records may carry a club display name. Keep the original
      // reference intact for the booking check and normalise just the artwork.
      const artwork=events.map(row=>row.category==='Community Socials'?{
        ...row,associated_club:String(row.associated_club||'').trim().toLowerCase().replace(/^cj['’]s$/,'cjs')
      }:row);
      const {packs,unassigned}=fromSnapshot({events:artwork,range_start:data.range_start,range_end:data.range_end},data.links);
      const pack=packs.find(item=>item.topic===topic);
      if(unassigned||!pack||pack.rows.length!==events.length)throw Error('Calendar mismatch');
      card.append(node('h4','1 · What’s On'),node('small',pack.range+' · '+pack.rows.length+(pack.rows.length===1?' event':' events')),posterBox);
      files=await images(pack);
      if(!active())return;
      if(!files.length||files.length>6||files.some(f=>f.size>5000000||f.type!=='image/png'))throw Error('Poster size');
      const encoded=await Promise.all(files.map(posterData));
      if(!active())return;
      if(encoded.reduce((n,image)=>n+image.length,0)>6250000)throw Error('Poster size');
      for(const [index,value] of encoded.entries()){
        const img=node('img');
        img.src='data:image/png;base64,'+value;
        img.alt=name+' · What’s On · '+pack.range+' · Page '+(index+1)+' of '+encoded.length;
        posterBox.append(img);
      }
      files=encoded;
      for(const {label,url} of whatsOn.clubLinks(topic,data.links)){
        const link=node('a',label);
        link.href=url;link.target='_blank';link.rel='noopener noreferrer';
        links.append(link);
      }
      card.append(node('h4','2 · Useful links'),links);
    }catch{
      if(!active())return;
      card.append(node('p','Check the monthly listings, poster size and saved links. Booking is unavailable for this club.','cw-skipped'));continue;
    }

    card.append(node('h4','3 · Who’s Going?'));
    if(rows.length>10){
      card.append(node('p','More than ten events this week. Review separate polls in Weekly attendance.','cw-skipped'));continue;
    }
    const {poll,ambiguous}=booking?{poll:booking.poll,ambiguous:false}:draft(rows,name,week,last,formatQuestion);
    if(!poll||!Array.isArray(poll.options)||typeof poll.question!=='string'){
      card.append(node('p','Poll details unavailable. Check the saved booking before continuing.','cw-skipped'));continue;
    }
    const q=node('textarea','','cw-question'),a=node('textarea','','cw-options');
    q.value=poll.question;q.maxLength=290;q.rows=3;
    a.value=poll.options.join('\n');a.rows=Math.min(20,poll.options.reduce((n,x)=>n+Math.max(1,Math.ceil(String(x).length/30)),1));
    q.readOnly=a.readOnly=!!booking;
    card.append(field('Poll question',q),field(booking?'Saved answers':'Answers · One per line',a),
      node('small',(poll.multiple_answers?'Multiple answers':'One answer')+' · Stays open. '+visibility));
    const approval=node('input','','cw-approve'),time=node('input','','cw-time');
    approval.type='checkbox';approval.checked=false;
    time.type='datetime-local';time.value=week+'T09:00';
    const submit=node('button',booking?'Add poster and links only':'Schedule all three · TEST','cw-book');
    submit.type='button';submit.disabled=true;
    const result=node('p','','cw-result');result.setAttribute('role','status');
    const controls=node('div','','cw-controls');
    if(booking){
      const due=Number.isFinite(Date.parse(booking.due))?stamp(booking.due):'Time unavailable';
      controls.append(node('strong','Existing poll · '+due));
      if(booking.status==='queued'&&!booking.attached)
        controls.append(node('small','The poll and its time stay unchanged. The poster and links will go first. No second poll will be created.'));
    }else controls.append(field('Schedule for (UK time)',time));
    const consent=node('label','','cw-consent');
    consent.append(approval,node('span',booking?'Approve the poster and links for this existing test poll.':'Approve this poster, both links and the poll for the test group.'));
    controls.append(consent,submit,result);card.append(controls);
    const blocked=booking?.attached?'The poster and links are already attached to this booking.':
      booking&&booking.status!=='queued'?'This poll is no longer queued. Check the recent batches.':
      club.blocked?'This week needs review. Check the existing poll bookings before continuing.':
      data.clock_active!==true?'Scheduling is paused or unavailable.':
      ambiguous?'Two events have the same date and title. Give them distinct times or titles in the calendar.':
      booking&&!booking.ref?'Booking details unavailable. Refresh the preview.':'';
    let attempted=false;
    const readPoll=()=>booking?poll:{question:q.value.trim(),options:a.value.split('\n').map(v=>v.trim()).filter(Boolean),multiple_answers:poll.multiple_answers,anonymous:false};
    function update(){
      if(attempted||!active())return;
      const issue=blocked||(!valid(readPoll())?'Check the question (up to 290 characters) and 2–12 distinct answers (up to 100 characters each).':'')||
        timingIssue(week,rows,time.value,booking);
      approval.disabled=!!issue;
      submit.disabled=!!issue||!approval.checked;
      result.textContent=issue;
      result.classList.toggle('cw-warning',!!issue);
    }
    const changed=()=>{approval.checked=false;update()};
    for(const field of [q,a,time]){
      field.disabled=!!blocked&&!booking;
      field.addEventListener('input',changed);
      field.addEventListener('change',changed);
    }
    approval.onchange=update;
    update();
    submit.onclick=async()=>{
      if(attempted||!active())return;
      update();
      if(submit.disabled)return;
      const when=booking?stamp(booking.due):stamp(instant(time.value));
      const action=booking?'Add only the poster and links before the existing poll':'Schedule the poster, links and poll';
      if(!confirm(action+' in '+name+' TEST for '+when+'?\n\n'+visibility))return;
      if(!active()||attempted)return;
      update();
      if(submit.disabled)return;
      const payload={topic,week,version,ref:booking?.ref||null,poll:readPoll(),local_time:booking?null:time.value,images:files};
      attempted=true;
      for(const control of [submit,approval,q,a,time])control.disabled=true;
      result.textContent='Checking this booking…';
      try{
        const reply=await request('book_club_week',payload);
        if(!active())return;
        if(reply?.status!==(booking?'attached':'queued')||!Number.isFinite(Date.parse(reply.scheduled_at)))throw Error('Unknown booking');
        result.textContent=(booking?'Poster and links added to the existing poll':'All three scheduled')+' · '+stamp(reply.scheduled_at)+'.';
        submit.textContent=booking?'Added to existing poll':'Scheduled for TEST';
      }catch{
        if(active()){
          result.classList.add('cw-warning');
          result.textContent='Booking unconfirmed. Check Upcoming & recent batches and the test topic before trying again.';
        }
        return;
      }
      try{await refresh()}catch{if(active())result.textContent+=' Refresh the batch list to check its status.'}
    };
  }
}
