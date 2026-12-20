// A short server-selected game. The client cannot set dates or destinations.
export function testScope(config){
 const {environment,enabled,roundId,opensAt,deadline,until}=config;
 if(environment!=='isolated-test'||enabled!==true||!/^hot-cold-[a-z0-9-]{1,50}$/.test(roundId)||
   ![opensAt,deadline,until].every(Number.isSafeInteger)||opensAt<0||deadline<=opensAt||
   until-deadline!==300000||until-opensAt>7200000)throw Error('Invalid game window');
 return Object.freeze({environment,roundId,opensAt,deadline,until,testChatId:-1003721235759,topicId:806});
}
