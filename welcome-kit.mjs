import {defaultFaq,guideLinks} from './welcome-content.mjs';

export function defaults(){
  return {
    enabled:false,faqEnabled:false,ack:false,intro:'',song:'',
    messages:[
      '🍍 Welcome to Pineapple, {name}!\n\nGrab a cuppa and have a wee look around. Start with the group rules, then say hello when you’re ready. Remember to ask in the group before sending anyone a private message.',
      '🍍 Hi {name}, welcome to the Lounge!\n\nThere’s no pressure to keep up with every chat. Have a read of the rules, pick a topic you fancy and jump in whenever you’re ready.',
      '🍍 Make yourself at home, {name}!\n\nStart with the rules and our wee guide below. Whether you’re here for the games, the socials or just a blether, you’re welcome to join in at your own pace.'
    ],
    buttons:['rules','start','activities','faq'],faq:defaultFaq.map(f=>({...f}))
  };
}
const twoAcross=buttons=>buttons.reduce((rows,b,i)=>{
  if(i%2===0)rows.push([]);
  rows.at(-1).push(b);return rows;
},[]);
export function faqRows(config){
  return twoAcross(config.faq.map(({id,label})=>({text:label,callback_data:'pw:q:'+id})));
}
export function cleanName(s){
  const value=String(s||'').normalize('NFKC').replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu,' ')
    .replace(/[@:/<>]/gu,' ').replace(/\s+/gu,' ').trim();
  return Array.from(value||'new PinePal').slice(0,65).join('');
}
export function welcomeView(config,name,index=0,sample=false){
  const buttons={
    rules:{text:'📖 Group rules',url:guideLinks.rules},
    start:{text:'👋 Getting started',url:guideLinks.start},
    activities:{text:'📅 Activities',url:guideLinks.activities},
    faq:{text:'❓ Group FAQ',callback_data:'pw:menu'}
  };
  const rows=twoAcross(config.buttons.filter(k=>k!=='faq'||sample||config.faqEnabled).map(k=>buttons[k]));
  if(config.ack)rows.push([{text:'✓ I’ve read the rules',callback_data:'pw:ack'}]);
  const greeting=config.messages[index]||config.messages[0];
  const text=(sample?'🧪 Welcome test\n\n':'')+greeting.replaceAll('{name}',()=>cleanName(name));
  return {text,rows};
}
