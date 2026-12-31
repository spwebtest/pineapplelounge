// Read-only totals for the owner workspace. The existing admin sign-in supplies
// auth, api and key. No second sign-in, storage writes or elevated credentials.
window.PineAdminOverview = (() => {
  'use strict';
  const owner = 'b5646017-ed08-4ee0-8979-bf80fa0b070e';
  const unavailable = () => ({
    games: null, themes: null, approvals: null, failures: null, themeErrors: null, pollErrors: null, skippedThemes: null, automationWarnings: null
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

    // Both existing owner-only read endpoints contain delivery alerts. Reuse
    // the current session and count distinct warnings, without collecting
    // chat messages, votes, member names or private credentials.
    async function automationWarnings() {
      const sources = [
        {url: 'https://gbmsovbnvokdqxvihyek.supabase.co/rest/v1/rpc/pine_hub_v1', apikey: key},
        {url: 'https://iiykbpyfgqnzuhapvubp.supabase.co/functions/v1/pineapple-hub-clock-owner'}
      ];
      const results = await Promise.all(sources.map(async ({url, apikey}) => {
        try {
          const headers = {Authorization: 'Bearer ' + session.access_token, 'Content-Type': 'application/json'};
          if (apikey) headers.apikey = apikey;
          const r = await fetch(url, {method: 'POST', headers, body: JSON.stringify({action: 'read'}),
            cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', signal: controller.signal});
          if (!r.ok) return null;
          const data = await r.json();
          const alerts = data?.overview?.alerts;
          if (!Array.isArray(alerts)) return null;
          const valid = alerts.filter(a => a && typeof a.area === 'string' && typeof a.label === 'string' &&
            typeof a.reason === 'string' && Number.isSafeInteger(a.due) && a.due > 0);
          return {alerts: valid, complete: valid.length === alerts.length};
        } catch { return null; }
      }));
      if (results.every(r => r === null)) return null;
      const ids = new Set(results.flatMap(r => (r?.alerts || []).map(a => JSON.stringify([a.area, a.label, a.due]))));
      return {total: ids.size, partial: results.some(r => !r?.complete)};
    }

    try {
      const recent = {updated_at: 'gte.' + since};
      const [games, themes, drafts, submissions, themeErrors, pollErrors, skippedThemes, warnings] =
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
          count('daily_theme_post_history', {...recent, status: 'eq.cancelled'}),
          automationWarnings()
        ].map(promise => promise.catch(() => null)));
      if (auth !== session || auth?.user?.id !== owner) return unavailable();
      return {
        games, themes, themeErrors, pollErrors, skippedThemes, automationWarnings: warnings,
        approvals: drafts === null || submissions === null ? null : drafts + submissions,
        failures: themeErrors === null || pollErrors === null ? null : themeErrors + pollErrors
      };
    } finally {
      clearTimeout(timeout);
    }
  }
  return Object.freeze({load});
})();
