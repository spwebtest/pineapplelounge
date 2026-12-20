// Package as index.ts with the nine server modules listed in the roadmap.
// Inject the verified configuration only during an isolated deployment.
import postgres from 'npm:postgres@3.4.8';
import {createCalendarOwnerEdge} from './calendar-owner-edge.mjs';
const settings={
 ownerId:'__EXPLICIT_OWNER_UUID__',
 publishableKey:'__PINEAPPLE_PUBLISHABLE_KEY__',
 getEnv:(key:string)=>Deno.env.get(key),
 postgresFactory:postgres
};
Deno.serve(createCalendarOwnerEdge(settings));
