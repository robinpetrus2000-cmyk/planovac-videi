// Plánovač videí: serverová část. Supabase → Edge Functions → nová funkce s názvem "planovac".
// Ověřování JWT u funkce VYPNI (Verify JWT = off), přihlášení si kontroluje sama.
//
// Tajné klíče (Edge Functions → Secrets), každá síť je nepovinná:
//   META_APP_ID, META_APP_SECRET, META_CONFIG_ID · TIKTOK_CLIENT_KEY, TIKTOK_CLIENT_SECRET · GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET
import { createClient } from "npm:@supabase/supabase-js@2";

const env = (k: string) => Deno.env.get(k) ?? "";
const APP_URL = env("APP_URL") || "https://robinpetrus2000-cmyk.github.io/planovac-videi/";
const IG = "https://graph.facebook.com/v27.0";
const TT = "https://open.tiktokapis.com/v2";
const SERVIS = env("SUPABASE_SERVICE_ROLE_KEY") || JSON.parse(env("SUPABASE_SECRET_KEYS") || "{}").default || "";
const db = createClient(env("SUPABASE_URL"), SERVIS, { auth: { persistSession: false } });

const KLICE: Record<string, string[]> = {
  instagram: ["META_APP_ID", "META_APP_SECRET", "META_CONFIG_ID"],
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
  if (sit === "instagram") return "https://www.facebook.com/dialog/oauth?" + q({ client_id: id, config_id: env("META_CONFIG_ID"), prompt: "login" });
  if (sit === "tiktok") return "https://www.tiktok.com/v2/auth/authorize/?" + q({ client_key: id, scope: "user.info.basic,video.upload,video.list" });
  return "https://accounts.google.com/o/oauth2/v2/auth?" + q({
    client_id: id, access_type: "offline", prompt: "consent",
    scope: "https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly https://www.googleapis.com/auth/yt-analytics.readonly",
  });
}

