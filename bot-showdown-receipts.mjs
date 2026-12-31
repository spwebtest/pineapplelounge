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
