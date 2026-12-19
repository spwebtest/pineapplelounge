/** Actual pinned Postgres.js driver, server-side only.
 * No credentials are read from public config. Call from a trusted entrypoint.
 */
import postgres from 'postgres';
import {createStagingTeaserPostgres} from '../staging-teaser-postgres.mjs';
export function createStagingTeaserDriver(config){
 return createStagingTeaserPostgres({...config,postgresFactory:postgres});
}
