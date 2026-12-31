// Labels only. The verified Telegram webhook owns the private routing map.
export const topicLabels=Object.freeze({
  any:'Any topic',main:'Main Chat',games:'Pineapple Games',themes:'Daily Themes',polls:'Game polls',
  cjs:'CJ’s',afterdark:'Afterdark',ecclesia:'Ecclesia',socials:'Independent socials'
});
export const liveTopics=Object.freeze(['main']);
export const builtins=Object.freeze([
  ['commands','Member commands available here'],['help','Show member commands'],
  ['topics','Where the bot posts'],['menu','Main menu'],['start','Open the main menu'],
  ['heypineapple','Open the main menu'],['rules','Group rules'],['links','Useful links'],
  ['forms','Community forms'],['events','Events menu'],['schedule','List upcoming events'],
  ['weekend','This weekend'],['nextweekend','Next weekend'],['clubs','Browse events by club'],
  ['clubwebsites','Club websites'],['faq','FAQ in Pineapple Games when enabled'],
  ['lock','Lock In answer · private game chat only'],['pass','Skip · private game chat only']
]);
export const reserved=Object.freeze([...builtins.map(([key])=>key),
  'close','pintest','themetest','topicid','pinehotcold','pinereveal']);
export const commandMediaPattern=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\.(jpg|png|mp4)$/;
export function identifyCommandFile(bytes){
  const str=(i,n)=>String.fromCharCode(...bytes.slice(i,i+n));
  if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return 'jpg';
  if(str(0,8)==='\x89PNG\r\n\x1a\n')return 'png';
  if(str(4,4)==='ftyp'&&/^(?:iso[2-9m]|mp4[12]|avc1|M4V |MSNV|dash)/.test(str(8,4)))return 'mp4';
  return '';
}
export const mediaTypes=Object.freeze({jpg:'image/jpeg',png:'image/png',mp4:'video/mp4'});
