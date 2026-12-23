// Read the worker's preview for each UK calendar day. It owns the selection
// rules (including weighted choices, seasonal dates and private media checks).
const clock=new Intl.DateTimeFormat('en-GB',{
  timeZone:'Europe/London', year:'numeric', month:'2-digit', day:'2-digit',
  hour:'2-digit',minute:'2-digit',hourCycle:'h23'
});
export function weekAt(now){
  const parts=Object.fromEntries(clock.formatToParts(now).map(p=>[p.type,p.value]));
  const midnight=Date.parse(parts.year+'-'+parts.month+'-'+parts.day+'T00:00:00Z');
  return {
    time:parts.hour+':'+parts.minute,
    dates:Array.from({length:7},(_,i)=>new Date(midnight+i*86400000).toISOString().slice(0,10))
  };
}
const validTime=t=>typeof t==='string' && /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(t);
const problems=new Map([
  ['No approved calendar theme',['gap','No approved theme','Choose a theme or set a weekday rule.']],
  ['Posting switched off for this weekday',['off','Day switched off','Weekday rule']],
  ['Calendar override cancelled',['off','Cancelled','Calendar override']],
  ['Multiple approved calendar themes for this date',['review','Conflicting entries','Keep one approved calendar theme.']],
  ['Multiple Ready fixed-date occasions; schedule one manually',['review','Two or more occasions','Choose one in the calendar.']],
  ['No eligible Ready theme with usable artwork in the configured rule',['review','No eligible theme','Check dates, captions and artwork.']]
]);
function line(date,time,kind,title,note){return {date,time,kind,title,note}}
function review(date,time){return line(date,time,'review','Could not check','Try the preview again.')}
function recorded(date,time,row){
  if(row.status==='posted')return line(date,time,'posted','Posted',row.pinned?'Pinned in the test group':'Check pin status in posting history.');
  if(row.status==='cancelled')return line(date,time,'off','Already skipped','See posting history for the reason.');
  if(row.status==='failed')return line(date,time,'review','Post failed','Check posting history.');
  return line(date,time,'review','Delivery unconfirmed','Check the test topic before retrying.');
}
function forecast(date,time,result){
  if(result?.status==='cancelled'||result?.status==='failed'){
    const hint=problems.get(result.reason);
    if(hint)return line(date,time,...hint);
    return line(date,time,'review','Check posting rules','Review the calendar and artwork.');
  }
  if(result?.date!==date || !['rule','calendar'].includes(result.source))return review(date,time);
  if(result.has_artwork!==true)return line(date,time,'review','Missing artwork','Add a photo to the calendar entry.');
  if(typeof result.caption!=='string'||!result.caption.trim()||result.caption.length>1024)
    return line(date,time,'review','Check caption','Use 1 to 1,024 characters.');
  const title=typeof result.title==='string'&&result.title.trim()?result.title.trim():'Daily theme';
  return line(date,time,'planned',title,result.source==='calendar'?'Calendar entry':'Automatic choice');
}
export async function checkTestWeek(request,now=Date.now(),start){
  const {dates:windowDates,time:current}=weekAt(now);
  const dates=start?weekAt(Date.parse(start+'T12:00Z')).dates:windowDates;
  if(start&&(start!==dates[0]||start<windowDates[0]))throw Error('invalid-start');
  const get=async(table,filter)=>{
    const result=await request('/rest/v1/'+table+'?'+filter);
    if(!Array.isArray(result))throw Error('unavailable');
    return result;
  };
  const [settings,hub]=await Promise.all([
    get('daily_theme_post_settings','id=eq.true&select=destination,main_enabled,enabled,posting_time,timezone'),
    request('/rest/v1/rpc/pine_hub_v1',{action:'read'})
  ]);
  const s=settings[0];
  if(settings.length!==1||!validTime(s?.posting_time)||s.timezone!=='Europe/London'||
    typeof s.enabled!=='boolean'||typeof hub?.jobs?.themes!=='boolean')throw Error('unavailable');
  if(s.destination!=='test'||s.main_enabled!==false)throw Error('not-test');
  const mainTime=s.posting_time.slice(0,5);
  const active=s.enabled&&hub.jobs.themes;
  const [events,history]=await Promise.all([
    get('community_events','category=eq.Daily%20Themes&approval_status=eq.Approved&event_date=gte.'+dates[0]+
      '&event_date=lte.'+dates[6]+'&select=id,event_date,title,theme_id,updated_at'),
    get('daily_theme_post_history','destination=eq.test&post_date=gte.'+dates[0]+
      '&post_date=lte.'+dates[6]+'&select=post_date,status,pinned,theme_id')
  ]);
  const ids=events.map(e=>String(e.id));
  if(ids.some(id=>!/^[a-z0-9-]+$/i.test(id)))throw Error('unavailable');
  const overrides=ids.length?await get('daily_theme_post_overrides',
    'event_id=in.('+ids.join(',')+')&select=event_id,posting_time,cancelled'):[];
  const rows=[];
  for(const date of dates){
    const matches=events.filter(event=>event.event_date===date);
    const override=matches.length===1?overrides.find(o=>o.event_id===matches[0].id):null;
    const time=override?.posting_time?.slice(0,5)||mainTime;
    const saved=history.find(h=>h.post_date===date);
    if(saved){rows.push({...recorded(date,time,saved),recorded:true,themeId:saved.theme_id});continue}
    if(!validTime(time)){rows.push(review(date,mainTime));continue}
    if(matches.length>1){rows.push(line(date,time,...problems.get('Multiple approved calendar themes for this date')));continue}
    if(override?.cancelled){rows.push(line(date,time,...problems.get('Calendar override cancelled')));continue}
    if(date===windowDates[0]&&current>=time){
      rows.push(line(date,time,'review',current===time?'Due now':'Time passed','No delivery recorded yet. Refresh to check.'));
      continue;
    }
    // The worker only forecasts the next seven UK days. Later dates show
    // saved calendar entries and weekday rules without guessing the result.
    const event=matches[0];
    if(date>windowDates[6]){
      rows.push(event?{...line(date,time,'calendar',event.title,'Saved in calendar'),eventId:event.id,updated:event.updated_at}:
        line(date,time,'later','Outside preview','Calendar only'));
      continue;
    }
    try{
      const result=await request('/functions/v1/pineapple-daily-theme-post',{action:'preview',date});
      const item=forecast(date,time,result);
      if((event && (item.kind==='gap'||item.kind==='planned'&&result.source!=='calendar'))||
         (!event && result?.source==='calendar'))rows.push(review(date,time));
      else rows.push({...item,eventId:event?.id,updated:event?.updated_at,source:result?.source});
    }catch(e){
      if(['AbortError','TimeoutError'].includes(e.name)||e.message==='signin')throw e;
      rows.push(review(date,time));
    }
  }
  return {active,mainTime,rows};
}
