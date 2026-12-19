/** Entry point for actual verified Telegram webhook only. Test recipient and round
 * explicit, short expiry. Stage relay cannot set destination or arbitrary text. */
const textByKind=Object.freeze({recorded:'Your guess is recorded. Watch for the host’s reveal.',passed:'Pass recorded.'});
const event=e=>typeof e==='string'&&/^telegram:[0-9]{1,16}$/.test(e);
const claim=c=>typeof c==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(c);
export function createPrivateTeaserTrialBot({recipient,roundId,testGroupId,expiresAt,now=Date.now,onDiagnostic=()=>{}}={}){
 if(!Number.isSafeInteger(recipient)||recipient<=0||typeof roundId!=='string'||!/^[a-z0-9-]{1,64}$/.test(roundId)||!Number.isSafeInteger(expiresAt)||typeof now!=='function'||typeof testGroupId!=='string'||!/^-[1-9][0-9]+$/.test(testGroupId))throw Error('Explicit private test scope required');
 const report=phase=>{try{onDiagnostic(phase);}catch{}};
 return async (u,{api,relay}={})=>{
  const m=u?.message;
  if(!m||m.chat?.type!=='private'||m.chat.id!==recipient||m.from?.id!==recipient||m.from.is_bot!==false||m.sender_chat||m.forward_origin||typeof m.text!=='string')return false;
  // A single explicitly bound trial can accept short /guess and /pass commands.
  // The authoritative round is inserted server-side; stale explicit round codes are rejected.
  const input=m.text.trim();
  let canonical;
  if(input==='/pass'||input==='/pass '+roundId)canonical='/pass '+roundId;
  else if(input.startsWith('/guess '+roundId+' '))canonical=input;
  else if(input.startsWith('/guess ')){
   const guess=input.slice(7).trim();
   if(!guess||/^[a-z0-9-]+-\d{4}-\d{2}-\d{2}(?:\s|$)/i.test(guess)){report('command-mismatch');return false;}
   canonical='/guess '+roundId+' '+guess;
  }else{report('command-mismatch');return false;}
  report('matched');
  if(now()>=expiresAt||!Number.isSafeInteger(u.update_id)||u.update_id<0||m.text.length>512||typeof api!=='function'||typeof relay!=='function')return true;
  const eligible=async()=>{const member=await api('getChatMember',{chat_id:testGroupId,user_id:recipient});return member?.user?.id===recipient&&member.user.is_bot===false&&['member','administrator','creator'].includes(member.status);};
  let intent;
  try{
   if(!await eligible()){report('membership-denied');return true;}report('membership-ok');
   const result=await relay({op:'intake',update:{update_id:u.update_id,message:{chat:{id:recipient,type:'private'},from:{id:recipient,is_bot:false},text:canonical}}});
   if(result?.ok!==true||!result.reply){report(result?.ok===true?'no-queued-reply':'relay-rejected');return true;}report('reply-claimed');
   const x=result.reply;
   if(!event(x.eventId)||!claim(x.claim)||!Object.hasOwn(textByKind,x.kind))return true;
   intent={eventId:x.eventId,claim:x.claim};
   if(!await eligible()){await relay({op:'finish',...intent,outcome:'failed'});return true;}
   const ready=await relay({op:'ready',...intent});if(ready?.ok!==true||ready.ready!==true){report('not-ready');return true;}report('ready');
   let outcome='uncertain';
   try{
    const sent=await api('sendMessage',{chat_id:recipient,text:textByKind[x.kind],disable_notification:true});
    if(sent?.chat?.id===recipient&&sent.chat.type==='private'&&Number.isSafeInteger(sent.message_id)&&sent.message_id>0)outcome='sent';
   }catch{/* No blind retry for ambiguous network delivery. */}
   await relay({op:'finish',...intent,outcome});report(outcome==='sent'?'sent':'send-uncertain');
  }catch{report('request-failed');/* No private data, answer, or raw errors logged. */}
  return true;
 };
}
