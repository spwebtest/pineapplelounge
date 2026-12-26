// Offline regression coverage. Uses no services, credentials or live events.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
require('../weekly-event-lists.js');
const {monthAhead,fromSnapshot,build}=globalThis.PineappleEventLists;
const range_start='2026-12-26', range_end='2027-01-26';
const row=(title,club,event_date,event_time,extra={})=>({
  title,club,event_date,event_time,category:'Club Events',...extra
});
const social={category:'Community Socials'};
const snapshot={
  range_start,range_end,events:[
    row('Last dance','Afterdark','2027-01-25','9pm'),
    row('Late lounge','Afterdark','2026-12-26','20:30:00',{ticket_price:'£12',booking_requirement:'ticket'}),
    row('Meet for a cuppa','Independent','2026-12-26','6pm',{...social,associated_club:'afterdark',organiser:'Private',venue:'Private'}),
    row('Afternoon quiz','Afterdark','2026-12-26','2:30pm'),
    row('New Year get-together','Afterdark','2027-01-03','',{...social,associated_club:'afterdark'}),
    row('First night back',"CJ's",'2026-12-27','8pm'),
    row('Workshop','Ecclesia','2026-12-28','11am',{event_type:'class'}),
    row('Local walk','Pineapple','2026-12-30','All day',social),
    row('Another social',"CJ's",'2026-12-30','9pm',social),
    row('After the window','Afterdark',range_end,'7pm'),
    row('Before the window','Afterdark','2026-12-25','6pm'),
    row('Cancelled','Afterdark',range_start,'8pm',{availability:'CANCELLED'}),
    row('Archived','Afterdark',range_start,'8pm',{approval_status:'Archived'}),
    row('Draft','Afterdark',range_start,'8pm',{approval_status:'Draft'}),
    row('Other club','Elsewhere',range_start,'11pm'),
    row('Invalid date','Afterdark','2026-12-32','8pm'),
    row('Unassigned','Independent',range_start,'5pm',{...social,associated_club:'elsewhere'})
  ]
};
if(require.main!==module){module.exports=snapshot;return;}
assert.deepEqual(monthAhead(new Date('2026-12-26T22:00:00Z')),{start:range_start,end:range_end});
assert.deepEqual(monthAhead(new Date('2026-05-31T23:30:00Z')),{start:'2026-06-01',end:'2026-07-01'});
assert.deepEqual(monthAhead(new Date('2028-01-31T10:00:00Z')),{start:'2028-01-31',end:'2028-02-29'});
assert.throws(()=>fromSnapshot({events:[],range_start:'2026-02-30',range_end}));
const {packs,unassigned}=fromSnapshot(snapshot);
assert.equal(unassigned,1);
const [cj,after,ec,soc]=packs;
assert.deepEqual(packs.map(p=>[p.topic,p.rows.length]),[['cjs',1],['afterdark',5],['ecclesia',1],['socials',2]]);
assert.deepEqual(after.rows.map(r=>r.title),['Afternoon quiz','Meet for a cuppa','Late lounge','New Year get-together','Last dance']);
assert.match(after.announcement,/^🍍 What’s on · Afterdark\n26 Dec 2026 – 25 Jan 2027 · UK time/);
assert.match(after.announcement,/• Sat 26 Dec · 6pm · Social — Meet for a cuppa/);
assert.match(after.announcement,/• Sat 26 Dec · 20:30 · Club night — Late lounge\n  Advance tickets required · £12/);
assert.match(after.announcement,/Time TBC · Social/);
assert.match(cj.announcement,/Advance booking required/);
assert.match(cj.announcement,/Cash only/);
assert.match(ec.announcement,/Class \/ workshop/);
assert.match(ec.announcement,/Pay online/);
assert.doesNotMatch(soc.announcement,/Cash only|Advance booking|Card accepted/);
assert.match(soc.announcement,/tab=socials$/);
assert.doesNotMatch(JSON.stringify(packs),/Private/);
for(const p of packs)assert.equal(p.announcement.match(/^• /gm).length,p.rows.length);
const records=snapshot.events.map(e=>({...e,remote:true,date:e.event_date,time:e.event_time,
  bookingRequirement:e.booking_requirement,eventType:e.event_type,ticketPrice:e.ticket_price,
  associatedClub:e.associated_club,archived:['Archived','Draft'].includes(e.approval_status)}));
records.push({...records[0],remote:false});
assert.deepEqual(build(records,{start:range_start,end:range_end}).packs,packs);
const busy=fromSnapshot({...snapshot,events:Array.from({length:60},(_,i)=>row('Dance '+String(i).padStart(2,'0')+' 🎉'.repeat(40),'Afterdark',range_start,'7pm'))}).packs[1];
assert.equal(busy.rows.length,60);
assert.ok(busy.announcement.length<=3750);
assert.equal(+busy.announcement.match(/\+(\d+) more on the website/)[1]+busy.announcement.match(/^• /gm).length,60);
assert.match(busy.announcement,/tab=clubs$/);
const html=fs.readFileSync(path.join(__dirname,'..','community-planning.html'),'utf8');
for(const [,code] of html.matchAll(/<script>([\s\S]*?)<\/script>/gi))new vm.Script(code);
assert.match(html,/src="weekly-event-lists.js/);
assert.match(html,/imageCentre.open=true;packPanel.open=true/);
assert.match(html,/data.set\('announcement',c.draft.value\)/);
assert.match(html,/draft.oninput=\(\)=>\{check.checked=false/);
console.log('Event list dates, topics, exclusions, artwork rows, captions, overflow and UI wiring passed.');
