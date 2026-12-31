import assert from 'node:assert/strict';
import test from 'node:test';
import {cyclePick,validCycle,nextWeekday} from './daily-theme-cycle.mjs';
import {readPlan} from './daily-theme-plan.mjs';
globalThis.window={};
await import('./daily-theme-artwork.js');
await import('./daily-theme-seasons.js');

const rule={weekday:1,mode:'cycle',regular_theme_id:'mono',alternative_theme_ids:['mirror','magic'],
  cycle_start:'2026-12-28',cycle_weeks:2,cycle_alternative_weeks:[1,2],cycle_order:'sequence',cycle_repeat:true};
const dateAt=(n,start=rule.cycle_start)=>new Date(Date.parse(start+'T12:00Z')+n*604800000).toISOString().slice(0,10);
const picks=(settings,count,first=0)=>Array.from({length:count},(_,i)=>cyclePick(settings,dateAt(first+i,settings.cycle_start)));

test('main returns between alternatives and each keeps its own duration',()=>{
  const pass=['mono','mono','mirror','mono','mono','magic','magic'];
  assert.ok(validCycle(rule));
  assert.deepEqual(picks(rule,14),pass.concat(pass));
  assert.deepEqual(picks(rule,2,-2),['mono','mono']);
  assert.deepEqual(picks({...rule,cycle_repeat:false},8),['mono','mono','mirror','mono','mono','mono','mono','mono']);
  assert.equal(cyclePick({...rule,cycle_repeat:false},dateAt(1000)),'mono');
  const one={...rule,cycle_weeks:52,alternative_theme_ids:['mirror'],cycle_alternative_weeks:[52]};
  assert.deepEqual(picks(one,3,51),['mono','mirror','mirror']);
  assert.deepEqual(picks(one,2,103),['mirror','mono']);
});
test('shuffle is reproducible per pass and does not split multi-week choices',()=>{
  const random={...rule,cycle_order:'random'};
  const orders=new Set();
  for(let pass=0;pass<20;pass++){
    const block=picks(random,7,pass*7).join(' ');
    assert.ok(['mono mono mirror mono mono magic magic','mono mono magic magic mono mono mirror'].includes(block));
    assert.equal(block,picks(structuredClone(random),7,pass*7).join(' '));
    orders.add(block);
    const first=cyclePick(random,dateAt(pass*7+2));
    if(pass===0)assert.equal(cyclePick({...random,cycle_repeat:false},dateAt(2)),first);
  }
  assert.equal(orders.size,2);
});
test('invalid durations, weekdays and broken theme lists never make a selection',()=>{
  for(const patch of [{weekday:7},{cycle_start:'2026-02-30'},{cycle_weeks:0},{cycle_weeks:53},
    {cycle_alternative_weeks:[1]},{cycle_alternative_weeks:[1,0]},{cycle_alternative_weeks:[0.5,1]},
    {cycle_pattern:'unknown'},{cycle_pattern:null},{cycle_order:'unknown'},{cycle_repeat:null},{regular_theme_id:null},{alternative_theme_ids:['mono','other']},
    {alternative_theme_ids:['mirror','mirror']},{alternative_theme_ids:[],cycle_alternative_weeks:[]}]){
    assert.equal(validCycle({...rule,...patch}),false);
    assert.equal(cyclePick({...rule,...patch},rule.cycle_start),null);
  }
  assert.equal(cyclePick(rule,'2026-12-29'),null);
});
test('every weekday uses UK dates across both clock changes',()=>{
  assert.equal(nextWeekday(1,Date.parse('2026-06-28T23:30:00Z')),'2026-06-29');
  assert.equal(nextWeekday(7,Date.parse('2026-06-28T23:30:00Z')),'2026-07-05');
  for(const start of ['2026-03-16','2026-10-12']){
    for(let weekday=1;weekday<=7;weekday++){
      const cycle_start=nextWeekday(weekday,Date.parse(start+'T15:00Z'));
      assert.deepEqual(picks({...rule,weekday,cycle_start},4),['mono','mono','mirror','mono']);
    }
  }
});
test('calendar and daily preview take priority, later weeks display cycle estimates',async()=>{
  const themes=['mono','mirror','magic'].map(id=>({id,name:id,owner_id:'test',type:'Photo theme',register:'Regular',
    day:'Monday',is_ready:true,description:'Test',telegram_caption:'Photo',artwork:['media:test/'+id+'.jpg']}));
  let previews=0;
  const request=async(path,body)=>{
    switch(path.split('?')[0]){
      case '/rest/v1/daily_theme_post_rules':return [rule,...Array.from({length:6},(_,i)=>({weekday:i+2,mode:'manual'}))];
      case '/rest/v1/daily_themes':return themes;
      case '/rest/v1/daily_theme_post_settings':return [{enabled:true,destination:'test',main_enabled:false,timezone:'Europe/London',posting_time:'07:00:00'}];
      case '/rest/v1/rpc/pine_hub_v1':return {jobs:{themes:true}};
      case '/rest/v1/community_events':return [{event_date:rule.cycle_start,id:'calendar',title:'Calendar choice'}];
      case '/functions/v1/pineapple-daily-theme-post':
        previews++;
        assert.equal(body.action,'preview');
        return body.date===rule.cycle_start?{date:body.date,source:'calendar',title:'Calendar choice',caption:'Photo',has_artwork:true}:
          {status:'cancelled',reason:'No approved calendar theme'};
      case '/rest/v1/daily_theme_post_overrides':
      case '/rest/v1/daily_theme_post_history':return [];
      default:throw Error('Unexpected call');
    }
  };
  const view=i=>readPlan(request,'test',dateAt(i),Date.parse(rule.cycle_start+'T04:00Z'));
  assert.equal((await view(0)).rows[0].title,'Calendar choice');
  assert.equal((await view(2)).rows[0].title,'mirror');
  assert.equal((await view(3)).rows[0].title,'mono');
  assert.equal((await view(5)).rows[0].title,'magic');
  assert.equal(previews,7);
});

 test('continuous rotation runs every theme for its own duration, then repeats or returns',()=>{
  const settings={...rule,cycle_pattern:'continuous',cycle_weeks:4,cycle_alternative_weeks:[4,3]};
  const block=['mono','mono','mono','mono','mirror','mirror','mirror','mirror','magic','magic','magic'];
  assert.ok(validCycle(settings));
  assert.deepEqual(picks(settings,22),block.concat(block));
  assert.deepEqual(picks({...settings,cycle_repeat:false},15),block.concat(['mono','mono','mono','mono']));
  assert.deepEqual(picks(settings,2,-2),['mono','mono']);
  const random={...settings,cycle_order:'random'};
  const orders=new Set();
  for(let pass=0;pass<20;pass++){
    const actual=picks(random,11,pass*11);
    assert.ok([block.join(' '),['mono','mono','mono','mono','magic','magic','magic','mirror','mirror','mirror','mirror'].join(' ')].includes(actual.join(' ')));
    assert.deepEqual(actual,picks(structuredClone(random),11,pass*11));
    orders.add(actual.join(' '));
  }
  assert.equal(orders.size,2);
  const single={...settings,cycle_weeks:52,alternative_theme_ids:['mirror'],cycle_alternative_weeks:[52]};
  assert.deepEqual(picks(single,4,102),['mirror','mirror','mono','mono']);
});
