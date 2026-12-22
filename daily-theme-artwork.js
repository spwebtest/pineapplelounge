// Original and resized copies of the same Daily Themes uploads, paired by
// unique original filename within the verified batch. Fingerprint prefixes
// group previews only. Writes always use a full authenticated storage path.
window.PineThemeArt=(()=>{
 'use strict';
 const pairs=[
  ["b140d98fa2aa01f4c502", "1eb34e5eb46553ce9cfc"],
  ["163867b4d0d6bc77a978", "08a5ff88bad0f78b166d", "Tits or Tattoos Tuesday"],
  ["262d6783dab64ea6b4d1", "17bcc7a4d9442c32af39", "Wiggle Wednesday"],
  ["235aee4b1896b579462f", "be19ba6662c8ad99534c", "Sunday Confessions"],
  ["8bdb9f9648e62b1717b8", "2f07ec2943f3dcf06d80", "Throwback Sunday"],
  ["2263ac2725a1632393d3", "14c9ad61fae1c4824347"],
  ["41c103aea25f83c0de4e", "2dadb84f0ba23668eb92", "Mono Monday"],
  ["090d90eacc1652ec950c", "9ad6d94d96dabdaad798"],
  ["409c74369e7fa8ccc6c3", "76c25d7e4d7e2faa91f6"],
  ["18a0d0785e5db3205d55", "ff788112833e27e0179b", "Mono Monday"],
  ["e0d60bdc2737f4688d82", "a34bc2dac682be55cc53", "Tits-In Tuesday"],
  ["e6b768d51dad10977330", "fe78f7aa52df4684237c", "Alternatively Scale Thursday"],
  ["26568911b687c78ab8a2", "942eecfb5a92ca47f30d"],
  ["7e17ac9c4f89ded32982", "594e658473898e4e8a34"],
  ["bef42eadc303d86e6fad", "ff26551c69ad06e95d4b", "Friday Fishing"],
  ["6726201ba9022ef8d4e3", "21c771f336b2c14f63a5", "Straps and Buckles Saturday"],
  ["4f95354e6f3b627aeac6", "5338178a4603481004f3"],
  ["b88aeb0d4dd1ee43dd1b", "2cde482fa3f24fc48cc6", "Toys Out Thursday"],
  ["c91877bc2ff43b56313d", "cfb75cb3ac0fabcd3bfb", "Mischief Monday"],
  ["9bd4774cb56e76dcb753", "4465d67f3ad1ab792435", "Wacky Wednesday"],
  ["fccdd8f0f8a1b5655458", "ed1b5cce98ec2a82864d"],
  ["7e7ce208c41caa7e687e", "4bf71cf9f8804ccb8d97"],
  ["735818afd21cfbb69a93", "050fd2cc66f2f223efff"],
  ["64959f36b9160b2f5a9c", "5f2d8f792d03556de1bf", "Fruity Friday"],
  ["b288580a9fe53a1f4da6", "7f72e55cb413faf0c4d7", "Socks and Stockings Saturday"],
  ["3ce6cec6413b64efcaac", "24078c8277674fd11b99", "Silky Sunday"],
  ["326c0f4e8a147a04c88d", "fc355f248dd1b60e572a", "Thirst Trap Thursday"],
  ["af05c42184c155979e8e", "674d8d13572d081596b6", "Legs Friday"],
  ["ad94796c7f16ce9855a5", "2824e4b788b585faeb0a"],
  ["7471398d9ed3d6d8f7cd", "fe913d28d2670a5eac7d", "Fetish Friday"],
  ["74c70daa61b1ef4e8a07", "2fe579b535680e4014fa", "Misbehave Monday"],
  ["4261a52af3b5502f25a4", "aaaecf484cd6ff8b88c1"],
  ["2c52e0c6b494b238022d", "f37ddf3f963674abb033", "Motivated Monday"],
  ["04ba9e2759769b5c6175", "c6ed8ba526010ee0c157"],
  ["11ac18849a36ee62ecc2", "17b635a8001a68bd58ce"],
  ["c8269a21d3d48f19dfdc", "8e49f60d265b078fc210"],
  ["0c817c84b9c1e02ff9ad", "2fbb504499e8c911c112", "Shadows Saturday"],
  ["28346cb4d939f1c48f28", "dc2b7c5613f5907a1c9e", "Spicy Sunday"],
  ["d68d2fed4f4b954b627f", "12b180efa01f7e920567"],
  ["505881fd0ab72bf839bb", "67da68e880f1899cf4ea"],
  ["bb9f2738fb7422ee6856", "35b8d64e874ed69ede5b", "Mono Monday"],
  ["1bf3eda72aa64e371720", "6837709cb28621446f69", "Socks and Stockings Saturday"],
  ["cdba962aef048b0e6b2c", "639a4086d0a1c522f372", "Fella Friday"],
  ["c17f96662079bbcd7330", "6bb8291fb4dcfdf0c587", "Switch Saturday"],
  ["e8fbe97f560533ecc19b", "7ff6a04f976aa46f5bd5", "Spank Me Saturday"],
  ["428033c45a0b1a41a3f7", "6e7e591c5fe9263c392d"],
  ["6240024f115817b09ad2", "cbaa73b858135b852fce", "Wish Wednesday"],
  ["ffa75fcdf6cc1a36633e", "cd826f46cdbaec3865fc"],
  ["c2678084103cef52ed8b", "91866f9bab393daf696f"],
  ["b14f9e3a755f9a77e214", "45a113063fbf52346bd6", "Thighs Thursday"],
  ["1c7fabb919904e9c3f51", "ab5c28ab992710618f12", "Ink & Shadows Monday"],
  ["dfb04386e4a57ce980c9", "15637424b1eaa97687a0", "Thong Thursday"],
  ["8576540b94c717473460", "2cafe7a4c107363601a8"],
  ["e156b4f5fb69bc0dfc56", "9551fc1bf3280ebe460e", "Wear It Wednesday"],
  ["9ae3346f13711c03fed2", "77f6d2a4d9ca8aeb6814"],
  ["9f879fb996460d12e3c0", "794df21d774d78802bd1"],
  ["32f213a9d7f8bc9db904", "4dc3c9317a6b3cd4a472", "Fur Thursday"],
  ["bc67010183fb36417930", "e384d4090aa58b031a73"],
  ["9d24c32d9d99b8943ebe", "baef8b04772fda0eac1f", "Silky Sunday"],
  ["271d4970edd17755b339", "090546cd482a10600203"],
  ["b8f00233b2da6666be60", "031a713977bbfe7b33ff"],
  ["ca37f103aa935f3c39b8", "c31ae7af9c4ee6449b47"],
  ["f33cc289e95eca4a2fa7", "dbcbcada89f598566b48", "Kiss and Wink Wednesday"],
  ["5441c9ba487e064d114d", "655645dc0713e0640e93", "Showtime Saturday"],
  ["bef08ee160143a4a4da3", "3e133c9ac79a788c862d", "Wish Wednesday"],
  ["b3bfb0feb33e2702439c", "4769a493a262aa9e8ff2", "Friday Fishing"],
  ["d72c7a93f4ed13b0d9db", "b185f2e598f7f46fba71", "Fruity Friday"]
 ];
 const originals=new Map(pairs.map(([a,b])=>[a,b]));
 const suggestions=new Map(pairs.filter(p=>p[2]).map(([,b,title])=>[b,title]));
 // Additional unpaired originals. A title helps review but never selects a target.
 for(const [key,name] of Object.entries({
  "c1b18e103d17fc18dd60": "Seduce Me Sunday",
  "7f03e0d4961f7b1ab9e0": "Magnetic Monday",
  "2fb8566803023a64bcbb": "Throwback Sunday"
}))suggestions.set(key,name);
 const prefix=name=>name.split('/').pop().match(/^[a-f0-9]{64}(?:-|[.])/i)?.[0].slice(0,20);
 const key=name=>{const p=prefix(name);return originals.get(p)||p||name};
 const clean=name=>name.replace(/^[a-f0-9]{64}-?/i,'').replace(/(?:[.](jpg|jpeg|webp|png))+$/i,'').replace(/[_-]+/g,' ').trim();
 const norm=s=>String(s).toLowerCase().replace(/[^a-z0-9]/g,'');
 function queue(user,rows,inbox,loose){
   const own=rows.filter(r=>r.owner_id===user);
   const saved=new Map();
   for(const row of own){
     for(const ref of [...(row.artwork||[]),...(row.variations||[]).flatMap(v=>v.art||[]),...(row.seasonal_artwork||[]).flatMap(v=>v?.art||[])]){
       if(typeof ref!=='string'||!ref.startsWith('media:'+user+'/'))continue;
       const k=key(ref);
       if(!saved.has(k))saved.set(k,new Set());
       saved.get(k).add(row.id);
     }
   }
   const all=new Map();
   // Prefer linking an existing private file over uploading another copy.
   for(const [items,local] of [[loose,true],[inbox,false]]){
     for(const entry of items){
       const name=entry.name;
       if(!entry.id||!name||name.includes('/')||!/[.](png|jpe?g|webp)$/i.test(name))continue;
       const k=key(name),prev=all.get(k);
       if(prev){prev.copies++;continue}
       const path=local?user+'/unassigned/loose/'+name:'daily-theme-artwork/'+name;
       const label=suggestions.get(k)||clean(name);
       const candidates=own.filter(r=>norm(r.name).length>3&&norm(r.name)===norm(label));
       const linked=saved.get(k)||new Set();
       all.set(k,{entry,local,path,linked,label,identified:suggestions.has(k),candidates,copies:1});
     }
   }
   return [...all.values()].sort((a,b)=>Number(!!a.linked.size)-Number(!!b.linked.size)||b.candidates.length-a.candidates.length||a.label.localeCompare(b.label));
 }
 function privateMedia(r){
   if(!r.owner_id)return [];
   const prefix='media:'+r.owner_id+'/';
   return [...(r.artwork||[]),...(r.variations||[]).flatMap(v=>v.art||[])]
     .filter(ref=>typeof ref==='string'&&ref.startsWith(prefix)&&ref.length>prefix.length);
 }
 function validWindow(r){
   if(r.register!=='Seasonal')return true;
   const valid=x=>typeof x==='string'&&/^\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse('2000-'+x+'T00:00:00Z'))&&new Date('2000-'+x+'T00:00:00Z').toISOString().slice(5,10)===x;
   return valid(r.season_start)&&valid(r.season_end);
 }
 function stage(r){
   if(!privateMedia(r).length)return 'missing';
   if(!r.description?.trim()||!r.telegram_caption?.trim()||!validWindow(r))return 'details';
   return r.is_ready===true?'ready':'review';
 }
 function regularPhoto(r,day){
   return r.register==='Regular'&&r.type!=='Social / mixed format'&&r.day===day&&stage(r)==='ready';
 }
 function ruleChoices(rows,owner,day,includeAdults){
   return rows.filter(r=>r.owner_id===owner&&r.day===day&&r.type!=='Social / mixed format'&&stage(r)==='ready'&&
     (r.register==='Regular'||(r.register==='Adults-only'&&includeAdults)||
      (r.register==='Seasonal'&&r.season_start!==r.season_end)));
 }
 return Object.freeze({queue,privateMedia,validWindow,stage,regularPhoto,ruleChoices});
})();
