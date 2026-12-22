// Private, single-purpose import. The site ships names and digests only.
(() => {
  'use strict';
  const originals = [
    ['sporty-saturday.png','Sporty Saturday',2339009,'9262847e08c700ef48043520c52667b31ac3dc1012add28bd15904bce57ea6fb'],
    ['tight-fit-thursday.png','Tight Fit Thursday',2109900,'f48fd641c441c35cb628bbff9acb5c2a82b398e757d8e7f1e584b459cf2ce3d3'],
    ['work-wear-wednesday.png','Work Wear Wednesday',2792333,'a43622d0b7b0e566174e05b6b940beb4011a47dd73afaeeec4557557769ee3c6'],
    ['wicked-wednesday.png','Wicked Wednesday',2685323,'c0049d5b105cba1a1910c4a0a8b9e3b443bdddc3e5dbcb64c29f53e879f82926'],
    ['mirror-monday.png','Mirror Monday',3183108,'5645882d7835c418f60a552f3ac6d3aa5fb6189c7645e6f437cbb7d574ae0cf9'],
    ['classic-showdown.png','Classic Showdown',2341539,'ed7ed911818d02b6686d71983c1c5ef49ea0302d597c8360632bc636790cd3fd','classic-showdown'],
    ['saturday-survival.png','Saturday Survival',3087720,'3ddba205825c88886c33fffff5ded9e394f131897bbe0ab948b8cc52bb7428c0','saturday-survival']
  ].map(([name,title,size,hash,game])=>({name,title,size,hash,game}));
  const sundays = [
    ['Lazy-Sunday.png','Lazy Sunday',3589446,'75da93541ff752db184eda517c317ae8cef9027ab1d53c393571a8c15192d554'],
    ['Self-Care-Sunday.png','Self Care Sunday',2979652,'e426fdaf6115a6244e96c5c77c2a6cdad855527268ff09fc2df414df5c1a7a7a'],
    ['Selfie-Sunday.png','Selfie Sunday',3005602,'75318452894171073da8c05c4c385aaeba41a650bc383642d85606fc1d2fb386'],
    ['Silhouette-Sunday.png','Silhouette Sunday',2708613,'68ad5a2fab509994e60e295cbd5866422432ca4ad1004853620ce5f83124eb1a'],
    ['Sunday-Best.png','Sunday Best',3304971,'170cea32dedc4e4198e80c8604d31edd5e90266f4da1d949e2c26633e696c124'],
    ['Silk-Skin-Sunday.png','Silk & Skin Sunday',3002029,'1b4318796213172e577ecb8f0a98ea8d74ed943ac4af8b389ec07403b9ea1431'],
    ['Sleepy-Sunday.png','Sleepy Sunday',2811184,'b027eadc2ce4ab89c70f57c1f38e12b06757c140dee7d5622a7b9e422f2a1e15'],
    ['Slow-Mo-Sunday.png','Slow Mo Sunday',3173642,'82e02c4a5ee186d1a6b8036d78f0caafb3afc567c45621709b7e55fe1eb5ee58'],
    ['Snuggle-Sunday.png','Snuggle Sunday',3363834,'c578ceb31c3327fdc2025ea6fa4ec514254c933e8529b56c5af963c68a9820a5'],
    ['Soft-Light-Sunday.png','Soft-Light Sunday',2798551,'e271756ee58031829c78e06d52126d35ae161a813c74f88c33673e8767fe60e9'],
    ['Stillness-Sunday.png','Stillness Sunday',2940392,'a9885e4dcefc1f8467e30c2a8b693ddd4c3d252eafc0515a4f1503ba246b97b7'],
    ['Sultry-Sunday.png','Sultry Sunday',3174139,'297ce7b88017f370bf19359b366ed3603b0400b5ce33d8d0862997b7723da6b4'],
    ['Sunday-Smiles.png','Sunday Smiles',3194695,'ae2ba7d11fe656349a85bd39394a2e844f8f09b7a20d30156de0f222a39294c2']
  ].map(([name,title,size,hash])=>({name,title,size,hash,sunday:true}));
  const invalid='Choose the complete Sunday ZIP or the original Pineapple-Matched-Posters.zip.';
  const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
  async function readZip(zip){
    if(!window.JSZip||!window.crypto?.subtle)throw Error('ZIP support unavailable. Refresh this page and try again.');
    if(!/\.zip$/i.test(zip.name)||zip.size<22||zip.size>40*1024*1024)throw Error(invalid);
    const raw=await zip.arrayBuffer(),end=new DataView(raw,raw.byteLength-22);
    const count=end.getUint16(10,true);
    // Only the complete Sunday set can enable Ready. Older packs allow subsets.
    const pack=count===sundays.length?sundays:originals;
    if(end.getUint32(0,true)!==0x06054b50||!count||count>pack.length||
      (pack===originals&&zip.size>22*1024*1024))throw Error(invalid);
    const archive=await window.JSZip.loadAsync(raw).catch(()=>{throw Error(invalid)});
    const entries=Object.values(archive.files);
    if(entries.length!==count||entries.some(e=>e.dir||e.unsafeOriginalName!==e.name||!pack.some(o=>o.name===e.name)))throw Error(invalid);
    const files=[];
    for(const item of pack){
      const entry=archive.files[item.name];
      if(!entry)continue;
      const bytes=new Uint8Array(item.size);
      await new Promise((resolve,reject)=>{
        let n=0;
        const stream=entry.internalStream('uint8array');
        stream.on('data',part=>{
          if(n+part.length>bytes.length){stream.pause();reject(Error(invalid));return}
          bytes.set(part,n);n+=part.length;
        }).on('error',()=>reject(Error(invalid))).on('end',()=>n===bytes.length?resolve():reject(Error(invalid))).resume();
      });
      if(await digest(bytes)!==item.hash)throw Error(invalid);
      files.push({...item,file:new File([bytes],item.name,{type:'image/png'})});
    }
    return files;
  }
  function eligible(item,rows,owner){
    const day=item.sunday?'Sunday':item.title.split(' ').pop();
    const matches=rows.filter(row=>row.name===item.title&&(!item.sunday||
      (row.owner_id===owner&&row.register==='Regular'&&row.day===day)));
    if(matches.length!==1)return {reason:matches.length?'Duplicate title':'Theme unavailable'};
    const row=matches[0];
    if(!row.id||row.owner_id!==owner||row.register!=='Regular'||row.day!==day)return {reason:'No matching Regular theme in your library'};
    if(row.is_ready!==false)return {reason:'Already marked ready'};
    if(!Array.isArray(row.artwork)||row.artwork.length||row.variations!=null&&(!Array.isArray(row.variations)||row.variations.some(v=>v.art?.length)))return {reason:'Artwork already present'};
    if(item.sunday){
      if(!row.type||row.type==='Social / mixed format')return {reason:'Not a regular photo theme'};
      if(!row.description?.trim()||!row.telegram_caption?.trim())return {reason:'Description or caption missing'};
    }
    return {row};
  }
  const details=row=>JSON.stringify([row.type,row.description,row.telegram_caption,row.variations]);
  function mount(parent,{authUser,rows,db,mediaHeaders,mediaBlob,mediaPath,api,reloadRows}){
    if(parent.querySelector('[data-poster-zip]'))return;
    function add(container,tag,text){
      const el=document.createElement(tag);
      if(text)el.textContent=text;
      container.append(el);return el;
    }
    const label=add(parent,'label','Choose Pineapple-Sunday-Posters-Complete.zip or Pineapple-Matched-Posters.zip');
    const picker=add(label,'input');
    picker.dataset.posterZip='';picker.type='file';picker.accept='.zip,application/zip';
    add(parent,'small','Review the ticked posters before saving. Sunday imports become Ready for weekly picks. The original seven keep their existing status. Nothing is posted to Telegram.');
    const report=add(parent,'p'),save=add(parent,'button'),list=add(parent,'div');
    list.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:8px';
    report.setAttribute('role','status');
    save.type='button';save.hidden=true;
    let items=[],busy=false,owner;
    const selected=()=>items.filter(x=>x.check.checked&&!x.done);
    const update=()=>{
      const n=selected().length;
      save.hidden=!items.length;
      save.disabled=busy||!n;
      if(items[0]?.sunday)save.textContent=n?'Save and mark Ready ('+n+')':'No Sunday posters selected';
      else save.textContent=n?'Save '+n+' selected poster'+(n===1?'':'s'):'No posters selected';
    };
    const ensureOwner=()=>{if(!owner||owner!==authUser())throw Error('Account changed. Choose the ZIP again.')};
    picker.onchange=async()=>{
      const zip=picker.files[0];
      if(busy||!zip)return;
      for(const x of items)URL.revokeObjectURL(x.url);
      items=[];list.replaceChildren();busy=picker.disabled=true;update();
      report.textContent='Checking original files…';
      try{
        owner=authUser();ensureOwner();
        const checked=await readZip(zip);
        ensureOwner();
        for(const x of checked){
          const {row,reason}=x.game?{}:eligible(x,rows(),owner);
          x.id=row?.id;
          if(x.sunday&&row)x.preview=details(row);
          const line=add(list,'label');
          line.style.cssText='display:flex;align-items:center;gap:10px;padding:10px 0;border-bottom:1px solid #70538c';
          const img=add(line,'img');
          img.alt=x.title+' preview';img.src=x.url=URL.createObjectURL(x.file);
          img.style.cssText='width:32%;max-width:144px;height:auto;border-radius:6px';
          const title=add(line,'span',x.title);
          title.style.cssText='flex:1;min-width:0;overflow-wrap:anywhere';
          x.note=add(title,'small',reason||(x.sunday?'Regular Sunday · mark Ready':x.game?'Game poster · checked before saving':'Daily photo theme'));
          x.note.style.display='block';
          x.check=add(line,'input');x.check.type='checkbox';x.check.style.cssText='width:22px;height:22px;margin:0';
          x.check.checked=!reason;x.check.disabled=!!reason;x.check.onchange=update;
          x.done=!!reason;items.push(x);
        }
        report.textContent=items.length+' verified. '+(selected().length?'Nothing saved yet.':'No new posters to save. Check the notes below.');
      }catch(e){report.textContent=e.message}
      finally{picker.value='';busy=picker.disabled=false;update()}
    };
    async function storeTheme(x){
      const current=await db('?select=id,owner_id,name,day,register,type,description,telegram_caption,artwork,variations,is_ready&name=eq.'+encodeURIComponent(x.title));
      const {row,reason}=eligible(x,current,owner);
      if(reason||row.id!==x.id||(x.sunday&&details(row)!==x.preview))return reason||'Theme changed. Review again.';
      ensureOwner();
      const blob=await mediaBlob(x.file),hash=await digest(await blob.arrayBuffer());
      const path=owner+'/artwork/'+row.id+'/'+hash+'-'+x.name+'.jpg';
      const ref='media:'+path;
      const patch={artwork:[ref]};
      if(x.sunday){
        patch.is_ready=true;
        if(!window.PineThemeArt?.regularPhoto({...row,...patch},'Sunday'))throw Error('Theme cannot be marked Ready');
        if(blob.type!=='image/jpeg'||!blob.size||blob.size>10*1024*1024)throw Error('Unsupported photo');
      }
      const url=api+'/storage/v1/object/theme-media/'+mediaPath(path);
      const headers=await mediaHeaders();
      ensureOwner();
      const result=await fetch(url,{method:'POST',headers:{...headers,'Content-Type':blob.type,'x-upsert':'false'},body:blob});
      if(!result.ok&&result.status!==409&&String((await result.json().catch(()=>({}))).statusCode)!=='409')throw Error('Upload failed');
      if(x.sunday||!result.ok){
        ensureOwner();
        const verifyUrl=x.sunday?api+'/storage/v1/object/authenticated/theme-media/'+mediaPath(path):url;
        const prior=await fetch(verifyUrl,{headers,cache:'no-store'});
        if(!prior.ok||(x.sunday&&prior.headers.get('content-type')?.split(';')[0]!=='image/jpeg')||
          await digest(await prior.arrayBuffer())!==hash)throw Error('Stored photo could not be verified');
      }
      ensureOwner();
      const criteria=new URLSearchParams({id:'eq.'+row.id,owner_id:'eq.'+owner,name:'eq.'+row.name,
        day:'eq.'+row.day,register:'eq.Regular',is_ready:'eq.false',artwork:'eq.[]',
        variations:row.variations==null?'is.null':'eq.'+JSON.stringify(row.variations)});
      if(x.sunday){
        for(const field of ['type','description','telegram_caption'])criteria.set(field,'eq.'+row[field]);
      }
      const changed=await db('?'+criteria,'PATCH',patch);
      if(!changed.length)return 'Theme changed during import';
      if(changed.length!==1||changed[0].id!==x.id||changed[0].artwork?.[0]!==ref||
        (x.sunday&&!window.PineThemeArt.regularPhoto(changed[0],'Sunday')))throw Error('Save could not be verified');
    }
    async function storeGame(x){
      const media=window.PineMedia;
      if(!media?.assignArtwork||!media.status)throw Error('Game library unavailable');
      for(const cue of ['thumbnail-alternative','thumbnail-christmas','opening-poster','closing-poster','header','thumbnail']){
        const result=await media.status(x.game,cue);
        if(result?.state==='saved')return 'Game artwork already present';
        if(result?.state!=='missing')throw Error('Could not check saved game art');
      }
      ensureOwner();
      await media.assignArtwork(x.game,'thumbnail',x.file);
    }
    save.onclick=async()=>{
      const batch=selected();
      if(busy||!batch.length)return;
      busy=picker.disabled=true;update();
      items.forEach(x=>x.check.disabled=true);
      let saved=0,skipped=0,failed=0;
      // Keep the two libraries' authentication refreshes strictly sequential.
      try{
        for(const x of batch){
          report.textContent='Saving '+(saved+skipped+failed+1)+' of '+batch.length+' · '+x.title;
          x.note.textContent='Checking…';
          try{
            ensureOwner();
            const reason=await (x.game?storeGame(x):storeTheme(x));
            x.done=true;x.check.checked=false;x.note.textContent=reason||(x.sunday?'Saved · Ready':'Saved');
            if(reason)skipped++;else saved++;
          }catch(e){failed++;x.note.textContent='Retry · '+e.message}
        }
        report.textContent=saved+(batch[0].sunday?' saved and marked Ready':' saved')+' · '+skipped+' skipped · '+failed+' failed.';
        if(batch.some(x=>!x.game))await reloadRows();
      }catch{report.textContent+=' Refresh the page to see the latest library.'}
      finally{busy=picker.disabled=false;items.forEach(x=>x.check.disabled=x.done);update()}
    };
  }
  window.PineMatchedImport=Object.freeze({mount});
})();
