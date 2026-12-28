// Plánovač videí: serverová část. Supabase → Edge Functions → nová funkce s názvem "planovac".
// Ověřování JWT u funkce VYPNI (Verify JWT = off), přihlášení si kontroluje sama.
//
// Tajné klíče (Edge Functions → Secrets), každá síť je nepovinná:
//   IG_APP_ID, IG_APP_SECRET · TIKTOK_CLIENT_KEY, TIKTOK_CLIENT_SECRET · GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET
import { createClient } from "npm:@supabase/supabase-js@2";

const env = (k: string) => Deno.env.get(k) ?? "";
const APP_URL = env("APP_URL") || "https://robinpetrus2000-cmyk.github.io/planovac-videi/";
const IG = "https://graph.instagram.com/v25.0";
const TT = "https://open.tiktokapis.com/v2";
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });

const KLICE: Record<string, [string, string]> = {
  instagram: ["IG_APP_ID", "IG_APP_SECRET"],
  tiktok: ["TIKTOK_CLIENT_KEY", "TIKTOK_CLIENT_SECRET"],
  youtube: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
};
const cors = {
  "Access-Control-Allow-Origin": new URL(APP_URL).origin,
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...cors, "Content-Type": "application/json" } });

class Chyba extends Error {}

/** Zavolá API sítě. Chybu vrátí česky a bez tokenů (adresa požadavku se do ní nedává). */
async function api(kdo: string, url: string, init: RequestInit = {}) {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(110_000) });
  const text = await res.text();
  let d: any = {};
  try { d = text ? JSON.parse(text) : {}; } catch { /* odpověď není JSON */ }
  const e = d.error;
  const ttOk = e && typeof e === "object" && e.code === "ok";
  if (!res.ok || (e && !ttOk)) {
    const msg = (typeof e === "object" ? e?.error_user_msg || e?.message || e?.code : d.error_description || e) || d.error_message || `HTTP ${res.status}`;
    throw new Chyba(`${kdo}: ${String(msg).slice(0, 300)}`);
  }
  return { d, res };
}
const form = (o: Record<string, string>) => ({
  method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(o),
});
const zaSekund = (s: number) => new Date(Date.now() + s * 1000).toISOString();
async function ok<T>(p: PromiseLike<{ data: T; error: any }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(error.message);
  return data;
}

// ---------- připojení účtu ----------
function adresaPrihlaseni(sit: string, stav: string) {
  const id = env(KLICE[sit][0]);
  const q = (o: Record<string, string>) => new URLSearchParams({ ...o, redirect_uri: APP_URL, response_type: "code", state: stav });
  if (sit === "instagram") return "https://www.instagram.com/oauth/authorize?" + q({ client_id: id, scope: "instagram_business_basic,instagram_business_content_publish" });
  if (sit === "tiktok") return "https://www.tiktok.com/v2/auth/authorize/?" + q({ client_key: id, scope: "user.info.basic,video.upload" });
  return "https://accounts.google.com/o/oauth2/v2/auth?" + q({
    client_id: id, access_type: "offline", prompt: "consent",
    scope: "https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly",
  });
}

