// Sends the "Rest is over" and "time to stop" alerts, also to a locked phone. It is told only where to send
// the alert, which of its timers it is, and in how many milliseconds. No workout details come here: the phone writes the alert's words itself.
import { DurableObject } from "cloudflare:workers";

const APP = "https://desaider6-web.github.io";
const HOSTS = [/^web\.push\.apple\.com$/, /^fcm\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/];
const MAX = 4 * 3600e3;
const KINDS = ["rest", "long", "test"]; // each phone has one timer of each kind
const cors = { "access-control-allow-origin": APP, "cache-control": "no-store" };
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const EC = { name: "ECDSA", namedCurve: "P-256" };

function pushUrl(s, env) {
  try {
    const u = new URL(s);
    if (env.TEST_HOST && u.host === env.TEST_HOST) return u.href;
    return u.protocol === "https:" && !u.port && s.length < 2000 && HOSTS.some(h => h.test(u.hostname)) ? u.href : null;
  } catch { return null }
}

export class Timer extends DurableObject {
  // One object holds the signing key, made on first use; every phone gets its own object for its timer
  async key() {
    return this.ctx.blockConcurrencyWhile(async () => {
      let k = await this.ctx.storage.get("key");
      if (!k) {
        const p = await crypto.subtle.generateKey(EC, true, ["sign", "verify"]);
        k = { pub: b64(await crypto.subtle.exportKey("raw", p.publicKey)), jwk: await crypto.subtle.exportKey("jwk", p.privateKey) };
        await this.ctx.storage.put("key", k);
      }
      return k;
    });
  }
  async set(url, ms, n) {
    if (n < ((await this.ctx.storage.get("n")) || 0)) return; // an older tap that arrived late
    await this.ctx.storage.put({ n, url });
    await this.ctx.storage.delete("last");
    if (ms > 0) await this.ctx.storage.setAlarm(Date.now() + ms);
    else await this.ctx.storage.deleteAlarm();
  }
  // What the phone maker's push service answered to the latest alert, so the app can show what went wrong
  async last() { return (await this.ctx.storage.get("last")) || null }
  async alarm() {
    const url = await this.ctx.storage.get("url");
    if (!url) return;
    const k = await this.env.TIMERS.get(this.env.TIMERS.idFromName("key")).key();
    const enc = o => b64(new TextEncoder().encode(JSON.stringify(o)));
    const head = enc({ typ: "JWT", alg: "ES256" }) + "." + enc({ aud: new URL(url).origin, exp: Math.floor(Date.now() / 1000) + 3600, sub: APP + "/lifting-log/" });
    const priv = await crypto.subtle.importKey("jwk", k.jwk, EC, false, ["sign"]);
    const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, priv, new TextEncoder().encode(head));
    const r = await fetch(url, { method: "POST", headers: { authorization: `vapid t=${head}.${b64(sig)}, k=${k.pub}`, ttl: "60", urgency: "high", "content-length": "0" } });
    const why = r.ok ? "" : (await r.text()).slice(0, 120);
    if (!r.ok) console.log("push refused", r.status, why);
    if (r.status === 404 || r.status === 410) await this.ctx.storage.delete("url"); // the phone turned alerts off
    await this.ctx.storage.put("last", { status: r.status, why });
  }
}

export default {
  async fetch(req, env) {
    const path = new URL(req.url).pathname;
    const timer = n => env.TIMERS.get(env.TIMERS.idFromName(n));
    if (req.method === "GET" && path === "/key") return new Response((await timer("key").key()).pub, { headers: cors });
    if (req.method === "POST" && (path === "/rest" || path === "/last")) {
      let b;
      try { const t = await req.text(); if (t.length > 4000) throw 0; b = JSON.parse(t) } catch { return new Response("bad request", { status: 400, headers: cors }) }
      const url = typeof b?.url === "string" && pushUrl(b.url, env);
      const k = b?.k ?? "rest";
      if (!url || !KINDS.includes(k)) return new Response("bad request", { status: 400, headers: cors });
      const t = timer((k === "rest" ? "phone:" : k + ":") + url);
      if (path === "/last") return Response.json(await t.last(), { headers: cors });
      if (!Number.isFinite(b.ms) || b.ms < 0 || b.ms > MAX || !Number.isFinite(b.n)) return new Response("bad request", { status: 400, headers: cors });
      await t.set(url, b.ms, b.n);
      return new Response("ok", { headers: cors });
    }
    if (path === "/") return new Response("Lifting Log rest alerts are running. Copy this page's address and send it to Claude.", { headers: cors });
    return new Response("not found", { status: 404, headers: cors });
  }
};
