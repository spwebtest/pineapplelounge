// Original project only. Each authenticated clock invocation owns one diagnostic
// record. No tokens, raw Telegram responses, user IDs or content in diagnostics.
export function createTrialTransport({token,releaseAt,closeAt,until,fetcher=fetch,now=Date.now,openingPhoto}={}){
 if(typeof token!=='string'||token.length<25||![releaseAt,closeAt,until].every(Number.isSafeInteger)||
    releaseAt>=closeAt||until<=closeAt||until-closeAt>3600000||until-releaseAt>86400000||
    typeof fetcher!=='function'||typeof now!=='function')throw Error('Invalid trial configuration');
 let last='not_attempted';
 const fail=code=>{last=code;throw Error('Isolated send unconfirmed');};
 return Object.freeze({
  diagnostic:()=>last,
  async api(method,body,{canDispatch,kind}={}){
   const t=now();
   if(method!=='sendMessage'||!Number.isSafeInteger(t)||t<releaseAt||t>=until||
    body?.chat_id!==-1003721235759||body.message_thread_id!==806||body.disable_notification!==true||
    typeof body.text!=='string'||!body.text.trim()||body.text.length>4096||
    Object.keys(body).sort().join(',')!=='chat_id,disable_notification,message_thread_id,text')return fail('guard_denied');
   if(kind==='start'&&openingPhoto&&body.text.length<=1024){
    const guard=async()=>now()>=releaseAt&&now()<closeAt&&await canDispatch()===true&&now()<closeAt;
    try{
     const photo=await openingPhoto({token,text:body.text,canDispatch:guard,telegramFetch:fetcher});
     if(photo){last='confirmed_photo';return photo;}
     // No upload was attempted if storage was unavailable. Keep the game playable.
     if(!await guard())return fail('guard_denied');
    }catch{return fail('photo_unconfirmed');}
   }
   let response,data;
   try{
    response=await fetcher('https://api.telegram.org/bot'+token+'/sendMessage',{method:'POST',headers:{'Content-Type':'application/json'},
     body:JSON.stringify(body),signal:AbortSignal.timeout(6000),redirect:'error'});
   }catch(e){return fail(e?.name==='TimeoutError'?'timeout':'network_error');}
   try{data=await response.json();}catch{return fail('unreadable_response');}
   if(data?.ok===false){
    const code=data.error_code;
    return fail([400,401,403,404,429].includes(code)?'rejected_'+code:'rejected');
   }
   if(!response.ok||data?.ok!==true)return fail('invalid_response');
   const m=data.result;
   if(m?.chat?.id!==body.chat_id||m.message_thread_id!==body.message_thread_id||
      !Number.isSafeInteger(m.message_id)||m.message_id<=0)return fail('receipt_mismatch');
   last='confirmed';
   return {chat:{id:m.chat.id},message_thread_id:m.message_thread_id,message_id:m.message_id};
  }
 });
}
