import {preparePublicGuessContent,createPublicGuessQuestion} from './public-guess-content.mjs';

/** Trusted host content only. Each stage must be a separately rendered, reviewed
 * flattened image; never send the original photo with a client-side cover.
 * No image generation, network, publishing, or storage operations. */
export function prepareScottySquareReveal({squareCount,question='Where’s Scotty?',answer,variants=[],stages}={}){
 if(![12,20].includes(squareCount)||!Array.isArray(stages)||!stages.length||stages.length>squareCount)throw Error('Use a 12 or 20 square board');
 let prior=new Set(),seenFiles=new Set();
 const prepared=stages.map((stage,index)=>{
  if(!stage||!Array.isArray(stage.revealedSquares)||!stage.revealedSquares.length||stage.revealedSquares.some(n=>!Number.isInteger(n)||n<1||n>squareCount)||stage.flattened!==true||stage.reviewed!==true)throw Error('Reviewed flattened stages required');
  const cells=new Set(stage.revealedSquares);
  if(cells.size!==stage.revealedSquares.length||cells.size<=prior.size||[...prior].some(n=>!cells.has(n))||cells.size===squareCount)throw Error('Stages must progressively reveal part of the board; full picture is reserved for reveal');
  const c=preparePublicGuessContent({format:'where-scotty',question,answer,variants,photo:stage.photo});
  if(seenFiles.has(c.photoId))throw Error('Each stage needs a distinct exported picture');
  seenFiles.add(c.photoId);prior=cells;
  return Object.freeze({index:index+1,revealedCount:cells.size,question:c.question,photoId:c.photoId,privateRound:c.privateRound});
 });
 const summary=Object.freeze({format:'where-scotty',squareCount,stageCount:prepared.length});
 // Present only the requested, host-authorized stage, not future images or raw answer.
 return Object.freeze({summary,privateRound:prepared[0].privateRound,stagePost(index,destination){
  if(!Number.isInteger(index)||index<1||index>prepared.length)throw Error('Invalid stage');
  const stage=prepared[index-1];
  return createPublicGuessQuestion({...destination,question:stage.question,questionPhotoId:stage.photoId,format:'where-scotty'});
 }});
}
