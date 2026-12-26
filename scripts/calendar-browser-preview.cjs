// Render only. No live page, account or delivery requests are needed.
const {chromium} = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const synthetic = {
  range_start:'2026-12-21',range_end:'2027-01-21',
  events:[["CJ's",'cjs'],['Afterdark','afterdark'],['Ecclesia','ecclesia'],['Independent','socials']]
    .map(([club,topic])=>({
      category:topic==='socials'?'Community Socials':'Club Events',
      title:'Synthetic browser test — not a real event',club,event_date:'2026-12-21',event_time:'7pm'
    }))
};

(async()=>{
  const file=process.env.PINEAPPLE_SNAPSHOT_FILE;
  const snapshot=file ? JSON.parse(fs.readFileSync(file,'utf8')) : synthetic;
  const executablePath=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  const browser=await chromium.launch(executablePath?{executablePath}:{});
  try{
    const page=await browser.newPage({timezoneId:'Europe/London',offline:true});
    await page.addScriptTag({path:path.join(__dirname,'..','weekly-event-lists.js')});
    const output=await page.evaluate(async snapshot=>{
      const {packs}=PineappleEventLists.fromSnapshot(snapshot);
      const images=[],manifest=[];
      for(const pack of packs){
        const files=await PineappleEventLists.images(pack);
        manifest.push({
          topic:pack.topic,label:pack.label,event_count:pack.rows.length,
          images:files.map(file=>file.name),announcement:pack.announcement
        });
        for(const f of files){
          const data=await new Promise((resolve,reject)=>{
            const reader=new FileReader();
            reader.onload=()=>resolve(reader.result);
            reader.onerror=reject;
            reader.readAsDataURL(f);
          });
          images.push({name:f.name,data});
        }
      }
      return {images,manifest};
    },snapshot);
    fs.mkdirSync('browser-preview',{recursive:true});
    for(const f of output.images){
      if(!f.data.startsWith('data:image/png;base64,'))throw Error('Invalid PNG');
      fs.writeFileSync(path.join('browser-preview',f.name),Buffer.from(f.data.split(',')[1],'base64'));
    }
    fs.writeFileSync('browser-preview/manifest.json',JSON.stringify(output.manifest,null,2));
    if(!file&&output.images.length!==4)throw Error('Expected four previews');
    console.log(file?'Snapshot previews generated: '+output.images.length:'Four synthetic event previews generated');
  }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
