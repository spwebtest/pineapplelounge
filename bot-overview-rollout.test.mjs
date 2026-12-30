import assert from 'node:assert/strict';
import test from 'node:test';
import {overviewData,renderOverview} from './bot-overview.js';

const now=Date.parse('2026-12-30T12:00:00Z');
function fixture(){
 const main={themeTime:'07:00',pollsEnabled:true,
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
test('live rollout is independent of the test clocks for every feature',()=>{
 const {main,games}=fixture(),data=overviewData(main,games,now);
 assert.equal(data.rows.length,7);
 assert.equal(data.rows.filter(r=>r.live==='Off').length,6);
 assert.equal(data.rows.find(r=>r.feature==='review').live,'—');
 assert.equal(data.rows.find(r=>r.feature==='games').state,'Live');
 assert.equal(data.rows.find(r=>r.feature==='games').live,'Off');
 assert.equal(data.others.find(r=>r[0]==='Welcome')[1],'On');
 assert.equal(data.others.find(r=>r[0]==='FAQ')[1],'Off');
 assert.ok(data.others.every(r=>r[3]==='Off'));
 games.jobs.games=false;main.community.enabled=false;main.jobs.themes=false;
 const paused=overviewData(main,games,now);
 assert.equal(paused.rows.find(r=>r.feature==='games').state,'Off');
 assert.equal(paused.rows.find(r=>r.feature==='photo').state,'Off');
 assert.deepEqual(paused.rows.map(r=>[r.feature,r.live]),data.rows.map(r=>[r.feature,r.live]));
 assert.equal(paused.others.find(r=>r[0]==='Welcome')[1],'Off');
 assert.ok(paused.others.every(r=>r[3]==='Off'));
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
  assert.equal(find(root,'release-state').filter(el=>el.textContent==='Off').length,10);
  assert.ok(find(root,'state').some(el=>el.textContent==='Running'));
  assert.equal(find(root,'rollout-live')[0].textContent,'Live group · Locked');
  assert.equal(find(root,'other-row').length,4);
  // Lost test connectivity may not misrepresent availability or release live.
  renderOverview(root,null,games);
  assert.ok(find(root,'fallback').length);
  assert.equal(find(root,'release-state').filter(el=>el.textContent==='Off').length,10);
 }finally{globalThis.document=saved}
});
