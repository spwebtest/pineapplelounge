// Daily Theme Picker controls. Tags help people browse and do not change the register.
(() => {
  'use strict';
  const rules=window.PineThemeSeasons;
  const seasons=rules.seasons,occasions=rules.occasions;
  function add(parent,tag,text,cls){
    const el=document.createElement(tag);
    if(text)el.textContent=text;
    if(cls)el.className=cls;
    parent.append(el);
    return el;
  }
  function select(parent,title,options,initial=''){
    const el=add(add(parent,'label',title),'select');
    for(const [key,label] of Object.entries(options))el.append(new Option(label,key));
    el.value=initial||'';
    return el;
  }
  function filters(panel){
    const grid=add(panel,'div',null,'season-grid');
    const season=select(grid,'Season',{'':'All seasons',now:'In season now',...seasons});
    season.id='seasonFilter';
    const occasion=select(grid,'Special occasion',{'':'All occasions',...occasions});
    occasion.id='occasionFilter';
    add(panel,'small','In season now shows themes and artwork that match today’s UK date. Choose All year for everyday themes.','season-note');
  }
  const targets={'':'Choose a season or occasion'};
  for(const [k,v] of Object.entries(seasons))if(k!=='all-year')targets[k]=v;
  for(const [k,v] of Object.entries(occasions))if(k!=='none')targets[k]=v;
  const periods={spring:'March to May',summer:'June to August',autumn:'September to November',
    winter:'December to February',christmas:'1 to 26 December',halloween:'October',
    valentine:'1 to 14 February',easter:'Good Friday to Easter Monday','new-year':'31 December to 1 January'};
  function editor(parent,row,{field,action,gallery,libraryPicker,uploader}){
    const tags=add(parent,'div',null,'season-grid');
    const season=select(tags,'Theme season',{'':'Automatic',...seasons},row.theme_season);
    const occasion=select(tags,'Theme occasion',{'':'Automatic',...occasions},row.theme_occasion);
    add(parent,'small','Annual dates take priority over occasions, then seasons, for In season now. Only the Seasonal register limits posting to the dates you set.','season-note');
    const versions=JSON.parse(JSON.stringify(row.seasonal_artwork||[]));
    const panel=document.createElement('details');
    panel.className='season-art';
    const title=add(panel,'summary');
    const count=()=>{title.textContent='Seasonal artwork ('+versions.length+')'};
    count();
    add(panel,'p','Keep the usual picture in Artwork. The weekly planner suggests a matching version for the date you choose. You can switch back to the original.','season-note');
    const list=add(panel,'div');
    function build(v){
      const box=add(list,'div',null,'season-version');
      const target=select(box,'Artwork for',targets,v.occasion||v.season);
      const hint=add(box,'small',null,'season-note');
      function explain(){
        const period=periods[target.value];
        hint.textContent=period?'Suggested for '+period+'. Set both dates below to use a different window.':
          target.value==='other'?'Set both dates for this occasion.':'Choose when to suggest this artwork.';
      }
      target.onchange=()=>{
        v.season=Object.hasOwn(seasons,target.value)?target.value:'';
        v.occasion=Object.hasOwn(occasions,target.value)?target.value:'';
        explain();
      };
      explain();
      const dates=add(box,'div',null,'season-grid');
      const start=field(dates,'Start (MM-DD)',v.start),end=field(dates,'End (MM-DD)',v.end);
      start.placeholder='12-01';end.placeholder='12-25';
      start.oninput=()=>v.start=start.value.trim();
      end.oninput=()=>v.end=end.value.trim();
      const images=add(box,'div');
      function draw(){
        images.replaceChildren();
        v.art.forEach((ref,index)=>{
          const item=add(images,'div');
          gallery(item,[ref]);
          item.append(action('Remove picture',()=>{v.art.splice(index,1);draw()}));
        });
      }
      const input=uploader(v.art,draw);
      add(box,'label','Upload seasonal pictures').append(input);
      box.append(libraryPicker(v.art,draw),action('Remove this version',()=>{
        versions.splice(versions.indexOf(v),1);
        box.remove();
        count();
      }));
      draw();
      return target;
    }
    let built=false;
    function init(){
      if(!built){built=true;versions.forEach(build)}
    }
    panel.ontoggle=()=>{if(panel.open)init()};
    panel.append(action('+ Add seasonal artwork',()=>{
      init();
      const v={season:'',occasion:'',start:'',end:'',art:[]};
      versions.push(v);
      count();
      build(v).focus();
    }));
    function value(){
      for(const v of versions){
        if(!v.season&&!v.occasion)throw Error('Choose a season or occasion for each artwork version.');
        if(!rules.validVersion(v))throw Error('Check both dates for the seasonal artwork. Use MM-DD for the start and end.');
        if(!v.art?.length)throw Error('Add a picture to each seasonal version or remove the empty version.');
      }
      return {theme_season:season.value||null,theme_occasion:occasion.value||null,seasonal_artwork:versions};
    }
    return {panel,value};
  }
  window.PineSeasonEditor=Object.freeze({filters,editor});
})();
