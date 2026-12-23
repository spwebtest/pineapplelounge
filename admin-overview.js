// Read-only totals for the owner workspace. The existing admin sign-in supplies
// auth, api and key. No second sign-in, storage writes or elevated credentials.
window.PineAdminOverview = (() => {
  'use strict';
  const owner = 'b5646017-ed08-4ee0-8979-bf80fa0b070e';
  const unavailable = () => ({
    games: null, themes: null, approvals: null, failures: null, skippedThemes: null
  });

  function gameSummary(rows) {
    const summary = {ready: 0, testing: 0, development: 0, planned: 0, total: rows.length};
    for (const {readiness} of rows) {
      const state = readiness.toLowerCase();
      if (!['ready', 'testing', 'development', 'planned'].includes(state)) return null;
      summary[state]++;
    }
    return summary;
  }

  function themeSummary(rows) {
    let ready = 0, missingArtwork = 0;
    for (const row of rows) {
      // Share the picker's checks for private artwork, captions and seasonal dates.
      if (row.owner_id !== owner) return null;
      const stage = window.PineThemeArt.stage(row);
      if (stage === 'ready') ready++;
      if (stage === 'missing') missingArtwork++;
    }
    return {ready, total: rows.length, notReady: rows.length - ready, missingArtwork};
  }

  async function load() {
    if (typeof auth === 'undefined' || auth?.user?.id !== owner || !auth.access_token) {
      return unavailable();
    }
    const session = auth;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    const since = new Date(Date.now() - 7 * 86400000).toISOString();

    async function request(table, params, method) {
      const url = new URL('/rest/v1/' + table, api);
      url.search = new URLSearchParams(params);
      const response = await fetch(url, {
        method, cache: 'no-store', redirect: 'error', signal: controller.signal,
        headers: {apikey: key, Authorization: 'Bearer ' + session.access_token, Prefer: 'count=exact'}
      });
      const range = response.headers.get('content-range')?.match(/^(?:\*|\d+-\d+)\/(\d+)$/);
      if (!response.ok || !range || !Number.isSafeInteger(Number(range[1]))) {
        throw Error('Count unavailable');
      }
      return {response, total: Number(range[1])};
    }

    // Count privately on the server. Do not download names, messages or votes.
    async function count(table, filters) {
      return (await request(table, {select: 'id', ...filters, limit: 1}, 'HEAD')).total;
    }

    async function summary(table, params, summarise) {
      const rows = [];
      let expected;
      do {
        const {response, total} = await request(table, {
          ...params, limit: 500, offset: rows.length
        }, 'GET');
        const page = await response.json();
        // Retry on a later refresh if an import changed the total during paging.
        if (expected !== undefined && total !== expected) return null;
        if (!Array.isArray(page) || (!page.length && total) || rows.length + page.length > total) return null;
        rows.push(...page);
        expected = total;
      } while (rows.length < expected);
      return summarise(rows);
    }

    try {
      const recent = {updated_at: 'gte.' + since};
      const [games, themes, drafts, submissions, themeErrors, pollErrors, skippedThemes] =
        await Promise.all([
          summary('game_catalogue', {
            select: 'readiness', or: '(description.is.null,description.not.like.Artwork classification:*)', order: 'game_id.asc'
          }, gameSummary),
          summary('daily_themes', {
            select: 'owner_id,is_ready,artwork,variations,description,telegram_caption,register,season_start,season_end',
            owner_id: 'eq.' + owner, order: 'id.asc'
          }, themeSummary),
          count('community_events', {approval_status: 'eq.Draft'}),
          count('scottish_event_submissions', {status: 'eq.Pending'}),
          count('daily_theme_post_history', {...recent, status: 'eq.failed'}),
          count('telegram_poll_jobs', {...recent, status: 'eq.failed', owner_id: 'eq.' + owner}),
          count('daily_theme_post_history', {...recent, status: 'eq.cancelled'})
        ].map(promise => promise.catch(() => null)));
      if (auth !== session || auth?.user?.id !== owner) return unavailable();
      return {
        games, themes, skippedThemes,
        approvals: drafts === null || submissions === null ? null : drafts + submissions,
        failures: themeErrors === null || pollErrors === null ? null : themeErrors + pollErrors
      };
    } finally {
      clearTimeout(timeout);
    }
  }
  return Object.freeze({load});
})();
