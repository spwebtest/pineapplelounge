import assert from 'node:assert/strict';
import test from 'node:test';
import {overviewData,renderOverview} from './bot-overview.js';

const now=Date.parse('2026-12-30T12:00:00Z');
function fixture(){
 const main={themeTime:'07:00',pollsEnabled:true,
  themeSettings:{destination:'test',main_enabled:false,enabled:true,timezone:'Europe/London',posting_time:'07:00:00'},
  jobs:{themes:true,teasers:true,daily:true,quickie:true,polls:true},
  community:{enabled:true,faqEnabled:false},
  paper:{next:'2026-12-31T08:00:00Z',time:'08:00',issues:[]},
  quickie:{mode:'auto',phase:'open',window:{start:'10:05',end:'20:00',frequency:'surprise'}},
  overview:{alerts:[],photo:{day:'2026-12-30',time:'07:00',title:'Test theme'},modes:{themes:'review'},drafts:[],reviewClock:true}};
 const games={jobs:{games:true},overview:{alerts:[],timer:'armed',gameTime:'20:30',noticeClock:true,reviewClock:true,
  modes:{games:'review',teasers:'review'},drafts:[],
  teaser:{phase:'open',opensAt:now-300000,closesAt:now+300000,hintAt:now},
  game:{phase:'open',opensAt:now-60000,closesAt:now+300000,title:'Guess the Song',notice:'sent'}}};
 return {main,games};
}
test('test clocks do not enable live posting',()=>{
 const {main,games}=fixture(),data=overviewData(main,games,now);
 assert.equal(data.rows.length,7);
 assert.equal(data.rows.filter(r=>r.live==='Test only').length,5);
 assert.equal(data.rows.find(r=>r.feature==='photo').live,'Off');
 assert.equal(data.rows.find(r=>r.feature==='photo').state,'On');
 assert.equal(data.rows.find(r=>r.feature==='review').live,'—');
 assert.equal(data.rows.find(r=>r.feature==='games').state,'Live');
 assert.equal(data.rows.find(r=>r.feature==='games').live,'Test only');
 assert.equal(data.others.find(r=>r[0]==='Welcome')[1],'On');
 assert.equal(data.others.find(r=>r[0]==='FAQ')[1],'Off');
 assert.ok(data.others.every(r=>r[3]==='Test only'));
 games.jobs.games=false;main.community.enabled=false;main.jobs.themes=false;
 const paused=overviewData(main,games,now);
 assert.equal(paused.rows.find(r=>r.feature==='games').state,'Off');
 assert.equal(paused.rows.find(r=>r.feature==='photo').state,'Off');
 assert.deepEqual(paused.rows.map(r=>[r.feature,r.live]),data.rows.map(r=>[r.feature,r.live]));
 assert.equal(paused.others.find(r=>r[0]==='Welcome')[1],'Off');
 assert.ok(paused.others.every(r=>r[3]==='Test only'));
});
test('only the saved theme destination is active, with its own time and the shared clock',()=>{
 const {main,games}=fixture();
 const photo=()=>overviewData(main,games,now).rows.find(r=>r.feature==='photo');
 const route=main.themeSettings;
 Object.assign(route,{destination:'main',main_enabled:true,posting_time:'08:15:00'});
 const live=photo();
 assert.equal(live.state,'Off');
 assert.equal(live.live,'On');
 assert.equal(live.at,'08:15');
 assert.doesNotMatch(live.note,/Test theme/);
 assert.equal(live.link,'daily-theme-picker.html?posting=rules#postControls');
 assert.equal(overviewData(main,games,now).rows.filter(r=>r.live==='On').length,1);
 games.jobs.games=false;
 main.jobs.teasers=false;
 main.community.enabled=false;
 assert.deepEqual(photo(),live);
 main.jobs.themes=false;
 assert.equal(photo().live,'Off');
 main.jobs.themes=true;
 route.enabled=false;
 assert.equal(photo().live,'Off');
 route.enabled=true;
 delete main.jobs.themes;
 assert.equal(photo().live,'Check');
});
test('missing or contradictory routing never implies either group is active or safely off',()=>{
 const {main,games}=fixture();
 for(const route of [null,{}, {...main.themeSettings,main_enabled:true},
   {...main.themeSettings,destination:'main'}, {...main.themeSettings,enabled:'true'}]){
   const photo=overviewData(main,games,now,route).rows.find(r=>r.feature==='photo');
   assert.deepEqual([photo.state,photo.live],['Check','Check']);
 }
});
class Element {
 constructor(tag){this.tag=tag;this.children=[];this.dataset={};this.attributes={};this.value='';}
 set textContent(value){this.value=String(value);this.children=[]}
 get textContent(){return this.value+this.children.map(c=>c.textContent).join('')}
 setAttribute(key,value){this.attributes[key]=String(value)}
 append(...items){this.children.push(...items)}
 replaceChildren(...items){this.value='';this.children=items;}
}
const find=(element,cls)=>[
 ...(element.className==='bo-'+cls?[element]:[]),
 ...(element.children||[]).flatMap(c=>find(c,cls))
];
test('rendered overview labels both environments for all posting features',()=>{
 const saved=globalThis.document;
 globalThis.document={createElement:tag=>new Element(tag),createTextNode:value=>({textContent:value})};
 try{
  const {main,games}=fixture(),root=new Element('div');
  renderOverview(root,main,games);
  assert.equal(find(root,'item').length,7);
  assert.equal(find(root,'environment-name').filter(el=>el.textContent==='Test group').length,11);
  assert.equal(find(root,'environment-name').filter(el=>el.textContent==='Live group').length,11);
  assert.equal(find(root,'release-state').filter(el=>el.textContent==='Test only').length,9);
  assert.equal(find(root,'release-state').filter(el=>el.textContent==='Off').length,1);
  assert.ok(find(root,'state').some(el=>el.textContent==='Running'));
  assert.equal(find(root,'rollout-live')[0].textContent,'Live group · Photo themes off');
  assert.equal(find(root,'other-row').length,4);
  // The Admin workspace supplies the validated route separately from the clocks.
  renderOverview(root,main,games,{themeSettings:{...main.themeSettings,destination:'main',main_enabled:true}});
  assert.equal(find(root,'rollout-live')[0].textContent,'Live group · Photo themes on');
  const theme=find(root,'item').find(item=>item.dataset.feature==='photo');
  assert.equal(find(theme,'state')[0].textContent,'Off');
  assert.equal(find(theme,'release-state')[0].textContent,'On');
  // A failed read must clear stale live status and retain unaffected schedules.
  renderOverview(root,null,games);
  assert.ok(find(root,'fallback').length);
  assert.equal(find(root,'rollout-live')[0].textContent,'Live group · Check photo themes');
  assert.equal(find(root,'release-state').filter(el=>el.textContent==='Check').length,1);
  assert.equal(find(root,'release-state').filter(el=>el.textContent==='Test only').length,9);
 }finally{globalThis.document=saved}
});
test('topic guide keeps the live theme route separate from test commands and private play',()=>{
 const saved=globalThis.document;
 globalThis.document={createElement:tag=>new Element(tag),createTextNode:value=>({textContent:value})};
 try{
  const {main,games}=fixture(),root=new Element('div');
  const read=cls=>find(root,cls)[0];
  const topic=name=>find(root,'topic').find(el=>find(el,'topic-name')[0].textContent===name);
  const faq=()=>find(root,'command').find(el=>el.textContent.startsWith('/faq')).textContent;
  main.community.chatEnabled=true;
  renderOverview(root,main,games);
  assert.equal(read('rollout-chat').href,'bot-personality.html#telegram');
  assert.equal(read('rollout-chat').textContent,'Test chat replies · On');
  assert.match(topic('Main Chat').textContent,/@PineappleLoungeBot/);
  assert.match(topic('Pineapple Games').textContent,/Morning Glory.*Quickie.*Showdown/);
  assert.match(topic('Game polls').textContent,/Poll Builder.*results/);
  assert.match(topic('Clubs & socials').textContent,/CJ’s.*Afterdark.*Ecclesia.*Independent socials/);
  assert.match(topic('Daily Themes').textContent,/Test group/);
  assert.match(faq(),/Off/);
  assert.deepEqual(find(root,'command-key').map(el=>el.textContent),[
    '/help','/commands','/topics','/menu','/start','/heypineapple','/rules','/links','/forms',
    '/events','/schedule','/weekend','/nextweekend','/clubs','/clubwebsites','/faq'
  ]);
  assert.match(read('private').textContent,/Private chat only.*\/lock.*\/pass/);
  main.community={chatEnabled:false,faqEnabled:true};
  renderOverview(root,main,games,{themeSettings:{...main.themeSettings,destination:'main',main_enabled:true}});
  assert.match(topic('Daily Themes').textContent,/Live group/);
  assert.equal(find(root,'topic-scope').filter(el=>el.textContent.includes('Test only')).length,4);
  assert.match(read('rollout-chat').textContent,/Off/);
  assert.match(faq(),/Open the FAQ in Pineapple Games only/);
  renderOverview(root,null,games);
  assert.match(topic('Daily Themes').textContent,/Check destination/);
  assert.match(read('rollout-chat').textContent,/Check/);
  assert.match(faq(),/Check/);
 }finally{globalThis.document=saved}
});
test('member guide lists active custom Test names, descriptions and topics only',()=>{
 const saved=globalThis.document;
 globalThis.document={createElement:tag=>new Element(tag),createTextNode:value=>({textContent:value})};
 try{
  const {main,games}=fixture(),root=new Element('div');
  main.community.customCommands=[
    {name:'join',description:'How to join',topics:['Main Chat','Pineapple Games'],reply:'Saved response'},
    {name:'next_game',description:'<b>Next game</b>',topics:['Any topic']}
  ];
  renderOverview(root,main,games);
  const commands=()=>find(root,'commands')[0];
  assert.ok(find(commands(),'guide-link').some(el=>el.href==='bot-commands.html'));
  assert.deepEqual(find(commands(),'command-key').slice(0,2).map(el=>el.textContent),['/join','/next_game']);
  assert.match(commands().textContent,/How to joinMain Chat · Pineapple Games/);
  assert.match(commands().textContent,/<b>Next game<\/b>Any topic/);
  assert.doesNotMatch(commands().textContent,/Saved response/);
  main.community.customCommands=[];
  renderOverview(root,main,games);
  assert.match(commands().textContent,/No custom commands/);
  assert.doesNotMatch(commands().textContent,/\/join|\/next_game/);
  for(const value of [null,[null],[{name:'oops',description:'Bad topic',topics:[null]}]]){
   main.community.customCommands=value;
   renderOverview(root,main,games);
   assert.match(commands().textContent,/Check custom commands/);
   assert.match(commands().textContent,/\/rules/);
  }
 }finally{globalThis.document=saved}
});
