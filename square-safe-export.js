/* Square Reveal only. Rasterise revealed pixels into a new opaque canvas.
 * Hidden cells never draw the source image. The generic stage capture replaces
 * the mystery board inside its clone before rendering the rest of the stage. */
(function(root){
'use strict';
function snapshot(stage){
 const board=stage.querySelector('#board'),art=stage.querySelector('#art'),tiles=stage.querySelector('#tiles'),answer=stage.querySelector('#answerShow');
 if(!board||!art||!tiles||!answer||art.hidden||!art.complete||!art.naturalWidth||!art.naturalHeight||board.clientWidth<1||board.clientHeight<1)throw Error('Build and load the mystery picture first.');
 const cols=Number(tiles.style.gridTemplateColumns.match(/^repeat\((\d+),\s*1fr\)$/)?.[1]),rows=Number(tiles.style.gridTemplateRows.match(/^repeat\((\d+),\s*1fr\)$/)?.[1]);
 const cells=[...tiles.children];
 if(!Number.isInteger(cols)||!Number.isInteger(rows)||cols<1||rows<1||cols>6||rows>6||cells.length!==cols*rows||cells.some((b,i)=>b.tagName!=='BUTTON'||b.textContent.trim()!==String(i+1)))throw Error('Invalid square board. Build it again.');
 return {board,art,answer,cols,rows,open:cells.map(b=>b.classList.contains('open')),src:art.currentSrc||art.src,width:board.clientWidth,height:board.clientHeight,answerVisible:!answer.hidden,answerText:answer.hidden?'':answer.textContent};
}
function flatten(stage){
 const s=snapshot(stage),{board,art,cols,rows,width,height}=s;
 const scale=Math.min(2,1800/Math.max(width,height)),w=Math.max(cols,Math.round(width*scale)),h=Math.max(rows,Math.round(height*scale));
 const canvas=stage.ownerDocument.createElement('canvas');canvas.width=w;canvas.height=h;
 const ctx=canvas.getContext('2d',{alpha:false});
 if(!ctx)throw Error('Image export unavailable.');
 // Match the existing object-fit: cover, centred board, with an opaque base.
 const factor=Math.max(w/art.naturalWidth,h/art.naturalHeight),sw=w/factor,sh=h/factor,sx=(art.naturalWidth-sw)/2,sy=(art.naturalHeight-sh)/2;
 const styles=getComputedStyle(stage.ownerDocument.documentElement);
 const panel=styles.getPropertyValue('--panel').trim()||'#29153e',bg=styles.getPropertyValue('--bg').trim()||'#100919',edge=styles.getPropertyValue('--edge').trim()||'#c45aff',accent=styles.getPropertyValue('--accent').trim()||'#ffe17b';
 ctx.fillStyle=bg;ctx.fillRect(0,0,w,h);ctx.textAlign='center';ctx.textBaseline='middle';
 for(let i=0;i<s.open.length;i++){
  const c=i%cols,r=Math.floor(i/cols),x=Math.floor(c*w/cols),y=Math.floor(r*h/rows),x2=Math.floor((c+1)*w/cols),y2=Math.floor((r+1)*h/rows),cw=x2-x,ch=y2-y;
  if(s.open[i]){
   ctx.save();ctx.beginPath();ctx.rect(x,y,cw,ch);ctx.clip();ctx.drawImage(art,sx+x/factor,sy+y/factor,cw/factor,ch/factor,x,y,cw,ch);ctx.restore();
  }else{
   const gradient=ctx.createLinearGradient(x,y,x2,y2);gradient.addColorStop(0,panel);gradient.addColorStop(1,bg);ctx.fillStyle=gradient;ctx.fillRect(x,y,cw,ch);
   ctx.strokeStyle=edge;ctx.lineWidth=Math.max(1,scale);ctx.strokeRect(x+.5,y+.5,Math.max(0,cw-1),Math.max(0,ch-1));ctx.fillStyle=accent;ctx.font='bold '+Math.max(12,Math.floor(Math.min(cw,ch)*.42))+'px system-ui';ctx.fillText(String(i+1),x+cw/2,y+ch/2);
  }
 }
 // Fail closed for cross-origin/tainted images; never fall back to raw art.
 try{ctx.getImageData(0,0,1,1)}catch{throw Error('Picture cannot be safely exported. Upload a local copy.');}
 let applied=false;
 function current(){
  const n=snapshot(stage);
  return n.board===board&&n.art===art&&n.src===s.src&&n.cols===cols&&n.rows===rows&&n.width===width&&n.height===height&&n.answerVisible===s.answerVisible&&n.answerText===s.answerText&&n.open.every((v,i)=>v===s.open[i]);
 }
 return Object.freeze({onclone(doc){
  const cloned=doc.querySelector('#stage[data-pine-safe-capture="square"]'),target=cloned?.querySelector('#board'),answer=cloned?.querySelector('#answerShow');
  if(!cloned||!target||!answer||!current())throw Error('Board changed. Prepare a new image.');
  const clean=doc.createElement('canvas');clean.width=w;clean.height=h;clean.style.cssText='display:block;width:100%;height:100%;';clean.getContext('2d').drawImage(canvas,0,0);
  target.replaceChildren(clean); // No source art element or CSS button overlay remains.
  if(!s.answerVisible)answer.remove();
  applied=true;
 },assertCurrent(){if(!applied||!current())throw Error('Safe board capture not confirmed. Prepare a new image.');}});
}
root.PineSquareSafeExport=Object.freeze({prepare:flatten});
})(window);
