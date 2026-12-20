/** Approved immutable public metadata for the existing bot. No question, answer,
 * future hint, credential, or destination chosen by inbound requests. DB still
 * authoritatively enforces approval, revision, exact destination and time window. */
export function createDailyQueueWindow({environment,active=false,roundId,revision,testChatId,topicId,releaseAt,closeAt}={}){
 if(environment!=='isolated-test'||typeof active!=='boolean'||typeof roundId!=='string'||!/^[a-z0-9-]{1,64}$/.test(roundId)||!Number.isInteger(revision)||revision<1||!Number.isSafeInteger(testChatId)||testChatId>=0||!Number.isSafeInteger(topicId)||topicId<=0||!Number.isSafeInteger(releaseAt)||releaseAt<0||!Number.isSafeInteger(closeAt)||closeAt<=releaseAt||closeAt-releaseAt>86400000)throw Error('Explicit approved daily window required');
 const scope=Object.freeze({testChatId,topicId,roundId,revision});
 const schedule=Object.freeze({active,releaseAt,closeAt});
 return Object.freeze({scope,schedule,acceptsAt(t){return active&&Number.isSafeInteger(t)&&t>=releaseAt&&t<closeAt;}});
}
