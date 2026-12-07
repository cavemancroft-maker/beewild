// Bee Wild sign-ups -> Cloudflare Workers KV (binding: SIGNUPS, namespace beewild-signups)
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "Content-Type": "application/json" } });
export async function onRequestPost({ request, env }) {
  let b;
  try { b = await request.json(); } catch { return json({ ok: false, error: "bad request" }, 400); }
  // Honeypot: never drop a sign-up because of it (browser autofill can fill hidden fields). Save it with a flag instead.
  const hp = !!(b.hp && String(b.hp).trim());
  const fn = String(b.first_name || "").trim().slice(0, 60);
  const ln = String(b.last_name || "").trim().slice(0, 60);
  const em = String(b.email || "").trim().toLowerCase().slice(0, 200);
  const mode = b.mode === "founder" ? "founder" : "updates";
  const m2 = mode === "founder" ? Math.max(1, Math.min(100, parseInt(b.m2, 10) || 1)) : 0;
  if (!fn || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em) || b.consent !== true) return json({ ok: false, error: "invalid" }, 400);
  if (!env.SIGNUPS) return json({ ok: false, error: "storage not ready" }, 503);
  const key = "signup:" + em;
  const prev = await env.SIGNUPS.get(key, "json");
  const now = new Date().toISOString();
  const rec = { created: (prev && prev.created) || now, updated: now, first_name: fn, last_name: ln, email: em, mode, founder_m2: m2 || (prev && prev.founder_m2) || 0, consent: true, hp_filled: hp, country: (request.cf && request.cf.country) || "" };
  await env.SIGNUPS.put(key, JSON.stringify(rec));
  return json({ ok: true });
}
export const onRequest = () => json({ ok: false, error: "method not allowed" }, 405);
