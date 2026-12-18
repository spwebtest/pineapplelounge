const fs=require('node:fs');
const path=require('node:path');
const root='browser-preview';
const packs=JSON.parse(fs.readFileSync(path.join(root,'manifest.json'),'utf8'));
const allowed=new Set(['cjs','afterdark','ecclesia','socials']);
const seen=new Set();
for(const p of packs){if(!allowed.has(p.topic)||seen.has(p.topic)||!Array.isArray(p.images)||p.images.length>6||typeof p.announcement!=='string'||p.announcement.length>4000)throw Error('Invalid pack manifest');seen.add(p.topic);let total=0;for(const name of p.images){if(typeof name!=='string'||!/^pineapple-[a-z0-9-]+\.png$/.test(name))throw Error('Invalid image filename');const b=fs.readFileSync(path.join(root,name));if(b.length>5000000||b.length<24||b.subarray(0,8).toString('hex')!=='89504e470d0a1a0a')throw Error('Invalid PNG');total+=b.length;}if(total>11500000)throw Error('Pack exceeds delivery size');}
if(seen.size!==4)throw Error('Expected four destinations');
console.log('Validated four test destinations');
(async()=>{if(process.env.PINEAPPLE_SEND_TEST!=='true'){console.log('Dry run only; no Telegram messages sent');return;}const token=process.env.PINEAPPLE_CALENDAR_DELIVERY_TOKEN;if(!token)throw Error('Restricted delivery credential not configured');for(const p of packs){if(!p.images.length)continue;const f=new FormData();f.set('environment','test');f.set('approved','true');f.set('topic',p.topic);f.set('announcement',p.announcement);for(const name of p.images)f.append('images',new Blob([fs.readFileSync(path.join(root,name))],{type:'image/png'}),name);const r=await fetch('https://gbmsovbnvokdqxvihyek.supabase.co/functions/v1/pineapple-calendar-test',{method:'POST',headers:{Authorization:'Bearer '+token},body:f,signal:AbortSignal.timeout(120000)});const d=await r.json();if(!r.ok||d.status!=='sent')throw Error('Delivery not confirmed for '+p.topic+'; inspect history before retrying');console.log(p.topic+': '+(d.duplicate?'already sent':'sent'));}})().catch(e=>{console.error(e.message);process.exitCode=1});
