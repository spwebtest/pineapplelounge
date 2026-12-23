import assert from 'node:assert/strict';
import test from 'node:test';
import {readPlan,eligible,choicesFor,choose,draftFor,prepare,verified} from './daily-theme-plan.mjs';

globalThis.window={};
await import('./daily-theme-artwork.js');
await import('./daily-theme-seasons.js');
const now=Date.parse('2026-12-23T09:40Z'),owner='test-owner',date='2026-12-24',prefix='media:'+owner+'/';
const base={id:'thursday',name:'Thursday',owner_id:owner,day:'Thursday',type:'Photo theme',register:'Regular',
  description:'Photo challenge',telegram_caption:'Caption',artwork:[prefix+'base.jpg'],is_ready:true,
  variations:[{name:'Second',art:[prefix+'extra.jpg']}],
  seasonal_artwork:[{occasion:'christmas',art:[prefix+'dec.jpg',prefix+'base.jpg','media:other/foreign.jpg']}]};
function fixture({theme=base,history=[],events=[],rule='manual',server,active=true}={}){
  const calls=[];
  async function request(path,body){
    switch(path.split('?')[0]){
      case '/rest/v1/daily_themes':return [theme];
      case '/rest/v1/daily_theme_post_rules':return Array.from({length:7},(_,i)=>({weekday:i+1,mode:rule}));
      case '/rest/v1/daily_theme_post_settings':return [{enabled:active,destination:'test',main_enabled:false,timezone:'Europe/London',posting_time:'07:00:00'}];
      case '/rest/v1/community_events':return events;
      case '/rest/v1/daily_theme_post_history':return history;
      case '/rest/v1/daily_theme_post_overrides':return [];
      case '/rest/v1/rpc/pine_hub_v1':return {jobs:{themes:active}};
      case '/functions/v1/pineapple-daily-theme-post':{
        assert.equal(body.action,'preview');
        calls.push(body.date);
        if(server)return server(body.date);
        const saved=events.find(e=>e.event_date===body.date);
        if(saved)return {date:body.date,title:saved.title,source:'calendar',caption:'Caption',has_artwork:true};
        return {status:'cancelled',reason:'No approved calendar theme'};
      }
      default:throw Error('Unexpected call');
    }
  }
  return {request,calls};
}
const plan=async(options={},start)=>readPlan(fixture(options).request,owner,start,now);
test('Ready photos respect owner, register, weekday, media, captions and seasonal windows',()=>{
  assert.ok(eligible(base,date,owner));
  for(const patch of [{owner_id:'other'},{is_ready:false},{type:'Social / mixed format'},{register:'Adults-only'},
    {telegram_caption:'X'.repeat(1025)},{day:'Tuesday'},{artwork:[],variations:[]},{description:''}])
    assert.equal(eligible({...base,...patch},date,owner),false);
  assert.ok(eligible({...base,register:'Adults-only'},date,owner,'Mixed'));
  const season={...base,register:'Seasonal',season_start:'12-22',season_end:'01-03'};
  assert.ok(eligible(season,date,owner));
  assert.equal(eligible(season,'2026-12-17',owner),false);
  assert.ok(eligible({...season,day:'Monday',season_start:'12-24',season_end:'12-24'},date,owner));
  assert.equal(eligible(season,date,owner,'Regular','regular'),false);
  assert.equal(choose([base,{...base,id:'other'}],base).id,'other');
});
test('date-specific artwork comes first, remains editable and cannot be saved after removal',async()=>{
  const a=await plan(),row=a.rows[1],d=draftFor(row,base);
  assert.equal(d.art,prefix+'dec.jpg');
  assert.deepEqual(choicesFor(base,date).map(x=>x.ref),['dec','base','extra'].map(x=>prefix+x+'.jpg'));
  assert.equal(choicesFor(base,'2026-11-12')[0].ref,prefix+'base.jpg');
  const fresh=await plan({theme:{...base,seasonal_artwork:[]}});
  assert.throws(()=>prepare(a,fresh,[d],owner,now),/theme-changed/);
  d.art=prefix+'extra.jpg';
  const [{event}]=prepare(a,fresh,[d],owner,now);
  assert.equal(event.schedule_artwork,d.art);
  assert.equal(event.event_date,date);
  assert.equal(event.approval_status,'Approved');
  assert.ok(verified([event],[{id:123,...event}]));
  assert.equal(verified([event],[{id:123,...event,notes:'Changed'}]),false);
  assert.equal(verified([event],[]),false);
});
test('past times, pending deliveries, rule changes, calendar conflicts and lost approvals stop stale drafts',async()=>{
  const a=await plan(),draft=draftFor(a.rows[1],base);
  assert.equal(a.rows[0].canPick,false);
  const event={id:'a',event_date:date,title:'Other'};
  for(const options of [{history:[{post_date:date,status:'sending'}]},{active:false},{events:[event]},
    {events:[event,{...event,id:'b'}]},{rule:'off'},{rule:'fixed'},{theme:{...base,telegram_caption:'Changed'}},
    {theme:{...base,is_ready:false}},{server:()=>({status:'failed',reason:'No selection'})}]){
    const fresh=await plan(options);
    assert.throws(()=>prepare(a,fresh,[draft],owner,now));
  }
  assert.throws(()=>prepare(a,a,[draft],owner,Date.parse('2026-12-24T07:00:00Z')),/schedule-changed/);
  assert.throws(()=>prepare(a,a,[draft,draft],owner,now),/schedule-changed/);
  const b=await plan({events:[event]});
  const c=await plan({events:[{...event,updated_at:'later'}]});
  assert.throws(()=>prepare(b,c,[draft],owner,now),/schedule-changed/);
});
test('later dates only use calendar data and rules, including across New Year',async()=>{
  const {request,calls}=fixture();
  const later=await readPlan(request,owner,'2026-12-28',now);
  assert.deepEqual(calls,['2026-12-28','2026-12-29']);
  assert.equal(later.rows[6].date,'2027-01-03');
  assert.equal(later.rows[6].kind,'gap');
  const auto=await plan({rule:'rotate'},'2027-01-01');
  assert.ok(auto.rows.every(r=>r.kind==='later'));
  await assert.rejects(()=>plan({},'2026-12-22'),/invalid-start/);
});
