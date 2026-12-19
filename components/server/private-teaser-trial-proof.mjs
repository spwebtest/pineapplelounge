/** One-trial domain-separated relay capability; the existing bot secret
 * never leaves its original server, and staging sees only the derived proof. */
const hex=a=>Array.from(new Uint8Array(a),b=>b.toString(16).padStart(2,'0')).join('');
const enc=new TextEncoder();
const shape=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
export async function deriveTrialRelayProof(token,nonce,scope="private"){
 if(typeof token!=='string'||token.length<25||!shape(nonce)||!['private','public-topic'].includes(scope))throw Error('Invalid trial relay configuration');
 const key=await crypto.subtle.importKey('raw',enc.encode(token),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 return hex(await crypto.subtle.sign('HMAC',key,enc.encode('pineapple-'+(scope==='private'?'private-teaser':'public-topic')+'-relay-v1:'+nonce)));
}
export async function trialRelayDigest(proof){if(!shape(proof))throw Error('Invalid trial proof');return hex(await crypto.subtle.digest('SHA-256',enc.encode(proof)));}
export async function verifyTrialRelayProof(proof,digest){
 if(!shape(proof)||!shape(digest))return false;
 const value=await trialRelayDigest(proof);let diff=0;for(let i=0;i<64;i++)diff|=value.charCodeAt(i)^digest.charCodeAt(i);return diff===0;
}
