import postgres from 'npm:postgres@3.4.8';
import {createLockOwner} from './lock-in-owner.mjs';
import {lockOwnerStore} from './lock-in-owner-edge.mjs';
const settings={ownerId:'__EXPLICIT_OWNER_UUID__',publishableKey:'__PINEAPPLE_PUBLISHABLE_KEY__'};
const execute=lockOwnerStore({getEnv:(key:string)=>Deno.env.get(key),postgresFactory:postgres});
Deno.serve(createLockOwner({...settings,execute}));
