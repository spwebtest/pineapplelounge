import {createHealthHandler} from './health.mjs';
Deno.serve(createHealthHandler((key:string)=>Deno.env.get(key)));
