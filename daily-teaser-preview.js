'use strict';
(() => {
 const adapter=window.PineTeaserFixture;
 if(adapter?.mode!=='isolated-test'||typeof adapter.preview!=='function'||typeof adapter.reserve!=='function'||typeof adapter.cancel!=='function')return;
 const $=id=>document.getElementById(id);
 const day=$('day'),preview=$('preview'),reserve=$('reserve'),cancel=$('cancel'),status=$('status');
 $('example').hidden=true;$('workspace').hidden=false;
 const time=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 let current=null,busy=false;
 function render(value){
  current=value;
  $('timeline').replaceChildren();reserve.hidden=cancel.hidden=true;
  $('selection').textContent=value?({proposed:'Proposed · not saved',reserved:'Practice date saved',cancelled:'Cancelled',revoked:'Approval withdrawn'}[value.status]||'Unavailable'):'';
  $('previewDate').textContent=value?value.date+' · UK time':'';
  $('clue').textContent=value?.firstClue||'No approved teaser is available for this date.';
  if(!value)return;
  const lines=[['Open',time.format(value.releaseAt)],...value.hintTimes.map((t,i)=>['Hint '+(i+1),time.format(t)]),['Close guesses',time.format(value.closeAt)],['Reveal',value.revealMode==='scheduled'?'Scheduled at close':'Host-controlled']];
  for(const [label,at] of lines){const li=document.createElement('li'),name=document.createElement('span'),when=document.createElement('time');name.textContent=label;when.textContent=at;li.append(name,when);$('timeline').append(li);}
  reserve.hidden=value.status!=='proposed';cancel.hidden=value.status!=='reserved';
 }
 function lock(yes){busy=yes;for(const x of [day,preview,reserve,cancel])x.disabled=yes;}
 async function run(fn,message){
  if(busy)return;lock(true);status.textContent='Working…';
  try{const val=await fn();render(val);status.textContent=message(val);}
  catch{render(null);status.textContent='Could not complete practice request. Preview the date again.';}
  finally{lock(false);}
 }
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(p=>[p.type,p.value]));
 day.value=parts.year+'-'+parts.month+'-'+parts.day;
 day.addEventListener('input',()=>{render(null);$('clue').textContent='Preview the selected date.';status.textContent='';});
 preview.addEventListener('click',()=>{if(!day.reportValidity())return;run(()=>adapter.preview(day.value),v=>v?'Preview ready.':'No approved teaser. Nothing saved.');});
 reserve.addEventListener('click',()=>{if(current?.status!=='proposed'||current.date!==day.value)return;const {teaserId,revision}=current;run(async()=>{await adapter.reserve(day.value,{teaserId,revision});return adapter.preview(day.value);},v=>v?.status==='reserved'?'Saved in practice database.':'Reservation unavailable.');});
 cancel.addEventListener('click',()=>{if(current?.status!=='reserved'||current.date!==day.value||!window.confirm('Cancel this practice date? It will not be automatically replaced.'))return;run(async()=>{await adapter.cancel(day.value);return adapter.preview(day.value);},()=> 'Practice reservation cancelled.');});
})();
