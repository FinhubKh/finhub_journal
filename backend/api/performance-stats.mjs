// The code lives in the Edge Functions' shared folder so the coach function (Deno) and the
// Node advisor use the same stats. Same pattern as src/lib/macro.js → _shared/markets.
export * from '../../supabase/functions/_shared/coach/stats.js';