async function vymenKod(sit: string, code: string) {
  const id = env(KLICE[sit][0]), secret = env(KLICE[sit][1]);
  if (sit === "instagram") {
    const { d } = await api("Instagram", "https://api.instagram.com/oauth/access_token",
      form({ client_id: id, client_secret: secret, grant_type: "authorization_code", redirect_uri: APP_URL, code: code.replace(/#_$/, "") }));
    const kratky = (d.data?.[0] ?? d).access_token;
    const { d: dl } = await api("Instagram", "https://graph.instagram.com/access_token?" +
      new URLSearchParams({ grant_type: "ig_exchange_token", client_secret: secret, access_token: kratky }));
    const { d: me } = await api("Instagram", `${IG}/me?fields=user_id,username`, { headers: { Authorization: `Bearer ${dl.access_token}` } });
    return { externi_id: String(me.user_id), jmeno: me.username, pristup: dl.access_token, obnova: null, plati_do: zaSekund(dl.expires_in) };
  }
  if (sit === "tiktok") {
    const { d } = await api("TikTok", `${TT}/oauth/token/`,
      form({ client_key: id, client_secret: secret, grant_type: "authorization_code", redirect_uri: APP_URL, code }));
    if (!String(d.scope).includes("video.upload")) throw new Chyba("TikTok: chybí povolení nahrávat videa. Připoj účet znovu a povol ho.");
    const { d: u } = await api("TikTok", `${TT}/user/info/?fields=open_id,display_name`, { headers: { Authorization: `Bearer ${d.access_token}` } });
    return { externi_id: d.open_id, jmeno: u.data.user.display_name, pristup: d.access_token, obnova: d.refresh_token, plati_do: zaSekund(d.expires_in) };
  }
  const { d } = await api("YouTube", "https://oauth2.googleapis.com/token",
    form({ client_id: id, client_secret: secret, grant_type: "authorization_code", redirect_uri: APP_URL, code }));
  if (!String(d.scope).includes("youtube.upload")) throw new Chyba("YouTube: chybí povolení nahrávat videa. Připoj účet znovu a zaškrtni ho.");
  const { d: k } = await api("YouTube", "https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true", { headers: { Authorization: `Bearer ${d.access_token}` } });
  const kanal = k.items?.[0];
  if (!kanal) throw new Chyba("YouTube: na tomhle Google účtu není žádný kanál.");
  return { externi_id: kanal.id, jmeno: kanal.snippet.title, pristup: d.access_token, obnova: d.refresh_token, plati_do: zaSekund(d.expires_in) };
}

/** Platný token. TikTok a YouTube se obnovují těsně před použitím, Instagram v předstihu (tick). */
async function token(user_id: string, sit: string) {
  const t: any = await ok(db.from("pl_tokeny").select("*").eq("user_id", user_id).eq("sit", sit).maybeSingle());
  if (!t) throw new Chyba("Účet není připojený.");
  if (new Date(t.plati_do).getTime() > Date.now() + 5 * 60_000) return t;
  if (sit === "instagram" || !t.obnova) throw new Chyba("Přihlášení k síti vypršelo. Připoj účet znovu.");
  const id = env(KLICE[sit][0]), secret = env(KLICE[sit][1]);
  const { d } = sit === "tiktok"
    ? await api("TikTok", `${TT}/oauth/token/`, form({ client_key: id, client_secret: secret, grant_type: "refresh_token", refresh_token: t.obnova }))
    : await api("YouTube", "https://oauth2.googleapis.com/token", form({ client_id: id, client_secret: secret, grant_type: "refresh_token", refresh_token: t.obnova }));
  const zmena = { pristup: d.access_token, obnova: d.refresh_token ?? t.obnova, plati_do: zaSekund(d.expires_in) };
  await ok(db.from("pl_tokeny").update(zmena).eq("user_id", user_id).eq("sit", sit));
  return { ...t, ...zmena };
}

// ---------- publikování ----------
const uloz = (id: string, zmena: Record<string, unknown>) =>
  ok(db.from("pl_cile").update({ ...zmena, upraveno: new Date().toISOString() }).eq("id", id));

async function soubor(video: any): Promise<Blob> {
  return await ok(db.storage.from("pl-videa").download(video.cesta)) as Blob;
}
const typ = (v: any) => (/\.mov$/i.test(v.cesta) ? "video/quicktime" : "video/mp4");

async function instagram(cil: any, post: any, video: any) {
  const t = await token(cil.user_id, "instagram");
  const hlav = { Authorization: `Bearer ${t.pristup}`, "Content-Type": "application/json" };
  if (cil.stav === "bezi") {
    const s: any = await ok(db.storage.from("pl-videa").createSignedUrl(video.cesta, 6 * 3600));
    const { d } = await api("Instagram", `${IG}/${t.externi_id}/media`, {
      method: "POST", headers: hlav,
      body: JSON.stringify({ media_type: "REELS", video_url: s.signedUrl, caption: post.popisek, share_to_feed: true }),
    });
    return uloz(cil.id, { stav: "zpracovava", externi: d.id });
  }
  const { d } = await api("Instagram", `${IG}/${cil.externi}?fields=status_code,status`, { headers: hlav });
  if (d.status_code === "PUBLISHED") return uloz(cil.id, { stav: "hotovo", chyba: null });
  if (d.status_code === "ERROR" || d.status_code === "EXPIRED") throw new Chyba(`Instagram video nepřijal: ${d.status ?? d.status_code}`);
  if (d.status_code !== "FINISHED") {
    if (Date.now() - new Date(cil.zacatek).getTime() > 60 * 60_000) throw new Chyba("Instagram video zpracovává déle než hodinu. Zkus to znovu.");
    return;
  }
  const { d: m } = await api("Instagram", `${IG}/${t.externi_id}/media_publish`, { method: "POST", headers: hlav, body: JSON.stringify({ creation_id: cil.externi }) });
  await uloz(cil.id, { stav: "hotovo", externi: m.id, chyba: null });
  // Odkaz je jen navíc: když se nenačte, post je stejně venku.
  try {
    const { d: o } = await api("Instagram", `${IG}/${m.id}?fields=permalink`, { headers: hlav });
    await uloz(cil.id, { url: o.permalink });
  } catch { /* bez odkazu */ }
}

/** TikTok: video přistane jako koncept v aplikaci, dokončí se tam. Veřejné přímé posty TikTok dovolí až po auditu. */
async function tiktok(cil: any, _post: any, video: any) {
  const t = await token(cil.user_id, "tiktok");
  const data = await soubor(video);
  const { d } = await api("TikTok", `${TT}/post/publish/inbox/video/init/`, {
    method: "POST", headers: { Authorization: `Bearer ${t.pristup}`, "Content-Type": "application/json; charset=UTF-8" },
    body: JSON.stringify({ source_info: { source: "FILE_UPLOAD", video_size: data.size, chunk_size: data.size, total_chunk_count: 1 } }),
  });
  await api("TikTok", d.data.upload_url, {
    method: "PUT", headers: { "Content-Type": typ(video), "Content-Range": `bytes 0-${data.size - 1}/${data.size}` }, body: data,
  });
  await uloz(cil.id, { stav: "dokonci", externi: d.data.publish_id, chyba: null });
}

async function youtube(cil: any, post: any, video: any) {
  const t = await token(cil.user_id, "youtube");
  const data = await soubor(video);
  const { res } = await api("YouTube", "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status", {
    method: "POST",
    headers: { Authorization: `Bearer ${t.pristup}`, "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Type": typ(video), "X-Upload-Content-Length": String(data.size) },
    body: JSON.stringify({
      snippet: { title: post.titulek, description: post.popisek, categoryId: "22" },
      status: { privacyStatus: "public", selfDeclaredMadeForKids: false },
    }),
  });
  const kam = res.headers.get("location");
  if (!kam) throw new Chyba("YouTube nevrátil adresu pro nahrání.");
  const { d } = await api("YouTube", kam, { method: "PUT", headers: { "Content-Type": typ(video) }, body: data });
  const verejne = d.status?.privacyStatus === "public";
  await uloz(cil.id, {
    stav: "hotovo", externi: d.id, url: `https://www.youtube.com/shorts/${d.id}`,
    chyba: verejne ? null : "YouTube video uzamkl jako soukromé, protože projekt ještě neprošel auditem.",
  });
}

const PUBLIKUJ: Record<string, (c: any, p: any, v: any) => Promise<unknown>> = { instagram, tiktok, youtube };

export async function tick() {
  const cile: any[] = (await ok(db.rpc("pl_prevezmi", { p_limit: 3 }))) as any[] ?? [];
  await Promise.all(cile.map(async (cil) => {
    try {
      const post: any = await ok(db.from("pl_posty").select("*").eq("id", cil.post_id).eq("user_id", cil.user_id).single());
      const video: any = await ok(db.from("pl_videa").select("*").eq("id", post.video_id).eq("user_id", cil.user_id).single());
      await PUBLIKUJ[cil.sit](cil, post, video);
    } catch (e) {
      // Výpadek při čekání na zpracování Instagramu není konec, za minutu se zeptá znovu.
      if (cil.stav === "zpracovava" && !(e instanceof Chyba)) return;
      console.error(cil.sit, (e as Error).message);
      await uloz(cil.id, { stav: "chyba", zamek: null, chyba: e instanceof Chyba ? e.message : "Spojení se sítí selhalo. Než dáš zkusit znovu, podívej se, jestli tam video už není." });
    }
  }));
  // Instagram token platí 60 dní a prodlužuje se, dokud ještě platí.
  const konci: any[] = (await ok(db.from("pl_tokeny").select("*").eq("sit", "instagram").lt("plati_do", zaSekund(20 * 86400)))) as any[] ?? [];
  for (const t of konci) {
    try {
      const { d } = await api("Instagram", "https://graph.instagram.com/refresh_access_token?" + new URLSearchParams({ grant_type: "ig_refresh_token", access_token: t.pristup }));
      await ok(db.from("pl_tokeny").update({ pristup: d.access_token, plati_do: zaSekund(d.expires_in) }).eq("user_id", t.user_id).eq("sit", "instagram"));
      await ok(db.from("pl_kanaly").update({ chyba: null }).eq("user_id", t.user_id).eq("sit", "instagram"));
    } catch (e) {
      await ok(db.from("pl_kanaly").update({ chyba: "Přihlášení se nepodařilo prodloužit. Připoj účet znovu." }).eq("user_id", t.user_id).eq("sit", "instagram"));
      console.error((e as Error).message);
    }
  }
  return cile.length;
}

// ---------- vstup ----------
export async function obsluha(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ chyba: "Jen POST." }, 405);
  try {
    const telo = await req.json().catch(() => ({}));
    if (telo.akce === "tick") {
      const n: any = await ok(db.from("pl_nastaveni").select("klic").single());
      if (req.headers.get("x-planovac-klic") !== n.klic) return json({ chyba: "Nepovoleno." }, 401);
      // Budík na odpověď nečeká, práce doběhne na pozadí.
      const prace = tick().catch((e) => console.error(e.message));
      const rt = (globalThis as any).EdgeRuntime;
      if (rt?.waitUntil) rt.waitUntil(prace); else await prace;
      return json({ ok: true });
    }

    const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data } = await db.auth.getUser(jwt);
    const user = data?.user;
    if (!user) return json({ chyba: "Přihlas se." }, 401);
    if (telo.akce === "stav") {
      return json({ pripraveno: Object.fromEntries(Object.entries(KLICE).map(([s, k]) => [s, k.every((x) => !!env(x))])) });
    }
    if (telo.akce === "pripojit") {
      if (!KLICE[telo.sit]?.every((x) => env(x))) throw new Chyba("Pro tuhle síť ještě nejsou v Supabase uložené klíče.");
      const stav = crypto.randomUUID() + crypto.randomUUID();
      await ok(db.from("pl_oauth").delete().lt("vytvoreno", zaSekund(-3600)));
      await ok(db.from("pl_oauth").insert({ stav, user_id: user.id, sit: telo.sit }));
      return json({ url: adresaPrihlaseni(telo.sit, stav) });
    }
    if (telo.akce === "dokoncit") {
      // Smazání se vrácením řádku = každý pokus o připojení jde použít jen jednou.
      const s: any = await ok(db.from("pl_oauth").delete().eq("stav", String(telo.stav)).eq("user_id", user.id).gt("vytvoreno", zaSekund(-900)).select().maybeSingle());
      if (!s) throw new Chyba("Připojení vypršelo. Zkus to znovu.");
      const { jmeno, ...t } = await vymenKod(s.sit, String(telo.code));
      // Instagram publikuje hned sám, TikTok pošle koncept. YouTube zůstává ruční, dokud projekt neprojde auditem.
      await ok(db.from("pl_kanaly").upsert({ user_id: user.id, sit: s.sit, jmeno, chyba: null, rezim: s.sit === "youtube" ? "rucne" : "auto", pripojeno: new Date().toISOString() }));
      await ok(db.from("pl_tokeny").upsert({ user_id: user.id, sit: s.sit, ...t }));
      return json({ sit: s.sit, jmeno });
    }
    if (telo.akce === "odpojit") {
      await ok(db.from("pl_kanaly").delete().eq("user_id", user.id).eq("sit", String(telo.sit)));
      return json({ ok: true });
    }
    return json({ chyba: "Neznámá akce." }, 400);
  } catch (e) {
    console.error((e as Error).message);
    return json({ chyba: e instanceof Chyba ? e.message : "Něco se pokazilo na serveru. Podrobnosti jsou v Supabase → Edge Functions → Logs." }, 400);
  }
}
Deno.serve(obsluha);
