// The authenticated server selects a single approved card. Ignore stale
// browser indexes. Older worker responses remain compatible during rollout.
const text=(value,max)=>typeof value==='string'&&!!value.trim()&&[...value].length<=max;
export function libraryCard(state,legacy){
 if(!state||typeof state.card!=='string')return null;
 if(!Object.hasOwn(state,'content'))return legacy.find(item=>item.id===state.card)||null;
 const item=state.content;
 if(!item||item.id!==state.card||!/^q(?:[0-9]{2}|-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/.test(item.id)||
    !text(item.type,60)||!text(item.prompt,480)||!text(item.answer,128)||
    !Array.isArray(item.aliases)||item.aliases.length>20||!item.aliases.every(a=>text(a,128)))return null;
 return {id:item.id,type:item.type,prompt:item.prompt,answer:item.answer,aliases:item.aliases};
}
