// Ecclesia has a shared, title-keyed library and its own private image store.
// Only the calendar rules are shared with Pineapple.
(() => {
  'use strict';
  const rules=window.PineThemeSeasons;
  const isImage=m=>typeof m?.path==='string'&&m.path.length>0&&m.type?.startsWith('image/');
  const pictures=r=>(r?.media||[]).filter(isImage);
  const automatic=(title,description)=>[title?.trim().toUpperCase(),description?.trim()].filter(Boolean).join('\n\n');
  const caption=r=>r.telegram_caption?.trim()||automatic(r.title,r.description);
  const isDaily=r=>!/club event/i.test(r.concept_type||'');
  const tagsOf=r=>({name:r.title,theme_season:r.theme_season,theme_occasion:r.theme_occasion});
  function fits(r,season,occasion,date=rules.today()){
    return rules.matches(tagsOf(r),season,occasion,date)||pictures(r).some(m=>
      (m.theme_season||m.theme_occasion)&&rules.matches(tagsOf(m),season,occasion,date));
  }
  function cover(r,season='',occasion='',date=rules.today()){
    const art=pictures(r);
    const tagged=art.filter(m=>m.theme_season||m.theme_occasion);
    const match=tagged.filter(m=>rules.matches(tagsOf(m),season||(!occasion?'now':''),occasion,date));
    return match.find(m=>m.theme_occasion)||match[0]||art.find(m=>!m.theme_season&&!m.theme_occasion)||art[0];
  }
  function complete(r){return !!r.description?.trim()&&!!pictures(r).length}
  function ready(r){return r.publication_status==='Ready'&&complete(r)}
  function eligible(r){
    // Preserve earlier libraries and plans. Explicit drafts stay out of new picks.
    return isDaily(r)&&r.publication_status!=='Draft'&&(r.publication_status!=='Ready'||ready(r));
  }
  function status(r,filter){
    switch(filter){
      case 'draft':return r.publication_status==='Draft';
      case 'missing':return !pictures(r).length;
      case 'details':return !r.description?.trim();
      case 'ready':return ready(r);
      case 'review':return isDaily(r)&&complete(r)&&!ready(r);
      default:return true;
    }
  }
  function normalTitle(title){return title.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')}
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  function create({db,path,media,convert,share,getRows,getUser,reload,node,action,field,days,copyButton}){
    const select=(parent,title,options,value='',id='')=>{
      const label=node('label',title),sel=node('select');
      for(const [k,v] of Object.entries(options))sel.append(new Option(v,k));
      sel.value=value||'';
      if(id)sel.id=id;
      label.append(sel);
      parent.append(label);
      return sel;
    };
    const grid=parent=>{const el=node('div');el.className='season-grid';parent.append(el);return el};
    const note=(parent,text)=>{const el=node('small',text);el.className='season-note';parent.append(el)};
    const group=(parent,...items)=>{const g=node('div');g.className='season-actions';g.append(...items);parent.append(g)};
    const statuses={'':'All statuses',draft:'Draft',missing:'Missing artwork',details:'Needs description',review:'For review',ready:'Ready'};
    const fromList=list=>Object.fromEntries(list.map(x=>[x,x]));
    function assertEditor(user){
      if(!user||getUser()!==user)throw Error('Return to Ecclesia and refresh before saving.');
    }
    async function current(r,user){
      assertEditor(user);
      const live=await db(path(r.title)+'&select=*');
      if(live.length!==1||!same(r,live[0]))throw Error('This entry changed. Refresh the library to review the latest version.');
      assertEditor(user);
    }
    async function mark(r){
      const user=getUser();
      await current(r,user);
      if(!ready(r)){
        if(!complete(r))throw Error('Add a description and a picture before marking Ready.');
        const image=cover(r);
        await media(image.path);
      }
      assertEditor(user);
      const next=ready(r)?'Draft':'Ready';
      const updated=await db(path(r.title),'PATCH',{publication_status:next});
      if(updated.length!==1||updated[0].publication_status!==next)throw Error('Could not verify the new status.');
      await reload();
    }
    const imageTarget={'':'Standard picture',...rules.seasons,...rules.occasions};
    delete imageTarget['all-year'];delete imageTarget.none;
    const targetFields=value=>({theme_season:Object.hasOwn(rules.seasons,value)?value:null,theme_occasion:Object.hasOwn(rules.occasions,value)?value:null});
    function editor(r){
      const el=node('div'),title=field(el,'Title',r?.title),description=field(el,'Description',r?.description,true);
      const meta=grid(el);
      const day=select(meta,'Day',fromList(days),r?.weekday||'Any day');
      const used=select(meta,'Usage',{'':'Unspecified',Unused:'Unused',Used:'Used'},r?r.used_or_unused_status:'Unused');
      const category=field(meta,'Tags',r?.category);
      category.setAttribute('list','ecTypes');category.placeholder='Optional';
      note(el,'Separate multiple tags with |');
      const dates=grid(el);
      const season=select(dates,'Season',{'':'Automatic',...rules.seasons},r?.theme_season);
      const occasion=select(dates,'Special occasion',{'':'Automatic',...rules.occasions},r?.theme_occasion);
      const make=()=>automatic(title.value,description.value);
      const text=field(el,'Telegram caption',r?.telegram_caption||make(),true);
      let auto=!r?.telegram_caption||text.value===make();
      text.oninput=()=>{auto=false};
      title.oninput=description.oninput=()=>{if(auto)text.value=make()};
      group(el,action('Reset caption',()=>{auto=true;text.value=make()}),copyButton('Copy caption',()=>text.value||make()));
      const files=node('input');files.type='file';files.multiple=true;files.accept='image/jpeg,image/png,image/webp';
      const upload=node('label','Add pictures');upload.append(files);el.append(upload);
      const target=select(el,'New pictures for',imageTarget);
      note(el,'Choose a season or occasion for extra versions. Your standard picture stays available.');
      const saved=JSON.parse(JSON.stringify(r?.media||[]));
      const removed=new Set();
      for(const [i,m] of saved.entries()){
        if(!isImage(m))continue;
        const item=node('div');item.className='season-version';
        const version=select(item,'Picture '+(i+1)+' · '+(m.name||'Artwork'),imageTarget,m.theme_occasion||m.theme_season);
        version.onchange=()=>Object.assign(m,targetFields(version.value));
        const img=node('img');img.className='themeThumb';img.alt='Existing artwork';img.hidden=true;
        item.append(img);
        group(item,action('View image',async()=>{if(!img.src)await load(img,m.path);img.hidden=false}),
          action('Share image',async()=>share(await (await media(m.path)).blob(),m.name)));
        item.append(action('Remove from theme',()=>{
          if(!confirm('Remove this picture when you save the theme? The file will stay in Ecclesia.'))return;
          removed.add(i);item.remove();
        }));
        el.append(item);
      }
      const message=node('p');message.setAttribute('role','status');
      if(!r)note(el,'Saved as a draft. Mark it Ready in Browse themes when the picture and description are complete.');
      else if(ready(r))note(el,'Saving a different title, caption or description returns this theme to Draft for review.');
      el.append(action(r?'Save changes':'Save theme',async()=>{
        const user=getUser();assertEditor(user);
        const name=title.value.trim();
        if(!normalTitle(name))throw Error('Enter a theme title.');
        if(!r||r.title!==name){
          const entries=await db('?select=title&order=title');
          if(entries.some(x=>x.title!==r?.title&&normalTitle(x.title)===normalTitle(name)))throw Error('This title already exists in Ecclesia.');
        }
        const patch={title:name,description:description.value.trim()||null,weekday:day.value==='Any day'?null:day.value,
          category:category.value.split('|').map(t=>t.trim()).filter(Boolean).join(' | ')||null,
          telegram_caption:text.value.trim()||make(),theme_season:season.value||null,theme_occasion:occasion.value||null,
          used_or_unused_status:used.value||null};
        const picturesToSave=saved.filter((m,i)=>!removed.has(i));
        if(!r){patch.concept_type='Daily theme';patch.publication_status='Draft'}
        if(r)await current(r,user);
        for(const f of files.files){
          if(!/^image\/(jpeg|png|webp)$/.test(f.type))throw Error('Choose a JPEG, PNG or WebP image.');
          message.textContent='Preparing '+f.name+'…';
          const blob=await convert(f);
          const dest=crypto.randomUUID()+'/'+f.name.replace(/[^a-zA-Z0-9._-]/g,'_');
          assertEditor(user);
          await media(dest,'POST',blob);
          picturesToSave.push({path:dest,name:f.name,type:blob.type,size:blob.size,...targetFields(target.value)});
        }
        if(!same(picturesToSave,r?.media||[]))patch.media=picturesToSave;
        if(ready(r)&&(r.title!==name||r.description!==patch.description||caption(r)!==patch.telegram_caption||!picturesToSave.some(isImage)))patch.publication_status='Draft';
        if(r&&files.files.length)await current(r,user);
        assertEditor(user);
        const rows=await db(r?path(r.title):'',r?'PATCH':'POST',patch);
        if(rows.length!==1||rows[0].title!==name)throw Error('Could not verify the saved theme. Refresh before trying again.');
        if(!r){
          const next=editor();el.replaceWith(next);
          next.querySelector('[role=status]').textContent='Draft saved · '+name;
        }
        await reload();
      }),message);
      return el;
    }
    async function load(img,path){
      const url=URL.createObjectURL(await (await media(path)).blob());
      img.addEventListener('load',()=>URL.revokeObjectURL(url),{once:true});
      img.addEventListener('error',()=>URL.revokeObjectURL(url),{once:true});
      img.src=url;
    }
    function browse({search,day,category,art,statusLine,results}){
      const panel=node('div'),summary=node('div');
      summary.className='ecSummary';
      panel.append(summary);
      const searchLabel=node('label','Search themes');search.placeholder='Title, description, tag or caption';
      searchLabel.append(search);panel.append(searchLabel);
      const filters=grid(panel);filters.classList.add('ecSearchGrid');
      for(const [label,c] of [['Day',day],['Tag',category],['Artwork',art]]){
        const wrap=node('label',label);wrap.append(c);filters.append(wrap);
      }
      const statusFilter=select(filters,'Status',statuses,'','ecStatusFilter');
      const season=select(filters,'Season',{'':'All seasons',now:'In season now',...rules.seasons},'','ecSeason');
      const occasion=select(filters,'Special occasion',{'':'All occasions',...rules.occasions},'','ecOccasion');
      const usage=select(filters,'Usage',{'':'All usage',Used:'Used',Unused:'Unused',unknown:'Unspecified'});
      const type=select(filters,'Entry type',{'':'All entries','Daily theme':'Daily themes','Club event':'Club events','Seasonal artwork':'Seasonal artwork'});
      const controls=[day,category,art,statusFilter,season,occasion,usage,type];
      function reset(filter=''){
        search.value='';
        for(const el of controls)el.value='';
        statusFilter.value=filter;draw();
      }
      statusLine.setAttribute('role','status');
      results.id='ecResults';
      const resetButton=action('Reset filters',()=>reset());
      resetButton.className='ecSecondary';
      panel.append(resetButton,statusLine,results);
      let observer;
      function draw(){
        if(observer)observer.disconnect();
        results.replaceChildren();summary.replaceChildren();
        const rows=getRows(),date=rules.today();
        for(const [k,label] of [['','All entries'],['missing','Missing art'],['review','For review'],['ready','Ready'],['draft','Drafts']]){
          const b=action('',()=>reset(k));
          b.append(node('strong',String(rows.filter(r=>status(r,k)).length)),node('span',label));
          b.setAttribute('aria-pressed',String(k===statusFilter.value));summary.append(b);
        }
        const q=search.value.toLowerCase().trim();
        const matches=rows.filter(r=>
          (!q||[r.title,r.description,r.telegram_caption,r.category].join(' ').toLowerCase().includes(q))&&
          (!day.value||(r.weekday||'Any day')===day.value)&&
          (!art.value||(pictures(r).length>0)===(art.value==='yes'))&&
          (!category.value||String(r.category||'').split(' | ').includes(category.value))&&
          (!usage.value||(r.used_or_unused_status||'unknown')===usage.value)&&
          (!type.value||r.concept_type===type.value)&&status(r,statusFilter.value)&&fits(r,season.value,occasion.value,date));
        statusLine.textContent=matches.length+' of '+rows.length+' entries';
        if(!matches.length){results.append(node('p','No entries match. Try resetting the filters.'));return}
        const loaders=new WeakMap();
        if('IntersectionObserver' in window)observer=new IntersectionObserver(entries=>{
          for(const e of entries)if(e.isIntersecting){observer.unobserve(e.target);loaders.get(e.target)?.()}
        },{rootMargin:'200px'});
        for(const r of matches){
          const a=node('article'),images=pictures(r),image=cover(r,season.value,occasion.value,date);
          const thumb=node('div',image?'Loading artwork…':'No artwork yet');
          thumb.className='themeThumb themeEmpty';
          const info=[r.weekday||'Any day',r.category,r.concept_type==='Daily theme'?'':r.concept_type,
            rules.label(rules.tags(tagsOf(r))),r.used_or_unused_status].filter(Boolean);
          a.append(thumb,node('small',info.join(' · ')),node('h3',r.title),node('p',r.description||'No description yet'));
          const state=ready(r)?'Ready':r.publication_status==='Draft'?'Draft':complete(r)?'For review':'';
          const details=[state,images.length?images.length+(images.length===1?' picture':' pictures'):'Missing artwork',!r.description?.trim()?'Needs description':''].filter(Boolean);
          const indicator=node('p',details.join(' · '));indicator.className=ready(r)?'ecGreen':'ecGold';a.append(indicator);
          const captionBox=node('details');
          captionBox.append(node('summary','Telegram caption'),node('p',caption(r)),copyButton('Copy caption',()=>caption(r)));
          a.append(captionBox);
          if(complete(r)&&isDaily(r))a.append(action(ready(r)?'Return to Draft':'Mark as Ready',()=>mark(r)));
          if(images.length){
            for(const [i,m] of images.entries()){
              const save=action(images.length===1?'Share image':'Share image '+(i+1)+(m===image?' · shown':''),async()=>share(await (await media(m.path)).blob(),m.name));
              save.className='ecSaveImage';a.append(save);
            }
            const show=async()=>{
              if(!thumb.isConnected)return;
              const img=node('img');img.className='themeThumb';img.alt=r.title+' artwork';img.loading='lazy';
              img.onerror=()=>{thumb.textContent='Artwork unavailable';img.replaceWith(thumb)};
              try{await load(img,image.path);thumb.replaceWith(img)}catch{thumb.textContent='Artwork unavailable'}
            };
            loaders.set(thumb,show);if(observer)observer.observe(thumb);else setTimeout(show,0);
          }
          const edit=node('details');edit.append(node('summary','Edit theme'));
          edit.ontoggle=()=>{if(edit.open&&edit.children.length===1)edit.append(editor(r))};
          a.append(edit);results.append(a);
        }
      }
      search.oninput=draw;for(const control of controls)control.onchange=draw;
      return {panel,draw,reset};
    }
    return {editor,browse,select,grid};
  }
  window.EcclesiaThemes=Object.freeze({create,eligible,isDaily,ready,pictures,complete,cover,fits,caption,status});
})();
