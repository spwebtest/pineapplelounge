import postgres from "npm:postgres@3.4.8";
import { createStagingTeaserPostgres } from "./staging-teaser-postgres.mjs";
import { createStagingHealthHandler } from "./staging-teaser-health.mjs";

Deno.serve(createStagingHealthHandler({
  getEnv: (name: string) => Deno.env.get(name),
  createConnection: (config: Parameters<typeof createStagingTeaserPostgres>[0]) =>
    createStagingTeaserPostgres({ ...config, postgresFactory: postgres }),
}));
