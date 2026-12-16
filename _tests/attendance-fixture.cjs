const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { join } = require('node:path');
const html = fs.readFileSync(join(__dirname, '..', 'telegram-poll-builder.html'), 'utf8');
for (const script of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) new vm.Script(script[1]);
const markup = html.match(/<details id="attendance">[\s\S]*?<\/details>/)[0];
const script = html.slice(html.lastIndexOf('<script>')+8,html.lastIndexOf('</script>'));
const ids = {};
function node() {
 return {children:[], listeners:{}, value:'', textContent:'', hidden:false, checked:false,
  append(...items){this.children.push(...items)},replaceChildren(...items){this.children=items},
  addEventListener(type,fn){this.listeners[type]=fn},
  querySelectorAll(selector){assert.equal(selector,'input:checked');return this.children.map(n=>n.children[0]).filter(n=>n.checked)}
 };
}
for (const [,id] of markup.matchAll(/id="([^"]+)"/g)) ids[id]=node();
const el=id=>ids['attendance'+id], c=(title,club,event_date='2027-01-23')=>({title,club,event_date,event_time:'21:00'}), s=(row,associated_club)=>({...row,associated_club});
const clubs=[c('North','Afterdark'),c('East','Ecclesia'),c('West',"CJ's")];
const socials=[s(c('Picnic','Afterdark'),null),s(c('Cafe','Elsewhere'),'Afterdark'),s(c('Monday','Elsewhere','2027-01-25'),'Afterdark'),s(c('Unknown','Afterdark'),'Not Afterdark')];
let calls=[],copied='',fail=false;
const globals={document:{getElementById:id=>ids[id],createElement:node,createTextNode:s=>s},location:{search:''},URLSearchParams,Intl,Date,
 api:'https://example.invalid',key:'fixture',navigator:{clipboard:{async writeText(value){copied=value}}},
 fetch:async (url,opts)=>{calls.push([url,opts]);return {ok:!fail,json:async()=>url.includes('weekly_public_events')?clubs:socials}}
};
el('Source').value='afterdark';el('Mode').value='single';el('Tone').value='standard';
vm.runInNewContext(script,globals);
const choose = (...names)=>{for(const n of names){const e=el('Events').children.find(e=>e.children[1].includes(n+' ·'));assert(e,n);e.children[0].checked=true;e.children[0].listeners.change();}el('Build').onclick()};
const source=v=>{el('Source').value=v;el('Source').onchange()};
const mode=v=>{el('Mode').value=v;el('Mode').onchange()};
const names=()=>el('Events').children.map(e=>e.children[1]).join('; ');
const link=()=>el('Links').children[0]?.href||'';
(async()=>{
 await el('Load').onclick();
 assert.equal(calls.length,2);
 for(const [url,opts] of calls){assert.equal(opts.method,undefined);assert.equal(new URL(url).searchParams.get('select').includes('associated_club'),url.includes('upcoming_public_socials'));}
 assert.match(names(),/Cafe/);assert.doesNotMatch(names(),/Picnic|Unknown/);
 choose('Cafe');assert.match(link(),/3721235759\/776\/780$/);
 mode('combined');assert.equal(link(),'');assert.doesNotMatch(names(),/Monday/);
 choose('Cafe','North');assert.match(el('Question').value,/North \+ Cafe/);assert.match(el('Answers').value,/Both the club night and pre-drinks/);
 assert.match(el('Voting').textContent,/Anonymous Voting OFF.*one answer only/);
 const prev=el('Question').value, answers=el('Answers').value;el('Tone').value='pun';el('Shuffle').onclick();
 assert.notEqual(el('Question').value,prev);assert.equal(el('Answers').value,answers);
 await el('Copy').onclick();assert.match(copied,/Both the club/);assert.match(el('Status').textContent,/No poll has been sent/);
 el('Answers').value='Yes\nyes';await el('Copy').onclick();assert.match(el('Status').textContent,/distinct/);
 source('both');mode('multi');choose('East','Picnic');assert.equal(link(),'');assert.match(el('Status').textContent,/one topic/);
 mode('single');source('socials');choose('Picnic');assert.match(link(),/3721235759\/781\/782$/);
 source('ecclesia');choose('East');assert.match(link(),/3721235759\/775\/778$/);
 source('cjs');choose('West');assert.match(link(),/3721235759\/777\/779$/);
 fail=true;await el('Load').onclick();assert.match(el('Status').textContent,/Could not load/);assert.equal(link(),'');assert(el('Build').disabled);
 assert.doesNotMatch(markup,/Main group|savePoll|schedulePoll/);
 assert.equal(calls.length,4,'no writes or bot actions for all test runs');
 console.log('Attendance DOM-fixture tests passed: four destinations, independent vs linked, same-date combination, mixed guard, named-vote notice, copy/validation, stale draft clearing and read failure.');
})().catch(e=>{console.error(e);process.exitCode=1;});
