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
Účet musí být profesionální (firemní nebo tvůrce).
1. Na developers.facebook.com založ aplikaci a přidej do ní Instagram, variantu **API setup with Instagram login**.
2. Přidej svůj instagramový účet do aplikace a povol `instagram_business_basic` a `instagram_business_content_publish`.
3. V Business login nastav adresu pro návrat.
4. Do Secrets ulož `IG_APP_ID` a `IG_APP_SECRET`. Ber **Instagram** app ID a secret, ne ty od celé Meta aplikace.
5. V plánovači: Účty → Instagram → Připojit.

### 4. TikTok
1. Na developers.tiktok.com založ aplikaci a přidej **Login Kit** a **Content Posting API**.
2. Oprávnění: `user.info.basic` a `video.upload`. Nastav adresu pro návrat.
3. Podmínky: `…/planovac-videi/informace.html#podminky`, soukromí: `…/planovac-videi/informace.html#soukromi`.
4. Do Secrets ulož `TIKTOK_CLIENT_KEY` a `TIKTOK_CLIENT_SECRET`, pak Účty → TikTok → Připojit.

### 5. YouTube (až budeš chtít automatiku)
1. Na console.cloud.google.com založ projekt, zapni **YouTube Data API v3** a vytvoř OAuth klienta typu Web application s adresou pro návrat.
2. Stav aplikace přepni z Testing na **In production**, jinak přihlášení každých 7 dní vyprší.
3. Do Secrets ulož `GOOGLE_CLIENT_ID` a `GOOGLE_CLIENT_SECRET`, pak Účty → YouTube → Připojit.
4. Požádej o [audit](https://developers.google.com/youtube/v3/guides/quota_and_compliance_audits). Do schválení YouTube zamyká videa nahraná přes API jako soukromá, proto nech režim **Zveřejním ručně**.

## Limity
- Jedno video nejvýš 50 MB, dohromady 1 GB (Supabase zdarma, místo sdílí s Řídicím panelem). Zveřejněná videa můžeš z knihovny smazat.
- Posty vychází do pár minut po naplánovaném čase, ne na vteřinu.
- Když je server mimo a termín propadne o víc než 6 hodin, video se neodešle a čeká na tvoje rozhodnutí.

## Úpravy kódu
Bez sestavování: `index.html`, `app.css`, `app.js` (obrazovky), `data.js` (Supabase a ukázka), `config.js` (adresa a veřejný klíč). Místně spustíš přes `python3 -m http.server`.
Knihovna supabase-js 2.121.0 je ve `vendor/`, písmo Schibsted Grotesk (licence OFL) ve `fonts/`.
