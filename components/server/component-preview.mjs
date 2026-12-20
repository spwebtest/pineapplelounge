/** Pure test-plan resolver, NOT an authorisation or runtime activation mechanism.
 * This intentionally accepts no production environment and no manager draft.
 * Caller must authenticate separately before obtaining a genuine test manifest.
 * A successful preview proves only that the explicit pair was browser-tested. */
const games = new Set(['polo-game','pineapple-catchphrase','pineapple-fortunes']);
const presentation = new Set(['intro','outro','background','celebration']);
export function previewTestComponents({environment, manifest, gameId} = {}) {
  const unchanged = reason => Object.freeze({status:'legacy-unchanged',reason,components:Object.freeze([])});
  if (environment !== 'isolated-test') return unchanged('test-only');
  if (!games.has(gameId)) return unchanged('unverified-game');
  if (!manifest || manifest.version !== 1 || manifest.mode !== 'explicit-test-preview' ||
      manifest.gameId !== gameId || !Array.isArray(manifest.components) ||
      !manifest.components.length || manifest.components.length > presentation.size)
    return unchanged('invalid-manifest');
  const selected = new Set(manifest.components);
  if (selected.size !== manifest.components.length || [...selected].some(c=>!presentation.has(c)))
    return unchanged('unverified-component');
  return Object.freeze({status:'preview-only',gameId,components:Object.freeze([...selected].sort())});
}
