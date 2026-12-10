// Bee Wild sign-ups -> Cloudflare Workers KV (binding: SIGNUPS, namespace beewild-signups)
// If GHL_TOKEN and GHL_LOCATION_ID are set (Be Wild Project sub-account only), the person is also created or
// updated in Go High Level with tags, and a Founder reservation adds a note with the square metres reserved.
// GHL problems never block a sign-up: KV is always the record.
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "Content-Type": "application/json" } });

async function toGHL(env, rec) {
  if (!(env.GHL_TOKEN && env.GHL_LOCATION_ID)) return;
  const h = { Authorization: `Bearer ${env.GHL_TOKEN}`, Version: "2021-07-28", "Content-Type": "application/json", Accept: "application/json" };
  const tags = ["bw-" + rec.mode, "marketing-consent", "source-website"];
  const body = { locationId: env.GHL_LOCATION_ID, email: rec.email, firstName: rec.first_name, tags, source: "beewildproject.co.uk" };
  if (rec.last_name) body.lastName = rec.last_name;
  try {
    const r = await fetch("https://services.leadconnectorhq.com/contacts/upsert", { method: "POST", headers: h, body: JSON.stringify(body) });
    if (!r.ok) return;
    const d = await r.json().catch(() => ({}));
    const id = d && d.contact && d.contact.id;
    if (id && rec.mode === "founder" && rec.founder_m2) {
      const note = `Bee Wild Founder reservation: ${rec.founder_m2} square metre${rec.founder_m2 === 1 ? "" : "s"} (website, ${rec.updated.slice(0, 10)}).`;
      await fetch(`https://services.leadconnectorhq.com/contacts/${id}/notes`, { method: "POST", headers: h, body: JSON.stringify({ body: note }) });
    }
  } catch (e) { /* never block the sign-up */ }
}

export async function onRequestPost({ request, env, waitUntil }) {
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
  // Honeypot-flagged sign-ups stay in KV for review but are not sent to GHL.
  if (!hp) {
    const p = toGHL(env, rec);
    if (typeof waitUntil === "function") waitUntil(p); else await p;
  }
  return json({ ok: true });
}
export const onRequest = () => json({ ok: false, error: "method not allowed" }, 405);
