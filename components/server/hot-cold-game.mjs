/** Hot or Cold: reusable server-side rehearsal, using the existing website's
 * great-circle distance and heat bands. No geocoding, network or persistence.
 * Only approved place aliases are recognised; ordinary chatter is ignored.
 * Coordinates and target definition stay on the trusted server. */
const rad=Math.PI/180;
const normalize=s=>s.normalize('NFKC').trim().replace(/\s+/gu,' ').toLowerCase();
const validId=v=>typeof v==='string'&&/^[a-z0-9-]{1,64}$/.test(v);
function coords(p){
 if(!p||!Number.isFinite(p.lat)||!Number.isFinite(p.lon)||Math.abs(p.lat)>90||Math.abs(p.lon)>180)throw Error('Invalid approved coordinates');
 return [p.lat,p.lon];
}
export function hotColdDistance(a,b){
 const [lat1,lon1]=coords(a),[lat2,lon2]=coords(b);
 const h=Math.sin((lat2-lat1)*rad/2)**2+Math.cos(lat1*rad)*Math.cos(lat2*rad)*Math.sin((lon2-lon1)*rad/2)**2;
 return 12742*Math.asin(Math.min(1,Math.sqrt(Math.max(0,h))));
}
export function hotColdRating(d){
 if(!Number.isFinite(d)||d<0)throw Error('Invalid distance');
 return d<100?'🔥🔥🔥 BOILING':d<250?'🔥🔥 VERY HOT':d<500?'🔥 HOT':d<1000?'🌡️ WARM':d<=2000?'❄️ COLD':'🥶 FREEZING';
}
export function createHotColdRound({roundId,targetId,region,places,until,now=Date.now}={}){
 if(!validId(roundId)||!validId(targetId)||typeof region!=='string'||!region.trim()||region.length>80||!Array.isArray(places)||places.length<2||places.length>200||!Number.isSafeInteger(until)||typeof now!=='function')throw Error('Invalid approved game');
 const byId=new Map(),aliases=new Map();
 for(const p of places){
  if(!validId(p?.id)||byId.has(p.id)||typeof p.label!=='string'||!p.label.trim()||p.label.length>120||!Array.isArray(p.aliases??[])||(p.aliases??[]).length>20)throw Error('Invalid approved place');
  coords(p);
  const place=Object.freeze({id:p.id,label:p.label.trim(),lat:p.lat,lon:p.lon});
  byId.set(p.id,place);
  for(const value of [p.label,...(p.aliases??[])]){
   if(typeof value!=='string'||!value.trim()||value.length>120)throw Error('Invalid place alias');
   const alias=normalize(value);
   if(aliases.has(alias)&&aliases.get(alias)!==place)throw Error('Ambiguous approved place alias');
   aliases.set(alias,place);
  }
 }
 const target=byId.get(targetId);if(!target)throw Error('Invalid target');
 let phase='draft',winner=null;
 const events=new Set(),counts=new Map(),placesGuessed=new Set(),history=[];
 const view=()=>Object.freeze({roundId,region,phase:phase==='open'&&now()>=until?'closed':phase,guesses:history.length,chart:Object.freeze([...history].sort((a,b)=>a.km-b.km).map(x=>Object.freeze({...x}))),...(phase==='revealed'?{answer:target.label}:{})});
 function start(){if(phase!=='draft'||now()>=until)return false;phase='open';return true;}
 function submit({eventId,playerId,guess}={}){
  if(phase!=='open'||now()>=until||typeof eventId!=='string'||!/^telegram:[0-9]{1,16}$/.test(eventId)||!Number.isSafeInteger(playerId)||playerId<=0||typeof guess!=='string'||guess.length>120)return null;
  const place=aliases.get(normalize(guess));if(!place||events.has(eventId)||placesGuessed.has(place.id)||(!counts.has(playerId)&&counts.size>=100)||(counts.get(playerId)??0)>=30)return null;
  events.add(eventId);counts.set(playerId,(counts.get(playerId)??0)+1);placesGuessed.add(place.id);
  const distance=hotColdDistance(target,place),correct=place.id===targetId||distance<.1;
  const feedback=Object.freeze({place:place.label,km:Math.round(distance),heat:correct?'🎉 FOUND!':hotColdRating(distance),correct});
  history.push(feedback);
  if(correct){winner=playerId;phase='closed';}
  return feedback;
 }
 function reveal(){if(!['open','closed'].includes(phase))return null;phase='revealed';return Object.freeze({answer:target.label,found:winner!==null});}
 return Object.freeze({start,submit,reveal,publicView:view});
}
