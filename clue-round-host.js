(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const name = new URLSearchParams(location.search).get('variant');
  const games = {
    'Who Am I?': {
      mode:'identity', label:'One clue per line · 2 to 6',
      summary:'Let the group guess a mystery identity, one clue at a time.',
      instructions:'Share clue one and wait for guesses. Each new board keeps the earlier clues. Stop as soon as someone gets it.',
      examples:[
        ['Mystery guest 1',['Most of my work happens at night.','My customers sleep through my visits.','I’m in the business of small change.','I collect something from under your pillow.'],['The Tooth Fairy']],
        ['Mystery guest 2',['I once worked on a farm.','I wrote about a tiny creature in a field.','I’m celebrated every January.','Think haggis, a toast and a poem.'],['Robert Burns']],
        ['Mystery guest 3',['Getting to work means going underwater.','I sometimes spend weeks away from daylight.','My office has a periscope.'],['A submariner']]
      ]
    },
    'Guess the Songs': {
      mode:'songs', label:'One clue per song · 2 to 8',
      summary:'Members watch the video and type the titles of the songs they recognise.',
      instructions:'Share your video in the group. Use this board for optional clues and enter your titles in clip order. Once everyone has had time to reply, reveal the titles together.',
      examples:[
        ['Set 1 · In colour',['A submarine in a sunny colour','Rain in a regal colour','A pale shade of winter festivities','A red door gets a very dark makeover'],['Yellow Submarine','Purple Rain','White Christmas','Paint It Black']],
        ['Set 2 · On the move',['Dancing under a downpour','A long and winding route','An expressway straight to the underworld','Walking across a sunbeam'],['Singin’ in the Rain','The Long and Winding Road','Highway to Hell','Walking on Sunshine']],
        ['Set 3 · The mixed bag',['A week with one extra day','The Fab Four have a pass to travel','A pair of Scottish walkers promise a very long stroll','A German song about a sky full of balloons'],['Eight Days a Week','Ticket to Ride','I’m Gonna Be (500 Miles)','99 Luftballons']]
      ]
    },
    'Rewind Friday': {
      mode:'rewind', label:'Backwards film plot',
      summary:'Start with the ending, or reverse the word order of your own line.',
      instructions:'For a song, enter the words in their normal order. Only their order changes. For a film, tell the story backwards and use the plot setting.',
      examples:[
        ['Backwards film 1',['A woman returns to a sinking ship. The ship repairs itself, backs away from an iceberg and takes everyone safely to Southampton.'],['Titanic']],
        ['Backwards film 2',['A family sends a child away, two burglars recover from a series of injuries, and a house gets tidier and tidier.'],['Home Alone']],
        ['Backwards film 3',['A stranded astronaut leaves Earth for a short gardening job on Mars, packs up his potato patch and heads off with his crew.'],['The Martian']]
      ]
    },
    'Zoom In!': {
      mode:'zoom',
      summary:'Show a tiny detail, zoom out in stages and reveal the object.',
      instructions:'Set the crop with the sliders. Save the board as a PNG for each clue. Only the visible crop is exported until you reveal the full picture.',
      examples:[['Practice picture',[],['A cassette tape']]]
    }
  };
  if (!Object.hasOwn(games,name)) return;
  const game = games[name];
  const identity = game.mode === 'identity', songs = game.mode === 'songs';
  const zoom = game.mode === 'zoom', rewind = game.mode === 'rewind';
  const board = $('board'), pen = board.getContext('2d');
  const scales = [8,5,3,1.8];
  let clues=[], answers=[], reverse=false, step=0, revealed=false, picture;
  let photoVersion=0, dirty=false;
  const normal = s => s.trim().replace(/\s+/g,' ');
  const lines = text => text.split(/\r?\n/).map(normal).filter(Boolean);
  const gold='#ffe07a', white='#fffaf1', muted='#d7c6ec';
  const font = (size,weight=700) => { pen.font=weight+' '+size+'px system-ui, sans-serif'; };
  function text(str,x,y,size,colour=white,weight=700,align='center') {
    font(size,weight);
    pen.textAlign=align;
    pen.textBaseline='middle';
    pen.fillStyle=colour;
    pen.fillText(str,x,y);
  }
  function box(c,x,y,w,h,r,fill){
    c.beginPath();
    c.roundRect(x,y,w,h,r);
    c.fillStyle=fill;
    c.fill();
  }
  // This drawn practice object is available even with no connection or image file.
  function cassette(){
    const artwork=document.createElement('canvas');
    artwork.width=1400; artwork.height=1000;
    const c=artwork.getContext('2d');
    const disc=(x,y,r,fill)=>{
      c.fillStyle=fill;c.beginPath();c.arc(x,y,r,0,2*Math.PI);c.fill();
    };
    const bg=c.createLinearGradient(0,0,1400,1000);
    bg.addColorStop(0,'#fea559');bg.addColorStop(1,'#f04c77');
    c.fillStyle=bg;c.fillRect(0,0,1400,1000);
    c.translate(700,500);c.rotate(-.095);
    box(c,-565,-319,1150,710,46,'#6c254b70');
    box(c,-575,-355,1150,710,46,'#180f29');
    box(c,-554,-334,1108,668,34,'#3b304a');
    box(c,-504,-293,1008,469,32,'#ffe9bd');
    for (let i=0;i<4;i++)box(c,-504,-106+i*46,1008,47,0,['#e75067','#ff9c4b','#ffc658','#228e98'][i]);
    box(c,-390,-143,780,268,134,'#1d172b');
    box(c,-155,-70,310,120,12,'#a798a4');
    box(c,-112,-70,224,120,0,'#462746');
    for (const side of [-1,1]){
      const x=side*260;
      disc(x,-9,99,'#fff3d4');disc(x,-9,73,'#281736');
      for(let i=0;i<6;i++){
        c.save();c.translate(x,-9);c.rotate(i*Math.PI/3);
        box(c,-12,-81,24,36,3,'#fff3d4');c.restore();
      }
      for(const y of [-302,302]){
        disc(side*522,y,17,'#ada0ad');
        box(c,side*522-10,y-3,20,6,1,'#241c30');
      }
    }
    box(c,-353,230,706,120,24,'#22162f');
    for (const x of [-272,-185,185,272])disc(x,297,24,'#0d0812');
    c.fillStyle='#2d1535';c.font='900 61px system-ui';
    c.fillText('A',-460,-205);c.fillText('90',360,-205);
    box(c,-377,-229,690,5,2,'#996a77');
    return artwork;
  }
  function drawPhoto(){
    const w=picture.width, h=picture.height;
    const scale= revealed ? Math.min(880/w,645/h) : Math.max(880/w,645/h)*scales[step];
    const vw=Math.min(w,880/scale), vh=Math.min(h,645/scale);
    const left=(w-vw)*Number($('x').value)/100, top=(h-vh)*Number($('y').value)/100;
    pen.save();
    pen.beginPath();pen.roundRect(60,246,880,645,28);pen.clip();
    pen.drawImage(picture,left,top,vw,vh,500-vw*scale/2,568-vh*scale/2,vw*scale,vh*scale);
    pen.restore();
  }
  function wrap(str,limit){
    const parts=[];
    let line='';
    for(const word of str.split(' ')){
      const joined=line?line+' '+word:word;
      if(pen.measureText(joined).width<=limit){line=joined;continue;}
      if(line)parts.push(line);
      line='';
      for(const letter of word){
        if(pen.measureText(line+letter).width>limit){parts.push(line);line='';}
        line+=letter;
      }
    }
    if(line)parts.push(line);
    return parts;
  }
  function rows(values,top,space,numbered){
    const width=numbered?726:804;
    let size=values.length===1?66:48, wrapped, height;
    do {
      font(size);
      wrapped=values.map(v=>wrap(v,width));
      height=wrapped.reduce((h,a)=>h+a.length*size*1.28+44,0);
      if(height<=space)break;
      size-=2;
    }while(size>=18);
    let y=top+(space-height)/2;
    wrapped.forEach((lines,i)=>{
      const mid=y+(lines.length*size*1.28+32)/2;
      box(pen,52,y,896,lines.length*size*1.28+32,24,'#ffffff12');
      if(numbered)text(String(i+1).padStart(2,'0'),115,mid,36,gold,850);
      lines.forEach((line,j)=>text(line,numbered?174:500,mid+(j-(lines.length-1)/2)*size*1.28,size,white,700,numbered?'left':'center'));
      y+=lines.length*size*1.28+44;
    });
  }
  // The post, accessible description and PNG all derive from the same public state.
  function visible(){
    if(revealed)return {badge:'THE REVEAL',values:answers,footer:songs?'How many did you get?':'Did you get it right?'};
    if(zoom)return {badge:'DETAIL '+(step+1)+' / '+scales.length,values:[],footer:'What’s the object?'};
    if(songs)return {badge:clues.length+' SONGS',values:clues,footer:'Type the song titles you hear!'};
    if(identity)return {badge:'CLUE '+(step+1)+' / '+clues.length,values:clues.slice(0,step+1),footer:'Who do you think it is?'};
    const line=reverse?clues[0].split(' ').reverse().join(' '):clues[0];
    return {badge:reverse?'REVERSED WORDS':'BACKWARDS PLOT',values:[line],footer:reverse?'Name the song':'Name the film'};
  }
  function post(){
    const {badge,values,footer}=visible();
    return [name,badge,...values.map((v,i)=>values.length>1?(i+1)+'. '+v:v),footer].join('\n');
  }
  function draw(note=''){
    const {badge,values,footer}=visible();
    const bg=pen.createLinearGradient(0,0,940,1070);
    bg.addColorStop(0,'#492364');bg.addColorStop(.6,'#25163e');bg.addColorStop(1,'#160d2c');
    pen.fillStyle=bg;pen.fillRect(0,0,1000,1100);
    for(let i=0;i<5;i++){
      box(pen,61+i*18,52,9,24+14*(i%3),5,i%2?'#fb8cca':gold);
      box(pen,929-i*18,52,9,24+14*(i%3),5,i%2?'#fb8cca':gold);
    }
    text('P I N E A P P L E   G A M E S',500,70,28,gold,850);
    text(name,500,156,78,white,900);
    box(pen,52,215,896,3,1,'#76528f');
    if(zoom)drawPhoto();
    if(values.length)rows(values,zoom?905:242,zoom?154:644,values.length>1);
    if(!zoom||!revealed){
      text(footer,500,1020,43,gold);
      box(pen,327,899,346,66,33,'#562a64');
      text(badge,500,932,30,'#ffb7db',850);
    }
    board.setAttribute('aria-label',post());
    $('advance').hidden=revealed||!(identity||zoom)||step+1>=(zoom?scales.length:clues.length);
    $('advance').textContent=zoom?'Zoom out':'Next clue';
    $('reveal').hidden=revealed;
    $('reset').hidden=!revealed;
    $('restart').hidden=step===0;
    $('restart').textContent=zoom?'Reset zoom':'Restart clues';
    $('fallback').hidden=true;
    $('fallback').value='';
    $('status').textContent=note||(revealed?'Reveal visible on the board.':zoom?'Save the picture to include the crop.':'The answer is covered.');
  }
  function fillEditor(){
    $('question').value=clues.join('\n');
    $('answer').value=answers.join('\n');
    $('rewindMode').value=reverse?'reverse':'story';
    if(rewind)$('promptLabel').textContent=reverse?'Enter your line in normal order':'Backwards film plot';
    $('problem').textContent='';
    dirty=false;
  }
  function example(index){
    const [,q,a]=game.examples[index];
    clues=q.slice();answers=a.slice();
    if(zoom){
      photoVersion++;
      $('photo').value='';
      $('x').value=27;$('y').value=49;
      picture=cassette();
    }
    step=0;revealed=false;reverse=false;
    $('sample').value=String(index);
    $('editor').open=false;
    fillEditor();draw();
  }
  $('edit').oninput=()=>{
    dirty=true;
    $('problem').textContent='';
    if(rewind)$('promptLabel').textContent=$('rewindMode').value==='reverse'?'Enter your line in normal order':'Backwards film plot';
  };
  $('edit').onsubmit=e=>{
    e.preventDefault();
    const q=rewind?[normal($('question').value)]:lines($('question').value);
    const a=lines($('answer').value);
    const error=msg=>{$('problem').textContent=msg;};
    if(identity&&(q.length<2||q.length>6))return error('Enter 2 to 6 clues, one per line.');
    if(songs&&(q.length<2||q.length>8||q.length!==a.length))return error('Add 2 to 8 clues and the same number of titles, one per line.');
    if(rewind&&!q[0])return error('Add a line or film plot.');
    if(!songs&&a.length!==1)return error('Enter one answer on a single line.');
    const max=rewind?280:identity?100:72;
    if(q.some(line=>line.length>max))return error('Keep each clue to '+max+' characters or fewer.');
    if(a.some(line=>line.length>(zoom?48:72)))return error('Keep each answer to '+(zoom?48:72)+' characters or fewer.');
    reverse=rewind&&$('rewindMode').value==='reverse';
    clues=q;answers=a;
    $('sample').value='';
    step=0;revealed=false;
    $('editor').open=false;
    fillEditor();draw('Updated. Answer covered.');
    board.scrollIntoView({block:'nearest'});
  };
  $('photo').onchange=async()=>{
    const file=$('photo').files[0];
    if(!file)return;
    const version=++photoVersion;
    const objectURL=URL.createObjectURL(file);
    try{
      if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>20971520)throw Error();
      const img=new Image();
      img.src=objectURL;
      await img.decode();
      if(version!==photoVersion)return;
      picture=img;
      $('x').value=$('y').value=50;
      $('sample').value='';
      answers=[];
      step=0;revealed=false;
      fillEditor();
      $('editor').open=true;
      draw('Picture ready. Add the answer in the host settings.');
    }catch{
      if(version!==photoVersion)return;
      $('photo').value='';
      $('status').textContent='Choose a JPG, PNG or WebP image up to 20 MB. The previous board is unchanged.';
    }finally{URL.revokeObjectURL(objectURL);}
  };
  for(const id of ['x','y'])$(id).oninput=()=>{step=0;revealed=false;draw();};
  $('advance').onclick=()=>{step=Math.min(step+1,(zoom?scales.length:clues.length)-1);draw();};
  $('reveal').onclick=()=>{
    if(dirty||!answers.length){
      $('editor').open=true;
      $('problem').textContent='Apply the answer to this round before revealing.';
      $('answer').focus();
      return;
    }
    revealed=true;
    window.PineRound?.cue('reveal');
    $('editor').open=false;
    draw();
  };
  $('reset').onclick=()=>{revealed=false;draw();};
  $('restart').onclick=()=>{step=0;revealed=false;draw();};
  $('copy').onclick=async()=>{
    const message=post();
    try{
      await navigator.clipboard.writeText(message);
      if(post()===message)$('status').textContent=zoom?'Caption copied. Save the PNG for the picture.':'Post copied.';
    }catch{
      if(post()!==message)return;
      $('fallback').hidden=false;
      $('fallback').value=message;
      $('fallback').select();
      $('status').textContent='Select the post and copy it manually.';
    }
  };
  $('image').onclick=()=>{
    const filename=game.mode+'-'+(revealed?'reveal':step+1)+'.png';
    const link=document.createElement('a');
    link.href=board.toDataURL('image/png');
    link.download=filename;
    link.click();
    $('status').textContent='Board prepared. Check your downloads for '+filename+'.';
  };
  document.title=name+' · Pineapple Games';
  $('name').textContent=name;
  $('app').hidden=false;
  $('summary').textContent=game.summary;
  $('instructions').textContent=game.instructions;
  $('crop').hidden=!zoom;
  $('clues').hidden=zoom;
  $('rewind').hidden=!rewind;
  $('promptLabel').textContent=game.label||'Clues';
  $('answerLabel').textContent=songs?'Song titles in order · one per line':'Answer';
  $('editor').querySelector('summary').textContent=zoom?'Edit answer':songs?'Edit clues & titles':'Edit clues & answer';
  $('copy').textContent=zoom?'Copy caption':'Copy post';
  $('reveal').textContent=songs?'Reveal titles':'Reveal answer';
  const custom=new Option('Your round','');
  custom.disabled=true;
  $('sample').add(custom);
  game.examples.forEach(([title],i)=>$('sample').add(new Option(title,String(i))));
  let previous='0';
  $('sample').onfocus=()=>{previous=$('sample').value;};
  $('sample').onchange=()=>{
    if((dirty||previous==='')&&!confirm('Replace your edits with this example?')){
      $('sample').value=previous;
      return;
    }
    previous=$('sample').value;
    example(Number(previous));
  };
  example(0);
})();