async function vymenKod(sit: string, code: string) {
  const id = env(KLICE[sit][0]), secret = env(KLICE[sit][1]);
  if (sit === "instagram") {
    const vymen = (navic: Record<string, string>) => api("Instagram", `${IG}/oauth/access_token?` + new URLSearchParams({ client_id: id, client_secret: secret, code, ...navic }));
    // Běžné přihlášení přes přesměrování chce i adresu, dokumentace Unified Login ji neuvádí. Zkusí se obojí.
    const { d } = await vymen({ redirect_uri: APP_URL }).catch((e) => { if (e instanceof Chyba) return vymen({}); throw e; });
    const { d: u } = await api("Instagram", `${IG}/me/assigned_instagram_accounts?fields=id,username`, { headers: { Authorization: `Bearer ${d.access_token}` } });
    if (!u.data?.length) throw new Chyba("Instagram: při přihlášení nebyl vybraný žádný účet. Zkus to znovu a účet zaškrtni.");
    if (u.data.length > 1) throw new Chyba("Instagram: vyber při přihlášení jen jeden účet.");
    return { externi_id: String(u.data[0].id), jmeno: u.data[0].username, pristup: d.access_token, obnova: null, plati_do: d.expires_in ? zaSekund(d.expires_in) : null };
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

/** Platný token. TikTok a YouTube se obnovují těsně před použitím, Instagram platí podle nastavení u Mety. */
async function token(user_id: string, sit: string) {
  const t: any = await ok(db.from("pl_tokeny").select("*").eq("user_id", user_id).eq("sit", sit).maybeSingle());
  if (!t) throw new Chyba("Účet není připojený.");
  if (!t.plati_do || new Date(t.plati_do).getTime() > Date.now() + 5 * 60_000) return t;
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

/** Reel, nebo (u cíle ig_story) stejné video do Stories. Samolepku s odkazem na Reel Instagram přes API nedovolí. */
async function instagram(cil: any, post: any, video: any) {
  const story = cil.sit === "ig_story";
  if (story && video.delka && (video.delka < 3 || video.delka > 60)) throw new Chyba("Instagram: do Stories jde jen video od 3 do 60 sekund.");
  const t = await token(cil.user_id, "instagram");
  const hlav = { Authorization: `Bearer ${t.pristup}`, "Content-Type": "application/json" };
  if (cil.stav === "bezi") {
    const s: any = await ok(db.storage.from("pl-videa").createSignedUrl(video.cesta, 6 * 3600));
    const { d } = await api("Instagram", `${IG}/${t.externi_id}/media`, {
      method: "POST", headers: hlav,
      body: JSON.stringify(story ? { media_type: "STORIES", video_url: s.signedUrl } : { media_type: "REELS", video_url: s.signedUrl, caption: post.popisek, share_to_feed: true }),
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

const PUBLIKUJ: Record<string, (c: any, p: any, v: any) => Promise<unknown>> = { instagram, ig_story: instagram, tiktok, youtube };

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
  // Token s omezenou platností: upozornit dřív, než vyprší.
  const konci: any[] = (await ok(db.from("pl_tokeny").select("*").eq("sit", "instagram").lt("plati_do", zaSekund(20 * 86400)))) as any[] ?? [];
  for (const t of konci) {
    await ok(db.from("pl_kanaly").update({ chyba: `Přihlášení vyprší ${new Date(t.plati_do).toLocaleDateString("cs-CZ")}. Klepni na Připojit znovu.` }).eq("user_id", t.user_id).eq("sit", "instagram"));
  }
  return cile.length;
}

// ---------- statistiky ----------
const cislo = (x: unknown) => (x == null || x === "" || isNaN(Number(x)) ? null : Number(x));
const KOLIK = 20;

async function statInstagram(t: any) {
  const h = { headers: { Authorization: `Bearer ${t.pristup}` } };
  const [{ d: u }, { d: m }] = await Promise.all([
    api("Instagram", `${IG}/${t.externi_id}?fields=followers_count`, h),
    api("Instagram", `${IG}/${t.externi_id}/media?fields=id,caption,media_type,media_product_type,timestamp,permalink,thumbnail_url,media_url,like_count,comments_count&limit=${KOLIK}`, h),
  ]);
  let chybi = false;
  const videa = await Promise.all((m.data ?? []).map(async (x: any) => {
    const reel = x.media_product_type === "REELS", i: Record<string, number> = {};
    const nacti = async (metriky: string) => {
      const { d } = await api("Instagram", `${IG}/${x.id}/insights?metric=${metriky}`, h);
      for (const r of d.data ?? []) i[r.name] = r.values?.[0]?.value ?? r.total_value?.value;
    };
    // Když jedna metrika u videa není, Instagram odmítne všechny. Proto základ a zbytek zvlášť.
    try { await nacti("views,reach,saved,shares"); } catch { chybi = true; }
    if (reel && !chybi) await Promise.all(["ig_reels_avg_watch_time", "reels_skip_rate"].map((k) => nacti(k).catch(() => {})));
    const ms = cislo(i.ig_reels_avg_watch_time);
    return {
      id: x.id, druh: reel ? "Reel" : "Příspěvek", nazev: x.caption ?? "", kdy: x.timestamp, url: x.permalink,
      nahled: x.thumbnail_url ?? (x.media_type === "VIDEO" ? null : x.media_url ?? null),
      zhlednuti: cislo(i.views), dosah: cislo(i.reach), lajky: cislo(x.like_count), komentare: cislo(x.comments_count), sdileni: cislo(i.shares), ulozeni: cislo(i.saved),
      sekundy: ms == null ? null : ms / 1000, dokoukano: null, preskoceno: cislo(i.reels_skip_rate),
    };
  }));
  return { sledujici: cislo(u.followers_count), videa, chybi: chybi ? "Zhlédnutí Instagram nepustil. V nastavení Mety přidej oprávnění instagram_manage_insights a připoj účet znovu." : null };
}

async function statTiktok(t: any) {
  const { d } = await api("TikTok", `${TT}/video/list/?fields=id,title,video_description,create_time,share_url,cover_image_url,duration,view_count,like_count,comment_count,share_count`, {
    method: "POST", headers: { Authorization: `Bearer ${t.pristup}`, "Content-Type": "application/json" }, body: JSON.stringify({ max_count: KOLIK }),
  });
  return { sledujici: null, chybi: null, videa: (d.data?.videos ?? []).map((x: any) => ({
    id: x.id, druh: "Video", nazev: x.video_description || x.title || "", kdy: new Date(x.create_time * 1000).toISOString(), url: x.share_url, nahled: x.cover_image_url ?? null,
    zhlednuti: cislo(x.view_count), dosah: null, lajky: cislo(x.like_count), komentare: cislo(x.comment_count), sdileni: cislo(x.share_count), ulozeni: null, sekundy: null, dokoukano: null, preskoceno: null,
  })) };
}

async function statYoutube(t: any) {
  const h = { headers: { Authorization: `Bearer ${t.pristup}` } }, Y = "https://www.googleapis.com/youtube/v3";
  const { d: k } = await api("YouTube", `${Y}/channels?part=statistics,contentDetails&mine=true`, h);
  const kanal = k.items?.[0], seznam = kanal?.contentDetails?.relatedPlaylists?.uploads;
  const sledujici = kanal?.statistics?.hiddenSubscriberCount ? null : cislo(kanal?.statistics?.subscriberCount);
  // Prázdný kanál nemusí mít seznam nahraných videí ještě založený.
  const ids: string[] = !seznam || kanal.statistics?.videoCount === "0" ? [] :
    ((await api("YouTube", `${Y}/playlistItems?part=contentDetails&maxResults=${KOLIK}&playlistId=${seznam}`, h)).d.items ?? []).map((x: any) => x.contentDetails.videoId);
  if (!ids.length) return { sledujici, videa: [], chybi: null };
  const { d: v } = await api("YouTube", `${Y}/videos?part=snippet,statistics&id=${ids.join(",")}`, h);
  // Doba sledování je v jiném API a má pár dní zpoždění. Bez ní se ukáže aspoň zbytek.
  const doba: Record<string, any[]> = {}; let chybi: string | null = null;
  try {
    const { d: a } = await api("YouTube", "https://youtubeanalytics.googleapis.com/v2/reports?" + new URLSearchParams({
      ids: "channel==MINE", startDate: "2020-01-01", endDate: new Date().toISOString().slice(0, 10), metrics: "views,averageViewDuration,averageViewPercentage",
      dimensions: "video", filters: "video==" + ids.join(","), sort: "-views", maxResults: String(KOLIK) }), h);
    for (const r of a.rows ?? []) doba[r[0]] = r;
  } catch { chybi = "Dobu sledování YouTube nepustil. Zapni v Google Cloudu YouTube Analytics API a připoj účet znovu."; }
  return { sledujici, chybi, videa: (v.items ?? []).map((x: any) => ({
    id: x.id, druh: "Video", nazev: x.snippet.title, kdy: x.snippet.publishedAt, url: `https://www.youtube.com/shorts/${x.id}`, nahled: x.snippet.thumbnails?.medium?.url ?? null,
    zhlednuti: cislo(x.statistics?.viewCount), dosah: null, lajky: cislo(x.statistics?.likeCount), komentare: cislo(x.statistics?.commentCount), sdileni: null, ulozeni: null,
    sekundy: cislo(doba[x.id]?.[2]), dokoukano: cislo(doba[x.id]?.[3]), preskoceno: null,
  })) };
}
const STATISTIKY: Record<string, (t: any) => Promise<any>> = { instagram: statInstagram, tiktok: statTiktok, youtube: statYoutube };

/** Čísla čte vždy živě ze sítí. Když jedna selže, ostatní se ukážou. */
async function statistiky(user_id: string) {
  const kanaly: any[] = (await ok(db.from("pl_kanaly").select("*").eq("user_id", user_id))) as any[] ?? [];
  return await Promise.all(kanaly.map(async ({ sit }) => {
    try { return { sit, ...(await STATISTIKY[sit](await token(user_id, sit))) }; }
    catch (e) {
      console.error("statistiky", sit, (e as Error).message);
      return { sit, sledujici: null, videa: [], chybi: null, chyba: (e instanceof Chyba ? e.message : "Síť teď neodpovídá.") + (sit === "tiktok" && /scope/i.test((e as Error).message) ? " Připoj TikTok znovu a povol čtení videí." : "") };
    }
  }));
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
    if (telo.akce === "statistiky") return json({ site: await statistiky(user.id), nacteno: new Date().toISOString() });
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
