import assert from 'node:assert/strict';
import test from 'node:test';
import {weekAt,checkTestWeek} from './bot-theme-week.mjs';

const now=Date.parse('2026-12-23T03:00Z');
const mock=({settings={},events=[],overrides=[],history=[],preview,enabled=true}={})=>{
  const calls=[];
  async function request(path,payload){
    const {pathname}=new URL(path,'https://local.invalid');
    if(pathname==='/rest/v1/rpc/pine_hub_v1'){
      assert.deepEqual(payload,{action:'read'});
      return {jobs:{themes:enabled}};
    }
    if(pathname==='/functions/v1/pineapple-daily-theme-post'){
      calls.push(payload);
      assert.deepEqual(Object.keys(payload),['action','date']);
      assert.equal(payload.action,'preview');
      return preview?preview(payload.date):{date:payload.date,source:'rule',title:'Wacky Wednesday',caption:'Keep private',has_artwork:true};
    }
    assert.equal(payload,undefined);
    switch(pathname){
      case '/rest/v1/daily_theme_post_settings':
        return [{enabled:true,main_enabled:false,destination:'test',posting_time:'07:00:00',timezone:'Europe/London',...settings}];
      case '/rest/v1/community_events':return events;
      case '/rest/v1/daily_theme_post_overrides':return overrides;
      case '/rest/v1/daily_theme_post_history':return history;
      default:throw Error('Unexpected read');
    }
  }
  return {calls,request};
};

test('UK civil day handles midnight, Christmas, new year and both clock changes',()=>{
  assert.equal(weekAt(Date.parse('2026-06-30T23:05Z')).dates[0],'2026-07-01');
  assert.equal(weekAt(Date.parse('2026-12-31T23:05Z')).dates[1],'2027-01-01');
  for(const d of ['2026-03-27','2026-10-23']){
    const {dates}=weekAt(Date.parse(d+'T20:00Z'));
    assert.equal(new Set(dates).size,7);
    assert.equal(Date.parse(dates[6])-Date.parse(dates[0]),6*86400000);
  }
  assert.equal(weekAt(now).dates[2],'2026-12-25');
});
test('preview takes the clock and delivery switch into account independently and drops captions',async()=>{
  for(const options of [{},{enabled:false},{settings:{enabled:false}}]){
    const {request,calls}=mock(options);
    const result=await checkTestWeek(request,now);
    assert.equal(result.active,!Object.keys(options).length);
    assert.equal(result.mainTime,'07:00');
    assert.equal(calls.length,7);
    assert.equal(result.rows.length,7);
    assert.doesNotMatch(JSON.stringify(result),/Keep private/);
  }
});
test('main and unknown destinations stop before previews',async()=>{
  for(const settings of [{destination:'main'},{main_enabled:true},{destination:null},{main_enabled:null}]){
    const {request,calls}=mock({settings});
    await assert.rejects(checkTestWeek(request,now),/not-test/);
    assert.equal(calls.length,0);
  }
});
test('honour override times, cancellations, conflicting entries and previous reservations',async()=>{
  const {dates}=weekAt(now);
  const {request,calls}=mock({
    preview:date=>({date,source:'calendar',has_artwork:true,caption:'Test caption'}),
    events:[0,1,2,2].map((index,i)=>({event_date:dates[index],id:i+1})),
    overrides:[{event_id:1,posting_time:'10:15:00'},{event_id:2,cancelled:true}],
    history:['posted','cancelled','uncertain','failed'].map((status,i)=>({post_date:dates[3+i],status}))
  });
  const {rows}=await checkTestWeek(request,Date.parse('2026-12-23T08:00Z'));
  assert.equal(rows[0].time,'10:15');
  assert.deepEqual(rows.map(r=>r.kind),['planned','off','review','posted','off','review','review']);
  assert.equal(calls.length,1);
});
test('passed times, manual gaps, missing artwork and errors never appear scheduled',async()=>{
  const {dates}=weekAt(now);
  const {request,calls}=mock({preview:date=>{
    const i=dates.indexOf(date);
    if(i===1)return {status:'cancelled',reason:'No approved calendar theme'};
    if(i===2)throw Error('network error');
    if(i===3)return {date,source:'calendar',has_artwork:false};
    if(i===4)return {date,source:'calendar',has_artwork:true,caption:'X'.repeat(1025)};
    if(i===5)return {date:dates[6],source:'rule',has_artwork:true,caption:'OK'};
    return {status:'cancelled',reason:'Posting switched off for this weekday'};
  }});
  const {rows}=await checkTestWeek(request,Date.parse('2026-12-23T07:15Z'));
  assert.equal(calls.length,6);
  assert.deepEqual(rows.map(r=>r.kind),['review','gap','review','review','review','review','off']);
  assert.doesNotMatch(JSON.stringify(rows),/network error/);
});
test('stopping, session changes and unavailable clocks abort the week',async()=>{
  for(const error of [new DOMException('stop','AbortError'),Error('signin')]){
    const {request,calls}=mock({preview:()=>{throw error}});
    await assert.rejects(checkTestWeek(request,now));
    assert.equal(calls.length,1);
  }
  await assert.rejects(checkTestWeek(mock({enabled:null}).request,now),/unavailable/);
});
