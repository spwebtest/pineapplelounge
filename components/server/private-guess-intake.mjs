/** Test-only Telegram message adapter prototype. No webhook registration, network, storage,
 * real membership check or outbound posting. Caller verifies webhook secret independently
 * and must supply trusted test-group configuration and server time, never request-body flags.
 * The only possible reply target is the initiating member's own private chat. */
const safeId = value => Number.isSafeInteger(value) && value > 0;
const parse = text => {
  if (typeof text !== 'string' || text.length > 512) return null;
  const value=text.trim();
  const guess=/^\/guess\s+([A-Za-z0-9_-]{1,64})\s+([^\r\n]+)$/u.exec(value);
  if (guess && guess[2].trim()) return {roundId:guess[1],guess:guess[2].trim()};
  const pass=/^\/pass\s+([A-Za-z0-9_-]{1,64})$/u.exec(value);
  return pass?{roundId:pass[1],pass:true}:null;
};
export function createPrivateGuessIntake({enabled=false,testGroupId,verifyTestMember,getSessionForRound,serverNow=Date.now}={}) {
  if (typeof enabled!=='boolean') throw new TypeError('Invalid intake configuration');
  if(enabled && (typeof testGroupId!=='string'||!/^-[1-9]\d*$/u.test(testGroupId)||typeof verifyTestMember!=='function'||typeof getSessionForRound!=='function'||typeof serverNow!=='function'))
    throw new TypeError('Test group and trusted dependencies required');
  return async function intake(update,{verifiedWebhook=false}={}) {
    if(!enabled || verifiedWebhook!==true || !update || !Number.isSafeInteger(update.update_id)||update.update_id<0) return null;
    const message=update.message;
    if(!message||message.chat?.type!=='private'||!safeId(message.from?.id)||message.from.is_bot||message.sender_chat||message.chat.id!==message.from.id) return null;
    const command=parse(message.text);
    if(!command) return null; // regular messages, edits and group chats stay untouched
    const playerId=String(message.from.id);
    if(await verifyTestMember({testGroupId,playerId})!==true) return null;
    const session=await getSessionForRound(command.roundId);
    const result=session?await session.submit({...command,playerId,eventId:'telegram:'+update.update_id,now:serverNow()}):{status:'wrong-round'};
    const messages={
      recorded:'Your guess is recorded. Watch for the host’s reveal.',
      passed:'Pass recorded.',
      locked:'You have already used your permitted attempts.',
      closed:'This round is closed.',
      'wrong-round':'That round is not currently accepting guesses.',
      'pass-disabled':'Passing is not enabled for this round.',
      invalid:'That submission is not valid.',
      'event-conflict':'That submission could not be recorded.'
    };
    return Object.freeze({privateChatId:message.chat.id,text:messages[result.status]??'That submission could not be recorded.'});
  };
}
