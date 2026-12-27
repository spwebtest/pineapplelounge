// Shared by the four TEST previews and the offline browser renderer.
// No session access, network requests, approvals or posting here.
(() => {
  'use strict';
  const groups = [
    {topic:'cjs', label:"CJ's", colour:'#ed83ae', requirement:'booking', payment:'Cash only'},
    {topic:'afterdark', label:'Afterdark', colour:'#b898ea', payment:'Card accepted, cash preferred'},
    {topic:'ecclesia', label:'Ecclesia', colour:'#8dd6ed', requirement:'ticket', payment:'Pay online'},
    {topic:'socials', label:'Independent socials', colour:'#f4cb55'}
  ];
  const clubs = groups.filter(g=>g.topic!=='socials');
  const independent = new Set([...clubs.map(g=>g.label),'Pineapple & Independent','Pineapple','Independent']);
  const guidance = {door:'Pay on arrival', ticket:'Advance tickets required', booking:'Advance booking required', free:'Free entry'};
  const clean = value => String(value ?? '').replace(/\s+/gu,' ').trim();
  const day = iso => new Date(iso+'T12:00:00Z');
  const isoDate = date => date.toISOString().slice(0,10);
  const validDate = date => typeof date==='string' && /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    Number.isFinite(+day(date)) && isoDate(day(date))===date;
  const dateText = (date,opts) => day(date).toLocaleDateString('en-GB',{...opts,timeZone:'Europe/London'});
  const fullDate = date => dateText(date,{day:'numeric',month:'short',year:'numeric'});
  const previous = end => isoDate(new Date(+day(end)-86400000));

  // Keep the existing rolling month with an exclusive upper bound.
  function monthAhead(now = new Date()){
    const start = now.toLocaleDateString('en-GB',{timeZone:'Europe/London'}).split('/').reverse().join('-');
    const d = day(start), n = d.getUTCDate();
    d.setUTCMonth(d.getUTCMonth()+1,1);
    const last = new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();
    d.setUTCDate(Math.min(n,last));
    return {start,end:isoDate(d)};
  }

  function startMinute(time){
    const t = time.toLowerCase();
    if(t==='all day')return -1;
    if(t==='noon'||t==='midday')return 720;
    if(t==='midnight')return 0;
    const m = t.match(/^(?:from\s+)?(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?(?!\d)/);
    if(!m)return 1441;
    let hour = Number(m[1]);
    const minute = Number(m[2]||0);
    const ap = m[3] || (hour<=12 && t.match(/^[\d:.]+\s*[-–—]\s*\d{1,2}(?:[:.]\d{2})?\s*(am|pm)/)?.[1]);
    if(ap){
      if(hour<1 || hour>12)return 1441;
      hour = hour%12 + (ap==='pm'?12:0);
    }
    return hour<24 && minute<60 ? hour*60+minute : 1441;
  }

  // Only these public listing fields go to the caption and artwork.
  function entry(event,group){
    const social = event.category==='Community Socials';
    const date = event.date;
    const time = clean(event.time).replace(/^(\d\d:\d\d):00$/,'$1') || 'Time TBC';
    const requested = event.bookingRequirement;
    const rule = requested && requested!=='unknown' ? requested : !social && group.requirement;
    const availability = clean(event.availability);
    const booking = [Object.hasOwn(guidance,rule) && guidance[rule],clean(event.ticketPrice),
      availability && !/^unknown$/i.test(availability) && availability].filter(Boolean).join(' · ');
    const type = social ? 'Social' : event.eventType==='class' ? 'Class / workshop' : 'Club night';
    return {
      date, time, type, title:clean(event.title)||'Title TBC', booking,
      payment:!social && rule!=='free' ? group.payment : '',
      when:dateText(date,{weekday:'short',day:'numeric',month:'short'}), minute:startMinute(time)
    };
  }

  // The shared Pineapple line and one independent pair of fields per club.
  // The editable draft also works as plain text when copied outside Telegram.
  const clubNames = Object.freeze({cjs:'CJ’s',afterdark:'Afterdark',ecclesia:'Ecclesia'});
  const standard = Object.freeze({
    pineLabel:'🍍 See what else is happening at The Pineapple Lounge',
    pineUrl:'https://thepineapplelounge.co.uk/schedule.html?tab=clubs',
    cjsLabel:'🌐 Visit CJ’s website for bookings and information',
    cjsUrl:'https://cjsatthetownhouse.com/',
    afterdarkLabel:'🌐 Visit Afterdark’s website for bookings and information',
    afterdarkUrl:'https://www.afterdarkedinburgh.co.uk/',
    ecclesiaLabel:'🌐 Visit Ecclesia’s website for bookings and information',
    ecclesiaUrl:'https://www.ecclesiaglasgow.com/'
  });
  function values(settings){
    return Object.fromEntries(Object.entries(standard).map(([key,original])=>
      [key,typeof settings?.[key]==='string'?settings[key].trim():original]));
  }
  function overrides(settings){
    return Object.fromEntries(Object.entries(values(settings)).filter(([k,v])=>standard[k]!==v));
  }
  function issue(settings){
    for(const [key,value] of Object.entries(values(settings))){
      const topic = key.replace(/(Label|Url)$/,'');
      const who = clubNames[topic]||'Pineapple';
      const plain = value && !/[\u0000-\u001f\u007f\u2028-\u202e\u2066-\u2069]/u.test(value);
      if(key.endsWith('Label')){
        if(!plain || !/[^\p{Cf}\s]/u.test(value) || value.length>150)
          return {key,topic,message:'Enter one line of link text for '+who+' (up to 150 characters).'};
      }else{
        let url;
        try{url=new URL(value)}catch{}
        if(!plain || !/^https:\/\/[^/]/i.test(value) || /[\s\\<>"]/.test(value) || value.length>512 ||
           !url || url.username || url.password || !url.hostname.includes('.'))
          return {key,topic,message:'Enter a full https:// website address for '+who+' without spaces or sign-in details.'};
      }
    }
  }
  function clubLinks(topic,settings){
    if(!Object.hasOwn(clubNames,topic))throw Error('Choose a club.');
    const invalid=issue(settings);
    if(invalid)throw Error(invalid.message);
    const v=values(settings);
    return ['pine',topic].map(id=>({label:v[id+'Label'],url:v[id+'Url']}));
  }
  const whatsOn=Object.freeze({clubNames,standard,values,overrides,issue,clubLinks});

  function announcement(pack,settings){
    if(pack.topic!=='socials'){
      return clubLinks(pack.topic,settings).map(({label,url})=>label+'\n'+url).join('\n\n');
    }
    const header = '🍍 What’s on · '+pack.label+'\n'+pack.range+' · UK time\n\n';
    const link = '\n\nFull listings and updates\nhttps://thepineapplelounge.co.uk/schedule.html?tab=socials';
    let body = '';
    for(const [index,r] of pack.rows.entries()){
      const line = '• '+r.when+' · '+r.time+' · '+r.type+' — '+r.title+(r.booking?'\n  '+r.booking:'');
      const candidate = body ? body+'\n\n'+line : line;
      const remaining = pack.rows.length-index-1;
      const reserve = remaining ? '\n\n+'+remaining+' more on the website' : '';
      if((header+candidate+reserve+link).length>3750){
        if(!body)throw Error('First event exceeds the announcement limit. Shorten the event details.');
        body += '\n\n+'+(remaining+1)+' more on the website';
        break;
      }
      body = candidate;
    }
    return header+body+link;
  }

  function build(records,{start,end}=monthAhead(),settings){
    if(!Array.isArray(records)||!validDate(start)||!validDate(end)||start>=end)throw Error('Invalid event list dates');
    const range = fullDate(start)+' – '+fullDate(previous(end));
    const packs = groups.map(g=>({...g,range,rows:[]}));
    let unassigned = 0;
    for(const e of records){
      if(!e?.remote || e.archived || !validDate(e.date) || e.date<start || e.date>=end ||
        /^cancelled$/i.test(clean(e.availability)))continue;
      let topic;
      if(e.category==='Club Events')topic = clubs.find(g=>g.label===e.club)?.topic;
      else if(e.category==='Community Socials'){
        if(e.associatedClub){
          const code=clean(e.associatedClub).toLowerCase().replace(/['’]/g,'');
          topic = clubs.find(g=>g.topic===code)?.topic;
          if(!topic)unassigned++;
        }else if(independent.has(e.club))topic = 'socials';
      }
      if(!topic)continue;
      const pack = packs.find(g=>g.topic===topic);
      pack.rows.push(entry(e,pack));
    }
    for(const pack of packs){
      pack.rows.sort((a,b)=>a.date.localeCompare(b.date)||a.minute-b.minute||
        a.title.localeCompare(b.title,'en-GB')||a.type.localeCompare(b.type,'en-GB'));
      pack.announcement = pack.rows.length ? announcement(pack,settings) : '';
    }
    return {packs,unassigned};
  }

  function fromSnapshot(snapshot,settings){
    if(!Array.isArray(snapshot?.events))throw Error('Invalid event snapshot');
    return build(snapshot.events.map(r=>({
      remote:true, archived:r.archived || ['archived','draft'].includes(clean(r.approval_status).toLowerCase()),
      date:r.event_date, time:r.event_time, category:r.category, club:r.club, associatedClub:r.associated_club,
      title:r.title, availability:r.availability, bookingRequirement:r.booking_requirement,
      ticketPrice:r.ticket_price, eventType:r.event_type
    })),{start:snapshot.range_start,end:snapshot.range_end},settings);
  }

  function wrap(ctx,text,width){
    if(!text)return [];
    const lines=[];
    let line='';
    for(const word of text.split(/\s+/u)){
      const next=line ? line+' '+word : word;
      if(ctx.measureText(next).width<=width){line=next;continue}
      if(line)lines.push(line);
      line='';
      for(const character of word){
        if(ctx.measureText(line+character).width>width){lines.push(line);line=''}
        line+=character;
      }
    }
    if(line)lines.push(line);
    return lines;
  }

  // Keep the mobile artwork as a single column of date cards, ten per page.
  async function images(pack,makeCanvas=()=>document.createElement('canvas')){
    const files=[],pages=Math.ceil(pack.rows.length/10);
    for(let page=0;page<pages;page++){
      const canvas=makeCanvas();
      canvas.width=1080;
      const ctx=canvas.getContext('2d'), blocks=[];
      let y=172, last='';
      for(const row of pack.rows.slice(page*10,page*10+10)){
        const month=row.date.slice(0,7);
        if(month!==last){
          blocks.push({heading:dateText(row.date,{month:'long',year:'numeric'}),y});
          y+=54;
          last=month;
        }
        ctx.font='bold 36px system-ui';
        const title=wrap(ctx,row.title,800);
        ctx.font='30px system-ui';
        const meta=wrap(ctx,row.time+' · '+row.type,800);
        ctx.font='bold 28px system-ui';
        const policy=wrap(ctx,[row.booking,row.payment].filter(Boolean).join(' · '),800);
        const height=Math.max(112,30+title.length*44+(meta.length+policy.length)*36);
        blocks.push({row,title,meta,policy,y,height});
        y+=height+12;
      }
      canvas.height=y+76;
      function rect(colour,x,y,w,h){ctx.fillStyle=colour;ctx.fillRect(x,y,w,h)}
      function text(value,x,y,font,colour,align='left'){
        ctx.textAlign=align;ctx.font=font;ctx.fillStyle=colour;ctx.fillText(value,x,y);
      }
      rect('#160e25',0,0,1080,canvas.height);
      rect(pack.colour,0,0,1080,12);
      text('PINEAPPLE LOUNGE',540,55,'bold 26px system-ui','#f4cb55','center');
      text(pack.label.toUpperCase(),540,111,'bold 48px system-ui','#fff','center');
      text(pack.range+' · UK time'+(pages>1?' · '+(page+1)+' / '+pages:''),
        540,150,'27px system-ui','#ddc5eb','center');
      for(const block of blocks){
        const {row,title,meta,policy,y,height,heading}=block;
        if(heading){text(heading,32,y+36,'bold 30px system-ui','#f4cb55');continue}
        rect('#2c1940',26,y,1028,height);
        rect(pack.colour,26,y,7,height);
        rect(pack.colour,46,y+14,118,86);
        text(dateText(row.date,{weekday:'short'}).toUpperCase(),105,y+43,'bold 24px system-ui','#160e25','center');
        text(String(day(row.date).getUTCDate()),105,y+86,'bold 42px system-ui','#160e25','center');
        let baseline=y+43;
        text('•',182,baseline,'bold 36px system-ui',pack.colour);
        for(const line of title){text(line,214,baseline,'bold 36px system-ui','#fff');baseline+=44}
        for(const line of meta){text(line,214,baseline,'30px system-ui','#ddc5eb');baseline+=36}
        for(const line of policy){text(line,214,baseline,'bold 28px system-ui','#fff');baseline+=36}
      }
      text('thepineapplelounge.co.uk  ·  Check the website for changes',540,canvas.height-28,'24px system-ui','#ddc5eb','center');
      const blob=await new Promise((resolve,reject)=>canvas.toBlob(
        value=>value?resolve(value):reject(Error('Event image generation failed')),'image/png'));
      const slug=pack.label.toLowerCase().replace(/[^a-z0-9]+/g,'-');
      files.push(new File([blob],'pineapple-'+slug+'-brief-'+(page+1)+'.png',{type:'image/png'}));
    }
    return files;
  }
  globalThis.PineappleEventLists=Object.freeze({build,monthAhead,fromSnapshot,images,whatsOn});
})();
