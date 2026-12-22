// Shared browsing and manual planning rules. Do not change posting eligibility.
(() => {
  'use strict';
  const seasons = Object.freeze({'all-year':'All year',spring:'Spring',summer:'Summer',autumn:'Autumn',winter:'Winter'});
  const occasions = Object.freeze({christmas:'Christmas',halloween:'Halloween',valentine:'Valentine’s Day',easter:'Easter','new-year':'New Year',other:'Other occasions',none:'No occasion'});
  const windows = {christmas:['12-01','12-26'],halloween:['10-01','10-31'],valentine:['02-01','02-14'],'new-year':['12-31','01-01']};
  const quarters = {winter:['12-01','02-29'],spring:['03-01','05-31'],summer:['06-01','08-31'],autumn:['09-01','11-30']};
  const formatter=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',year:'numeric',month:'2-digit',day:'2-digit'});
  function today(date=new Date()){return formatter.format(date).split('/').reverse().join('-')}
  const validISO=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&
    Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
  const validMD=s=>validISO('2000-'+s);
  const inside=(md,start,end)=>start<=end?md>=start&&md<=end:md>=start||md<=end;
  // Gregorian Easter Sunday, then Good Friday through Easter Monday.
  function easter(year){
    const a=year%19,b=Math.floor(year/100),c=year%100;
    const h=(19*a+b-Math.floor(b/4)-Math.floor((b-Math.floor((b+8)/25)+1)/3)+15)%30;
    const l=(32+2*(b%4)+2*Math.floor(c/4)-h-c%4)%7;
    const n=h+l-7*Math.floor((a+11*h+22*l)/451)+114;
    return [-2,1].map(offset=>new Date(Date.UTC(year,Math.floor(n/31)-1,n%31+1+offset)).toISOString().slice(5,10));
  }
  function occasionWindow(occasion,year){
    return occasion==='easter'?easter(year):Object.hasOwn(windows,occasion)?windows[occasion]:undefined;
  }
  function inferOccasion(r){
    if(Object.hasOwn(occasions,r.theme_occasion))return r.theme_occasion;
    const name=r.name||'';
    if(/\b(new year|hogmanay|happy nudes year)\b/i.test(name))return 'new-year';
    if(/\bhallowe['’]?en\b/i.test(name))return 'halloween';
    if(/\bvalentine/i.test(name))return 'valentine';
    if(/\beaster\b/i.test(name))return 'easter';
    if(/\b(christmas|xmas|boxing day|santa|mistletoe|yuletide)\b/i.test(name))return 'christmas';
    if(r.register!=='Seasonal')return 'none';
    if(r.season_start==='12-01'&&r.season_end==='12-25')return 'christmas';
    if(/\b(black friday|burns night)\b/i.test(name))return 'other';
    return 'none';
  }
  function tags(r){
    const dated=r.register==='Seasonal';
    const occasion=inferOccasion(r);
    const hint=!dated&&occasion==='none'&&/\b(spring|summer|autumn|winter)\b/i.exec(r.name||'');
    return {season:r.theme_season||(hint?hint[1].toLowerCase():''),occasion,dated,
      start:dated?r.season_start:null,end:dated?r.season_end:null};
  }
  function span(t,year){
    if(t.start||t.end)return validMD(t.start)&&validMD(t.end)?[t.start,t.end]:null;
    return occasionWindow(t.occasion,year)||null;
  }
  function categories(t,year){
    if(Object.hasOwn(seasons,t.season))return [t.season];
    const range=span(t,year);
    if(!range)return t.dated||t.occasion==='other'?[]:['all-year'];
    return Object.keys(quarters).filter(s=>inside(quarters[s][0],...range)||inside(range[0],...quarters[s]));
  }
  function current(t,date){
    if(!validISO(date))return false;
    const md=date.slice(5),range=span(t,Number(date.slice(0,4)));
    if(t.dated&&(!validMD(t.start)||!validMD(t.end)))return false;
    if(t.start||t.end)return !!range&&inside(md,...range);
    if(range)return inside(md,...range);
    return Object.hasOwn(quarters,t.season)&&inside(md,...quarters[t.season]);
  }
  function validVersion(v){
    if(!v||typeof v!=='object'||(v.season&&!Object.hasOwn(quarters,v.season))||
        (v.occasion&&(!Object.hasOwn(occasions,v.occasion)||v.occasion==='none')))return false;
    if(v.start||v.end)return validMD(v.start)&&validMD(v.end);
    return v.occasion? v.occasion!=='other':!!v.season;
  }
  function versionArt(row){
    if(!row.owner_id||!Array.isArray(row.seasonal_artwork))return [];
    const prefix='media:'+row.owner_id+'/';
    return row.seasonal_artwork.filter(validVersion).map(v=>({...v,
      art:(Array.isArray(v.art)?v.art:[]).filter(a=>typeof a==='string'&&a.startsWith(prefix)&&a.length>prefix.length&&
        !a.split('/').some(p=>!p||p==='.'||p==='..')&&!/\.mp4$/i.test(a))
    })).filter(v=>v.art.length);
  }
  function label(t,year=Number(today().slice(0,4))){
    const labels=categories(t,year).map(s=>seasons[s]);
    if(t.occasion&&t.occasion!=='none')labels.push(occasions[t.occasion]);
    if(t.start&&t.end)labels.push(t.start===t.end?t.start:t.start+' – '+t.end);
    else if(t.dated)labels.push('Dates needed');
    return labels.filter(Boolean).join(' · ');
  }
  function hit(t,season,occasion,date){
    return (!occasion||(t.occasion||'none')===occasion)&&(!season||
      (season==='now'?current(t,date):categories(t,Number(date.slice(0,4))).includes(season)));
  }
  function matches(row,season,occasion,date=today()){
    return !season&&!occasion||hit(tags(row),season,occasion,date)||
      versionArt(row).some(v=>hit(v,season,occasion,date));
  }
  const priority=v=>v.occasion?3:v.start?2:1;
  function choices(row,season,occasion,date){
    const seen=new Set();
    return versionArt(row).filter(v=>hit(v,season,occasion,date))
      .sort((a,b)=>priority(b)-priority(a))
      .flatMap(v=>v.art.map((ref,i)=>({ref,name:label(v,Number(date.slice(0,4)))+(v.art.length>1?' · '+(i+1):'')})))
      .filter(x=>!seen.has(x.ref)&&seen.add(x.ref));
  }
  function activeArt(row,date){
    return validISO(date)?choices(row,'now','',date):[];
  }
  function cover(row,season,occasion,date=today()){
    const options=season||occasion?choices(row,season,occasion,date):activeArt(row,date);
    return options[0]||null;
  }
  window.PineThemeSeasons=Object.freeze({seasons,occasions,today,validMD,tags,validVersion,versionArt,
    label,matches,activeArt,cover,occasionWindow});
})();
