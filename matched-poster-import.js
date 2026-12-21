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
  const invalid='Choose the original Pineapple-Matched-Posters.zip file.';
  const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
  async function readZip(zip){
    if(!window.JSZip||!window.crypto?.subtle)throw Error('ZIP support unavailable. Refresh this page and try again.');
    if(!/\.zip$/i.test(zip.name)||zip.size<22||zip.size>22*1024*1024)throw Error(invalid);
    const raw=await zip.arrayBuffer(),end=new DataView(raw,raw.byteLength-22);
    const count=end.getUint16(10,true);
    if(end.getUint32(0,true)!==0x06054b50||!count||count>originals.length)throw Error(invalid);
    const archive=await window.JSZip.loadAsync(raw).catch(()=>{throw Error(invalid)});
    const entries=Object.values(archive.files);
    if(entries.length!==count||entries.some(e=>e.dir||e.unsafeOriginalName!==e.name||!originals.some(o=>o.name===e.name)))throw Error(invalid);
    const files=[];
    for(const item of originals){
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
    const matches=rows.filter(row=>row.name===item.title);
    if(matches.length!==1)return {reason:matches.length?'Duplicate title':'Theme unavailable'};
    const row=matches[0];
    if(!row.id||row.owner_id!==owner||row.register!=='Regular'||row.day!==item.title.split(' ').pop())return {reason:'No matching Regular theme in your library'};
    if(row.is_ready!==false)return {reason:'Already marked ready'};
    if(!Array.isArray(row.artwork)||row.artwork.length||row.variations!=null&&(!Array.isArray(row.variations)||row.variations.some(v=>v.art?.length)))return {reason:'Artwork already present'};
    return {row};
  }
  function mount(parent,{authUser,rows,db,mediaHeaders,mediaBlob,mediaPath,api,reloadRows}){
    if(parent.querySelector('[data-poster-zip]'))return;
    function add(container,tag,text){
      const el=document.createElement(tag);
      if(text)el.textContent=text;
      container.append(el);return el;
    }
    const label=add(parent,'label','Choose Pineapple-Matched-Posters.zip');
    const picker=add(label,'input');
    picker.dataset.posterZip='';picker.type='file';picker.accept='.zip,application/zip';
    add(parent,'small','Preview the originals here. Only ticked posters will be saved. Existing artwork, Ready settings and schedules stay as they are.');
    const list=add(parent,'div'),report=add(parent,'p'),save=add(parent,'button');
    report.setAttribute('role','status');
    save.type='button';save.hidden=true;
    let items=[],busy=false,owner;
    const selected=()=>items.filter(x=>x.check.checked&&!x.done);
    const update=()=>{
      const n=selected().length;
      save.hidden=!items.length;
      save.disabled=busy||!n;
      save.textContent=n?'Save '+n+' selected poster'+(n===1?'':'s'):'No posters selected';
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
          const line=add(list,'label');
          line.style.cssText='display:flex;align-items:center;gap:10px;padding:10px 0;border-bottom:1px solid #70538c';
          const img=add(line,'img');
          img.alt=x.title+' preview';img.src=x.url=URL.createObjectURL(x.file);
          img.style.cssText='width:32%;max-width:144px;height:auto;border-radius:6px';
          const title=add(line,'span',x.title);
          title.style.cssText='flex:1;min-width:0;overflow-wrap:anywhere';
          x.note=add(title,'small',reason||(x.game?'Game poster · checked before saving':'Daily photo theme'));
          x.note.style.display='block';
          x.check=add(line,'input');x.check.type='checkbox';x.check.style.cssText='width:22px;height:22px;margin:0';
          x.check.checked=!reason;x.check.disabled=!!reason;x.check.onchange=update;
          x.done=!!reason;items.push(x);
        }
        report.textContent=items.length+' verified. Nothing saved yet.';
      }catch(e){report.textContent=e.message}
      finally{picker.value='';busy=picker.disabled=false;update()}
    };
    async function storeTheme(x){
      const current=await db('?select=id,owner_id,name,day,register,artwork,variations,is_ready&name=eq.'+encodeURIComponent(x.title));
      const {row,reason}=eligible(x,current,owner);
      if(reason||row.id!==x.id)return reason||'Theme changed';
      const blob=await mediaBlob(x.file),hash=await digest(await blob.arrayBuffer());
      const path=owner+'/artwork/'+row.id+'/'+hash+'-'+x.name+'.jpg';
      const url=api+'/storage/v1/object/theme-media/'+mediaPath(path);
      const headers=await mediaHeaders();
      ensureOwner();
      const result=await fetch(url,{method:'POST',headers:{...headers,'Content-Type':blob.type,'x-upsert':'false'},body:blob});
      if(!result.ok){
        if(result.status!==409&&String((await result.json().catch(()=>({}))).statusCode)!=='409')throw Error('Upload failed');
        const prior=await fetch(url,{headers});
        if(!prior.ok||await digest(await prior.arrayBuffer())!==hash)throw Error('Existing file could not be verified');
      }
      ensureOwner();
      const criteria=new URLSearchParams({id:'eq.'+row.id,owner_id:'eq.'+owner,name:'eq.'+row.name,
        day:'eq.'+row.day,register:'eq.Regular',is_ready:'eq.false',artwork:'eq.[]',
        variations:row.variations==null?'is.null':'eq.'+JSON.stringify(row.variations)});
      const ref='media:'+path;
      const changed=await db('?'+criteria,'PATCH',{artwork:[ref]});
      if(!changed.length)return 'Theme changed during import';
      if(changed[0].id!==x.id||changed[0].artwork?.[0]!==ref)throw Error('Save could not be verified');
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
          x.note.textContent='Checking…';
          try{
            ensureOwner();
            const reason=await (x.game?storeGame(x):storeTheme(x));
            x.done=true;x.check.checked=false;x.note.textContent=reason||'Saved';
            if(reason)skipped++;else saved++;
          }catch(e){failed++;x.note.textContent='Retry · '+e.message}
        }
        report.textContent=saved+' saved · '+skipped+' skipped · '+failed+' failed.';
        if(batch.some(x=>!x.game))await reloadRows();
      }catch{report.textContent+=' Refresh the page to see the latest library.'}
      finally{busy=picker.disabled=false;items.forEach(x=>x.check.disabled=x.done);update()}
    };
  }
  window.PineMatchedImport=Object.freeze({mount});
})();
