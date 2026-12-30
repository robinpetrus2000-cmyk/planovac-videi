# Plánovač videí

Vlastní nástroj na nahrávání a plánování krátkých videí na Instagram, TikTok a YouTube Shorts.

- **Appka:** https://robinpetrus2000-cmyk.github.io/planovac-videi/
- **Ukázka bez přihlášení:** https://robinpetrus2000-cmyk.github.io/planovac-videi/?ukazka

## Co která síť dovolí

| Síť | Hned | Po schválení |
|---|---|---|
| Instagram | Reel vyjde sám v naplánovaný čas | není potřeba, u vlastního účtu stačí základní přístup |
| TikTok | video přijde jako koncept do aplikace, dokončíš ho tam | tahle verze posílá vždy jen koncept |
| YouTube | ručně: appka připraví video, název a popisek | vychází samo po auditu projektu |

Dokud síť nepřipojíš, funguje ručně: v daný čas se post objeví v části **Čeká na tebe**.

## Zprovoznění

### 1. Databáze (stačí na ruční režim)
Supabase → projekt Řídicího panelu → **SQL Editor** → vlož celý soubor [`supabase/nastaveni.sql`](supabase/nastaveni.sql) → **Run**.
Vše má předponu `pl_`, data panelu se nemění. Pak se v appce přihlas stejně jako do panelu.

### 2. Serverová funkce
Supabase → **Edge Functions** → nová funkce přes editor → název přesně `planovac` → vlož [`supabase/planovac.ts`](supabase/planovac.ts) → Deploy.
V nastavení funkce vypni **Verify JWT** (přihlášení si funkce kontroluje sama).

Klíče z dalších kroků patří do **Edge Functions → Secrets**. Nikdy je nedávej do tohohle repozitáře, je veřejný.

Ve všech třech sítích zadej jako adresu pro návrat (redirect URI) přesně tohle, i s lomítkem na konci:

```
https://robinpetrus2000-cmyk.github.io/planovac-videi/
```

### 3. Instagram
Účet musí být profesionální (firemní nebo tvůrce). Od podzimu 2026 jde u nových aplikací použít jen **Unified Login**.
1. Na [developers.facebook.com/apps](https://developers.facebook.com/apps/) založ aplikaci s použitím **Manage messaging & content on Instagram** a připoj ji k firemnímu portfoliu. Bez portfolia se další krok neukáže.
2. Use cases → Customize → **API setup with Unified login** → **Create new configuration**. Nech `instagram_basic`, `instagram_content_publish`, `instagram_manage_insights` (statistiky) a povinné `instagram_manage_messages`, ostatní odeber. Platnost tokenu dej co nejdelší, ideálně bez vypršení.
3. **Use this configuration** a jako Redirect URL ulož adresu pro návrat.
4. **Add account** → pozvi svůj Instagram jako Instagram Tester a pozvánku přijmi na webu Instagramu: Settings → Website permissions → Apps and websites → Tester Invites.
5. Do Secrets ulož `META_APP_ID` a `META_APP_SECRET` (App settings → Basic) a `META_CONFIG_ID` (číslo za `config_id=` v Login URL).
6. V plánovači: Účty → Instagram → Připojit.

### 4. TikTok
1. Na [developers.tiktok.com](https://developers.tiktok.com/apps/) založ aplikaci, přepni ji na **Sandbox** a přidej **Login Kit** a **Content Posting API**. V Sandbox settings přidej svůj účet do **Target users**.
2. Oprávnění: `user.info.basic`, `video.upload` a `video.list` (statistiky). Bez všech tří přihlášení skončí chybou. Nastav adresu pro návrat.
3. Podmínky: `…/planovac-videi/informace.html#podminky`, soukromí: `…/planovac-videi/informace.html#soukromi`.
4. Do Secrets ulož `TIKTOK_CLIENT_KEY` a `TIKTOK_CLIENT_SECRET`, pak Účty → TikTok → Připojit.

### 5. YouTube (až budeš chtít automatiku)
1. Na console.cloud.google.com založ projekt, zapni **YouTube Data API v3** a **YouTube Analytics API** (doba sledování) a vytvoř OAuth klienta typu Web application s adresou pro návrat.
2. Stav aplikace přepni z Testing na **In production**, jinak přihlášení každých 7 dní vyprší.
3. Do Secrets ulož `GOOGLE_CLIENT_ID` a `GOOGLE_CLIENT_SECRET`, pak Účty → YouTube → Připojit.
4. Požádej o [audit](https://developers.google.com/youtube/v3/guides/quota_and_compliance_audits). Do schválení YouTube zamyká videa nahraná přes API jako soukromá, proto nech režim **Zveřejním ručně**.

## Statistiky
Záložka **Statistiky** čte čísla živě ze sítí, nikam se neukládají. Tlačítko **Kopírovat pro Claude** je připraví jako text do chatu.

## Instagram Stories
U Reelu jde zapnout **Hodinu po Reelu i do Stories**. Hodina se počítá od skutečného zveřejnění Reelu. Instagram přes API nedovolí samolepky ani proklik na Reel, do Stories proto jde samotné video (3 až 60 sekund). Když je Instagram v ručním režimu, appka místo toho připomene ruční přesdílení. TikTok ani YouTube Stories přes API nemají.

## Aktualizace ze starší verze
Pořadí: 1. znovu spustit `supabase/nastaveni.sql`, 2. nasadit nový `supabase/planovac.ts`, 3. přidat oprávnění u sítí, 4. nahrát soubory appky, 5. účty znovu připojit.

## Limity
- Jedno video nejvýš 50 MB, dohromady 1 GB (Supabase zdarma, místo sdílí s Řídicím panelem). Zveřejněná videa můžeš z knihovny smazat.
- Posty vychází do pár minut po naplánovaném čase, ne na vteřinu.
- Když je server mimo a termín propadne o víc než 6 hodin, video se neodešle a čeká na tvoje rozhodnutí.

## Úpravy kódu
Bez sestavování: `index.html`, `app.css`, `app.js` (obrazovky), `data.js` (Supabase a ukázka), `config.js` (adresa a veřejný klíč). Místně spustíš přes `python3 -m http.server`.
Knihovna supabase-js 2.121.0 je ve `vendor/`, písmo Schibsted Grotesk (licence OFL) ve `fonts/`.
