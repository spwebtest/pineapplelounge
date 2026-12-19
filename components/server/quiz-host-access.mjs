/** Bind a verified account and format capability to a trusted, server-selected quiz session.
 * This is a server-side helper, not a route. No publishing or Telegram capability.
 * A full owner still needs session assignment. Never accept session or scope from client data. */
export function createQuizHostAccess({authorize,lookupSessionGrant,sessionId,quizScope}={}){
 const validId=id=>typeof id==='string'&&/^[a-z0-9-]{1,80}$/.test(id);
 if(typeof authorize!=='function'||typeof lookupSessionGrant!=='function'||!validId(sessionId)||!validId(quizScope))throw Error('Trusted quiz session configuration required');
 return async function verifyHost(authorization){
  try{
   const verified=await authorize(authorization,'host-quiz',quizScope);
   if(verified?.allowed!==true||typeof verified.owner!=='string'||!verified.owner)return false;
   return await lookupSessionGrant({sessionId,owner:verified.owner})===true;
  }catch{return false;}
 };
}
