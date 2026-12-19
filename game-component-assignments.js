/* Optional batch assignment in the existing authenticated Game Media Manager. */
(() => {
  const container=document.getElementById('savedMediaPanel');
  if(!container||!window.PineMedia||document.getElementById('pineComponentBatch'))return;
  const games=[['polo-game','Polo – Kiss or Miss'],['pineapple-catchphrase','Pineapple Catchphrase'],['pineapple-fortunes','Pineapple Fortunes']];
  const cues=[['intro','Opening intro','video'],['closing-video','Closing video','video'],['opening-poster','Opening poster','image'],['closing-poster','Closing poster','image'],['welcome-voice','Welcome voiceover','audio'],['closing-announcer','Closing speech','audio'],['background','Background music','audio'],['victory-music','Victory music','audio'],['winner-video','Winner celebration','video']];
  const box=document.createElement('details');box.id='pineComponentBatch';
  const node=(tag,text)=>{const el=document.createElement(tag);if(text)el.textContent=text;return el;};
  box.append(node('summary','Batch assign presentation media'),node('p','Choose one file, its presentation role, and the compatible games. Existing assignments are skipped; use the individual media controls to replace them.'));
  const select=node('select');select.setAttribute('aria-label','Presentation role');
  cues.forEach(([id,label])=>select.add(new Option(label,id)));
  const role=node('label','Media role');role.append(select);box.append(role);
  const file=node('input');file.type='file';file.setAttribute('aria-label','Media file');
  const inputLabel=node('label','Choose file');inputLabel.append(file);box.append(inputLabel);
  const choices=games.map(([id,name])=>{const check=node('input');check.type='checkbox';check.value=id;check.style.width='auto';const label=node('label');label.append(check,document.createTextNode(' '+name));box.append(label);return check;});
  const upload=node('button','Assign to selected games');upload.type='button';
  const status=node('p');status.setAttribute('role','status');box.append(upload,status);
  let busy=false;
  function sync(){const type=cues.find(x=>x[0]===select.value)[2];file.accept={video:'video/mp4,video/quicktime,.mp4,.mov',image:'image/jpeg,image/png,image/webp',audio:'audio/mpeg,audio/mp4,audio/wav,.mp3,.m4a,.wav'}[type];file.value='';}
  select.onchange=sync;sync();
  upload.onclick=async()=>{
    if(busy)return;
    const chosen=choices.filter(x=>x.checked).map(x=>x.value),asset=file.files[0],cue=select.value,type=cues.find(x=>x[0]===cue)[2];
    if(!chosen.length||!asset){status.textContent='Choose a file and at least one game.';return;}
    const extension=(asset.name.split('.').pop()||'').toLowerCase();
    if(!({video:['mp4','mov'],image:['jpg','jpeg','png','webp'],audio:['mp3','m4a','wav']}[type].includes(extension))||asset.size>52428800){status.textContent='Choose a supported file under 50 MB.';return;}
    busy=true;[upload,select,file,...choices].forEach(x=>x.disabled=true);
    const report=[];
    try{
      for(const game of chosen){
        const title=games.find(x=>x[0]===game)[1];
        status.textContent='Checking '+title+'… '+report.join(' | ');
        try{
          const before=await PineMedia.status(game,cue);
          if(before.state!=='missing'){report.push(title+': existing assignment retained');continue;}
          await PineMedia.upload(game,cue,asset);
          const after=await PineMedia.status(game,cue);
          report.push(title+(after.state==='saved'?': saved':': upload returned, assignment unverified'));
        }catch(e){report.push(title+': '+(e.message||'failed'));}
      }
      status.textContent=report.join(' | ');
    }finally{busy=false;[upload,select,file,...choices].forEach(x=>x.disabled=false);}
  };
  container.append(box);
})();
