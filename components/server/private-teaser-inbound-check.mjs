/** Temporary, manually triggered ingress check. No game, DB, group posts or arbitrary text.
 * Must be called only after original non-admin webhook authentication. */
export function createPrivateTeaserInboundCheck({recipient,expiresAt,now=Date.now,onDiagnostic=()=>{}}={}){
 if(!Number.isSafeInteger(recipient)||recipient<=0||!Number.isSafeInteger(expiresAt)||typeof now!=='function')throw Error('Explicit inbound check scope required');
 const report=phase=>{try{onDiagnostic(phase);}catch{}};
 const seen=new Set();
 return async (u,api)=>{
  const m=u?.message;
  if(typeof m?.text!=='string'||!/^\/pinecheck(?:@[a-z0-9_]+)?$/i.test(m.text.trim()))return false;
  if(now()>=expiresAt)return true;
  if(m.chat?.type!=='private'){report('not-private');return true;}
  if(m.from?.id!==recipient||m.chat.id!==recipient){report('recipient-mismatch');return true;}
  if(m.from?.is_bot!==false||m.sender_chat||m.forward_origin||!Number.isSafeInteger(u.update_id)||u.update_id<0){report('message-rejected');return true;}
  if(seen.has(u.update_id)||seen.size>=100)return true;
  seen.add(u.update_id);report('inbound-confirmed');
  try{const sent=await api('sendMessage',{chat_id:recipient,text:'🍍 Private inbound check passed. Your message reached the existing bot.',disable_notification:true});
   report(sent?.chat?.id===recipient&&sent.chat.type==='private'?'sent':'send-unconfirmed');
  }catch{report('send-unconfirmed');}
  return true;
 };
}
