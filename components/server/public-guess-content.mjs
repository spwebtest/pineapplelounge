/** Trusted host-side content preparer for an isolated public guess round.
 * No upload, URL fetching, scheduling or publication. The caller must independently
 * verify the asset was approved for publication; a Telegram file_id is not an approval.
 * Never return the private definition to a member-facing browser. */
const formats=Object.freeze({
 riddle:'Daily Teaser',toybox:'Throwback Toybox',catchphrase:'Catchphrase',
 'where-scotty':"Where’s Scotty?",'guess-movie':'Guess the Movie',
 'word-scramble':'Word Scramble','missing-letters':'Missing Letters',
 'whats-missing':"What’s Missing?"
});
const text=(v,max)=>typeof v==='string'&&v.trim()&&v.length<=max?v.trim():null;
const normalize=v=>v.normalize('NFKC').trim().replace(/\s+/gu,' ').toLowerCase();
const photoId=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{20,512}$/.test(v);
const imageFormats=new Set(['toybox','catchphrase','where-scotty','whats-missing']);
const instructions='Type your guesses right here in this topic. You can guess more than once. No private messages or commands needed!';
export function preparePublicGuessContent({format='riddle',question,answer,variants=[],photo=null}={}){
 if(!Object.hasOwn(formats,format)||!text(question,1000)||!text(answer,256)||!Array.isArray(variants)||variants.length>20||variants.some(v=>!text(v,256)))throw Error('Invalid public guess content');
 if(photo!==null&&(!photo||photo.approved!==true||photo.source!=='telegram-file-id'||!photoId(photo.fileId)))throw Error('Approved Telegram photo required');
 if(imageFormats.has(format)&&photo===null)throw Error('This format requires an approved photo');
 const body='🍍 PINEAPPLE GAMES — '+formats[format].toUpperCase()+'\n\n'+question.trim()+'\n\n'+instructions;
 if(photo&&body.length>1024)throw Error('Photo caption is too long');
 const accepted=[...new Set([normalize(answer),...variants.map(normalize)])];
 if(accepted.some(a=>!a||a.length>256))throw Error('Invalid normalized answer');
 // Host must review the photo, caption, alternative answers and facts; never claim automatic fact-checking.
 const preview=Object.freeze({format,title:formats[format],caption:body,hasPhoto:photo!==null});
 const privateRound=Object.freeze({answer:accepted[0],variants:Object.freeze(accepted.slice(1))});
 return Object.freeze({preview,privateRound,question:question.trim(),photoId:photo?.fileId??null});
}
/** Fixed destination is supplied by the trusted webhook adapter, never by a player's message. */
export function createPublicGuessQuestion({testChatId,topicId,question,questionPhotoId=null,format=null}={}){
 if(!Number.isSafeInteger(testChatId)||testChatId>=0||!Number.isSafeInteger(topicId)||topicId<=0||!text(question,1000))throw Error('Invalid question destination or text');
 if(format!==null&&!Object.hasOwn(formats,format))throw Error('Invalid format');
 if(questionPhotoId!==null&&!photoId(questionPhotoId))throw Error('Invalid Telegram photo reference');
 if(imageFormats.has(format)&&questionPhotoId===null)throw Error('Missing approved image');
 const title=format===null?'PUBLIC GUESS TEST':formats[format].toUpperCase();
 const body='🍍 PINEAPPLE GAMES — '+title+'\n\n'+question.trim()+'\n\n'+instructions;
 const common={chat_id:testChatId,message_thread_id:topicId,disable_notification:true};
 if(questionPhotoId!==null){
  if(body.length>1024)throw Error('Photo caption is too long');
  return Object.freeze({method:'sendPhoto',payload:Object.freeze({...common,photo:questionPhotoId,caption:body})});
 }
 return Object.freeze({method:'sendMessage',payload:Object.freeze({...common,text:body})});
}
export const publicGuessFormats=formats;
