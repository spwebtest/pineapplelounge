// Keep Telegram poll IDs as exact strings. The relay matches this ID to a
// receipt from the fixed Test destination. No player or vote data crosses it.
export const validPollId=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(id);

export function finalShowdown(update,verified){
  const p=update?.poll;
  if(verified!==true||!Number.isSafeInteger(update?.update_id)||update.update_id<0||update.poll_answer||
     !validPollId(p?.id)||p.is_closed!==true||p.is_anonymous!==false||
     p.type!=='regular'||p.allows_multiple_answers!==false||
     !Array.isArray(p.options)||p.options.length!==2||
     typeof p.question!=='string'||!p.question.startsWith('🍍 Showdown Saturday\n'))return null;
  return {op:'closedShowdown',params:{pollId:p.id}};
}

export function closeArgs(body,scheduled,ingress){
  if(scheduled!==true||ingress!==true||body?.op!=='closedShowdown'||
     Object.keys(body).sort().join(',')!=='op,params'||
     !validPollId(body.params?.pollId)||Object.keys(body.params).length!==1)return null;
  return [body.params.pollId];
}

export function openingId(method,confirmedPoll){
  return method==='sendPoll'&&validPollId(confirmedPoll?.id)?{pollId:confirmedPoll.id}:{};
}

// Telegram sometimes delivers the final update after the poll window.
// Only check the message claimed from the authenticated Games Test relay.
// No post, vote, attendee list or choice text is returned to the worker.
export async function confirmOverdueShowdown({rpc,stop,menu}){
 const target=await rpc({});
 if(target===null)return {ok:true,status:'idle'};
 if(!validPollId(target?.pollId)||!Number.isSafeInteger(target?.messageId)||target.messageId<1||
    Object.keys(target).sort().join(',')!==(target.inspect===true?'inspect,messageId,pollId':'messageId,pollId'))throw Error('Unexpected poll reference');
 if(target.inspect===true){
  // The weekly sender creates a poll without buttons. Temporarily exercise
  // the built-in menu, then restore the empty keyboard on that same post.
  // Only a matching poll in the original topic is accepted. Never guess
  // from a failed stop request, a blank response or an unrelated message.
  const valid=m=>m?.message_id===target.messageId&&m?.poll?.id===target.pollId&&
      m.poll.is_closed===true&&m.poll.type==='regular'&&m.poll.is_anonymous===false&&
      m.poll.allows_multiple_answers===false&&m.poll.options?.length===2;
  let first=null,restored=null;
  try{first=await menu(target.messageId,true);}catch{}
  finally{
    try{restored=await menu(target.messageId,false);}catch{}
    if(!restored){try{restored=await menu(target.messageId,false);}catch{}}
  }
  if(!valid(restored)&&!valid(first))return {ok:false,status:'no_final_poll'};
  const saved=await rpc({pollId:target.pollId,result:'telegram_message'});
  return {ok:saved===true,status:saved===true?'confirmed':'review',restored:!!restored};
 }
 const response=await stop(target.messageId);
 const data=await response.json();
 const poll=data?.result;
 let result;
 if(response.ok&&data?.ok===true&&poll?.id===target.pollId&&poll?.is_closed===true&&poll?.is_anonymous===false&&
    poll?.type==='regular'&&poll?.allows_multiple_answers===false&&poll?.options?.length===2)result='stopped';
 else if(response.status===400&&data?.ok===false&&data?.error_code===400&&
    /^Bad Request: (?:poll (?:has already been closed|is already closed|is closed|already closed|has been closed)|POLL_ALREADY_CLOSED|POLL_CLOSED|MESSAGE_POLL_CLOSED)$/i.test(data?.description))result='already_closed';
 else{
  // Report only Telegram's generic failure text to the authenticated clock.
  // No message IDs, poll contents, request URL or user details in diagnostics.
  const reason=response.status===400&&typeof data?.description==='string'?
   data.description.slice(0,95).replace(/[^a-z :_]+/gi,' ').replace(/ +/g,' ').trim():
   response.ok?'Unexpected poll confirmation':'Telegram request failed';
  return {ok:false,status:'unconfirmed',code:response.status,reason};
 }
 const confirmed=await rpc({pollId:target.pollId,result});
 return {ok:confirmed===true,status:confirmed===true?'confirmed':'review'};
}
