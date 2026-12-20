import assert from 'node:assert/strict';
import {createHostAuthorizer} from '../components/server/host-authorizer.mjs';
const owner='00000000-0000-0000-0000-000000000001',limited='00000000-0000-0000-0000-000000000002',member='00000000-0000-0000-0000-000000000003';
const grants=new Map([[owner,{enabled:true,role:'owner'}],[limited,{enabled:true,role:'restricted-host',quizScopes:['movie-lock-in']}],[member,{enabled:true,role:'member'}]]);
const users={owner:{id:owner},limited:{id:limited,user_metadata:{role:'owner'}},member:{id:member,app_metadata:{role:'owner'}},unknown:{id:'00000000-0000-0000-0000-000000000004'},anonymous:{id:owner,is_anonymous:true},invalid:{id:'not-uuid'}};
let calls=0,fail=false;
const config={authOrigin:'https://fixture.invalid',publishableKey:'fictional',lookupGrant:async id=>grants.get(id),fetchImpl:async (url,opts)=>{
 calls++;assert.equal(url,'https://fixture.invalid/auth/v1/user');assert.equal(opts.method,'GET');assert.equal(opts.redirect,'error');assert.equal(opts.cache,'no-store');assert.equal(opts.headers.apikey,'fictional');assert.ok(opts.signal);
 if(fail)throw Error('provider unavailable');
 const user=users[opts.headers.Authorization.slice(7)];
 return new Response(JSON.stringify(user||{}),{status:user?200:401});
}};
const auth=createHostAuthorizer(config),draft='manage-component-drafts',quiz='host-quiz';
assert.deepEqual(await auth('Bearer owner',draft),{allowed:true,owner});
assert.deepEqual(await auth('Bearer limited',quiz,'movie-lock-in'),{allowed:true,owner:limited});
for(const [token,cap,scope] of [['limited',draft],['limited',quiz,'other'],['member',draft],['member',quiz,'movie-lock-in'],['unknown',draft],['anonymous',draft],['invalid',draft],['expired',draft],['owner','publish'],['owner',quiz,'../x']])assert.deepEqual(await auth('Bearer '+token,cap,scope),{allowed:false});
for(const cap of ['save-disabled-daily-calendar','enable-daily-calendar']){
 assert.deepEqual(await auth('Bearer owner',cap,'pineapple-games-test-806'),{allowed:true,owner});
 for(const token of ['limited','member'])assert.deepEqual(await auth('Bearer '+token,cap,'pineapple-games-test-806'),{allowed:false});
 assert.deepEqual(await auth('Bearer owner',cap,'main-group'),{allowed:false});
}
const before=calls;
for(const header of [undefined,null,[], 'owner','Bearer owner, Bearer limited','Bearer owner\n','Bearer '+ 'x'.repeat(8192)])assert.deepEqual(await auth(header,draft),{allowed:false});
assert.equal(calls,before);
grants.get(owner).enabled=false;assert.deepEqual(await auth('Bearer owner',draft),{allowed:false});grants.get(owner).enabled=true;
fail=true;assert.deepEqual(await auth('Bearer owner',draft),{allowed:false});fail=false;
const badLookup=createHostAuthorizer({...config,lookupGrant:()=>{throw Error('unavailable')}});
assert.deepEqual(await badLookup('Bearer owner',draft),{allowed:false});
for(const authOrigin of ['http://fixture.invalid','https://u:p@fixture.invalid','https://fixture.invalid/path','https://fixture.invalid?x=1'])assert.throws(()=>createHostAuthorizer({...config,authOrigin}));
console.log('PASS server host authorization: provider-verified identity, owner/restricted/member separation, scope, revocation, malformed credentials, closed on provider or grant failure');
