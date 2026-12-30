import { data, UKAZKA, MAX } from './data.js';

const SITE = {
  instagram: { jmeno: 'Instagram', zkr: 'IG', popisek: 2200, web: 'https://www.instagram.com/' },
  tiktok: { jmeno: 'TikTok', zkr: 'TikTok', popisek: 2200, web: 'https://www.tiktok.com/tiktokstudio/upload' },
  youtube: { jmeno: 'YouTube Shorts', zkr: 'Shorts', popisek: 5000, web: 'https://www.youtube.com/upload' },
  ig_story: { jmeno: 'Instagram Stories', zkr: 'Story', popisek: 2200, web: 'https://www.instagram.com/' }
};
// Stories nejsou samostatný účet, jedou s Instagramem.
const KLICE = ['instagram', 'tiktok', 'youtube'];
const HODINA = 36e5;
const S = { videa: [], posty: [], kanaly: [], pohled: 'kalendar', typ: 'tyden', den: pulnoc(new Date()), nahravani: [], pripraveno: null, stavFunkce: '', stat: null, statChyba: '', statNacita: false, statSit: 'vse', statRadit: 'kdy' };

// ---------- drobnosti ----------
function h(tag, a = {}, ...deti) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(a || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else if (k in e && typeof v !== 'string') e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...deti.flat(9).filter(x => x != null && x !== false));
  return e;
}
const CESTY = {
  kalendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4', knihovna: 'M4 4h7v16H4zM15 4h5v7h-5zM15 15h5v5h-5z', statistiky: 'M4 20h16M7 16v-5M12 16V5M17 16v-8', ucty: 'M9 7V3M15 7V3M6 7h12v4a6 6 0 0 1-12 0zM12 17v4',
  plus: 'M12 5v14M5 12h14', vlevo: 'M15 5l-7 7 7 7', vpravo: 'M9 5l7 7-7 7', nahrat: 'M12 16V4M7 9l5-5 5 5M4 16v4h16v-4', zavrit: 'M6 6l12 12M18 6L6 18', kos: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13'
};
function ikona(n) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'i'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', CESTY[n]); s.append(p); return s;
}
function hlaska(t) { const e = h('div', { class: 'hlaska' }, t); document.getElementById('hlasky').append(e); setTimeout(() => e.remove(), 6000); }
const chybaText = e => e?.message === 'Failed to fetch' ? 'Nejde se připojit. Zkontroluj internet.' : e?.message || 'Něco se nepovedlo.';
/** Spustí akci, zamkne tlačítko, chybu ukáže. */
const akce = fn => async ev => {
  const b = ev?.currentTarget; if (b?.disabled) return; if (b) b.disabled = true;
  try { await fn(ev); } catch (e) { console.error(e); hlaska(chybaText(e)); } finally { if (b) b.disabled = false; }
};
function pulnoc(d) { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
const plus = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const pondeli = d => plus(pulnoc(d), -((d.getDay() + 6) % 7));
const stejny = (a, b) => pulnoc(a).getTime() === pulnoc(b).getTime();
const fmt = (d, o) => new Intl.DateTimeFormat('cs-CZ', o).format(d);
const cas = d => fmt(new Date(d), { hour: 'numeric', minute: '2-digit' });
const dm = d => `${d.getDate()}.\u00a0${d.getMonth() + 1}.`;
const kdyText = k => { const d = new Date(k), dnes = new Date(); return (stejny(d, dnes) ? 'dnes' : stejny(d, plus(dnes, 1)) ? 'zítra' : fmt(d, { weekday: 'short' }) + ' ' + dm(d)) + ' v\u00a0' + cas(d); };
const velikost = b => b >= 1e9 ? (b / 1e9).toFixed(2).replace('.', ',') + ' GB' : (b ? Math.max(1, Math.round(b / 1048576)) : 0) + ' MB';
const sklon = (n, a, b, c) => n + '\u00a0' + (n === 1 ? a : n > 1 && n < 5 ? b : c);
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const video = id => S.videa.find(v => v.id === id);
const vypis = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' a\u00a0' + a.at(-1);
const obrazek = v => v?.nahled ? h('img', { src: v.nahled, alt: '', loading: 'lazy' }) : h('i');

const rezim = sit => S.kanaly.find(k => k.sit === (sit === 'ig_story' ? 'instagram' : sit))?.rezim || 'rucne';
/** Kdy má cíl jít ven. Stories hodinu po tom, co je Reel opravdu venku, do té doby termín nemají. */
function termin(p, c) {
  if (c.sit !== 'ig_story') return new Date(p.kdy);
  const reel = p.cile.find(x => x.sit === 'instagram');
  return reel?.stav === 'hotovo' ? new Date(new Date(reel.upraveno || p.kdy).getTime() + HODINA) : null;
}
/** Co se s cílem děje z pohledu člověka. */
function stavCile(p, c) {
  if (c.stav === 'hotovo') return 'hotovo';
  if (c.stav === 'chyba') return 'chyba';
  if (c.stav === 'dokonci') return 'tvoje';
  if (c.stav === 'bezi' || c.stav === 'zpracovava') return 'bezi';
  const t = p.stav === 'naplanovano' && rezim(c.sit) === 'rucne' ? termin(p, c) : null;
  if (t && t <= new Date()) return 'tvoje';
  return 'ceka';
}
const zamceny = p => p.cile.some(c => ['bezi', 'zpracovava', 'hotovo', 'dokonci'].includes(c.stav));
const naTobe = () => S.posty.filter(p => p.stav === 'naplanovano').flatMap(p => p.cile.map(c => ({ p, c, s: stavCile(p, c) }))).filter(x => x.s === 'tvoje' || x.s === 'chyba').sort((a, b) => a.p.kdy.localeCompare(b.p.kdy));

// ---------- kostra ----------
const app = document.getElementById('app');
async function obnov() { Object.assign(S, await data.nacti()); kresli(); }
function kresli() {
  const pocet = naTobe().length, obsazeno = S.videa.reduce((n, v) => n + Number(v.velikost), 0);
  const nav = (id, ik, t, n) => h('button', { class: 'nav', 'aria-current': S.pohled === id ? 'page' : null, onclick: () => { S.pohled = id; kresli(); scrollTo(0, 0); if (id === 'ucty') zjistiFunkci(); if (id === 'statistiky' && !S.stat) nactiStatistiky(); } }, ikona(ik), t, n ? h('b', { 'aria-label': sklon(n, 'věc čeká', 'věci čekají', 'věcí čeká') + ' na tebe' }, String(n)) : null);
  app.replaceChildren(h('div', { class: 'kostra' },
    h('nav', { class: 'bok', 'aria-label': 'Hlavní' },
      h('div', { class: 'znacka' }, h('img', { src: 'icon.svg', alt: '' }), 'Plánovač videí'),
      nav('kalendar', 'kalendar', 'Kalendář', pocet), nav('knihovna', 'knihovna', 'Knihovna'), nav('statistiky', 'statistiky', 'Statistiky'), nav('ucty', 'ucty', 'Účty'),
      h('div', { class: 'misto maly tl' }, h('span', { class: 'cislo' }, `${velikost(obsazeno)} z 1 GB`), h('progress', { max: 1e9, value: obsazeno, 'aria-label': 'Obsazené místo' }))),
    h('main', { class: 'hlavni' },
      UKAZKA && h('p', { class: 'ukazka' }, 'Ukázka s vymyšlenými daty. Nic se neukládá ani nepublikuje. ', h('a', { href: './' }, 'Přejít do své appky')),
      { kalendar, knihovna, statistiky, ucty }[S.pohled]())));
}
const tlNahrat = (plny = true) => h('button', { class: 'btn' + (plny ? ' plny' : ''), onclick: vyberSoubory }, ikona('nahrat'), 'Nahrát videa');

// ---------- kalendář ----------
function kalendar() {
  const tyden = S.typ === 'tyden', od = tyden ? pondeli(S.den) : pondeli(new Date(S.den.getFullYear(), S.den.getMonth(), 1)), do_ = plus(od, 6);
  const nadpis = tyden ? `${dm(od)} až ${dm(do_)} ${do_.getFullYear()}` : fmt(S.den, { month: 'long', year: 'numeric' }).replace(/^./, c => c.toUpperCase());
  const posun = n => () => { S.den = tyden ? plus(S.den, 7 * n) : new Date(S.den.getFullYear(), S.den.getMonth() + n, 1); kresli(); };
  const dalsi = S.posty.filter(p => p.stav === 'naplanovano' && new Date(p.kdy) > new Date()).sort((a, b) => a.kdy.localeCompare(b.kdy))[0];
  const prep = (t, n) => h('button', { 'aria-pressed': String(S.typ === t), onclick: () => { S.typ = t; kresli(); } }, n);
  return [
    h('header', { class: 'zahlavi' },
      h('div', {}, h('h1', {}, nadpis), h('p', { class: 'tl' }, dalsi ? `Další jde ven ${kdyText(dalsi.kdy)} na ${vypis(dalsi.cile.map(c => SITE[c.sit].jmeno))}.` : S.videa.length ? 'Nic dalšího není naplánované.' : 'Nahraj první video a vyber mu den.')),
      h('div', { class: 'akce kal' },
        h('button', { class: 'btn ikona', 'aria-label': 'Předchozí', onclick: posun(-1) }, ikona('vlevo')),
        h('button', { class: 'btn', onclick: () => { S.den = pulnoc(new Date()); kresli(); } }, 'Dnes'),
        h('button', { class: 'btn ikona', 'aria-label': 'Další', onclick: posun(1) }, ikona('vpravo')),
        h('div', { class: 'prepinac', role: 'group', 'aria-label': 'Zobrazení' }, prep('tyden', 'Týden'), prep('mesic', 'Měsíc'))), tlNahrat()),
    prubeh(), tyden ? pasTydne(od) : mesic(od),
    h('div', { class: 'dole' }, sekceNaTobe(), sekceVolna())];
}
const vDen = d => S.posty.filter(p => p.kdy && stejny(new Date(p.kdy), d)).sort((a, b) => a.kdy.localeCompare(b.kdy));
const popisStavu = { hotovo: 'venku', chyba: 'chyba', tvoje: 'čeká na tebe', bezi: 'publikuje se', ceka: 'naplánováno' };
const stitky = p => h('span', { class: 'site' }, p.cile.map(c => { const s = stavCile(p, c); return h('span', { class: 'sit ' + s, title: `${SITE[c.sit].jmeno}: ${popisStavu[s]}` }, SITE[c.sit].zkr + (s === 'hotovo' ? ' ✓' : s === 'chyba' ? ' !' : s === 'bezi' ? ' …' : ''), h('span', { class: 'sr' }, ' ' + popisStavu[s])); }));
function pasTydne(od) {
  const dnes = pulnoc(new Date());
  return h('div', { class: 'tyden' }, [...Array(7)].map((_, i) => {
    const d = plus(od, i), posty = vDen(d), minuly = d < dnes;
    const el = h('section', { class: `den${stejny(d, dnes) ? ' dnes' : ''}${minuly ? ' minuly' : ''}`, 'aria-label': fmt(d, { weekday: 'long', day: 'numeric', month: 'long' }) },
      h('div', { class: 'den-hl' }, h('b', { class: 'cislo' }, String(d.getDate())), h('span', {}, fmt(d, { weekday: 'short' }))),
      h('div', { class: 'policka' }, posty.map(p => h('button', { class: 'policko' + (p.stav === 'koncept' ? ' koncept' : ''), draggable: !zamceny(p), ondragstart: e => e.dataTransfer.setData('text/x-post', p.id), onclick: () => otevri(p) },
        h('span', { class: 'obraz' }, obrazek(video(p.video_id)), h('span', { class: 'cas' }, cas(p.kdy))),
        h('span', { class: 'text' }, (p.stav === 'koncept' ? 'Koncept: ' : '') + (p.popisek || video(p.video_id)?.nazev || '')), stitky(p))),
        !minuly && h('button', { class: 'pridat' + (posty.length ? ' tichy' : ''), 'aria-label': 'Přidat post ' + dm(d), onclick: () => novy({ den: d }) }, ikona('plus'))));
    if (!minuly) {
      el.addEventListener('dragover', e => { if ([...e.dataTransfer.types].some(t => t.startsWith('text/x-'))) { e.preventDefault(); el.classList.add('pres'); } });
      el.addEventListener('dragleave', e => { if (!el.contains(e.relatedTarget)) el.classList.remove('pres'); });
      el.addEventListener('drop', akce(async e => {
        el.classList.remove('pres');
        const pid = e.dataTransfer.getData('text/x-post'), vid = e.dataTransfer.getData('text/x-video');
        if (!pid && !vid) return; e.preventDefault();
        if (vid) return novy({ video: vid, den: d });
        const p = S.posty.find(x => x.id === pid), k = new Date(p.kdy); k.setFullYear(d.getFullYear(), d.getMonth(), d.getDate());
        if (k < new Date()) return hlaska('Ten čas už dnes byl. Otevři post a vyber pozdější.');
        await data.ulozPost({ ...p, kdy: k.toISOString(), site: p.cile.map(c => c.sit) }); await obnov(); hlaska('Přesunuto na ' + kdyText(k) + '.');
      }));
    }
    return el;
  }));
}
function mesic(od) {
  const m = S.den.getMonth(), radku = Math.ceil((Math.round((new Date(S.den.getFullYear(), m + 1, 1) - od) / 864e5)) / 7);
  return h('div', { class: 'mesic' }, ['po', 'út', 'st', 'čt', 'pá', 'so', 'ne'].map(n => h('div', { class: 'nazev' }, n)),
    [...Array(radku * 7)].map((_, i) => { const d = plus(od, i); return h('div', { class: 'bunka' + (d.getMonth() !== m ? ' jiny' : '') + (stejny(d, new Date()) ? ' dnes' : '') },
      h('button', { class: 'cislo', 'aria-label': 'Otevřít týden s ' + dm(d), onclick: () => { S.den = d; S.typ = 'tyden'; kresli(); } }, String(d.getDate())),
      vDen(d).map(p => h('button', { class: 'mini' + (p.stav === 'naplanovano' && p.cile.some(c => ['chyba', 'tvoje'].includes(stavCile(p, c))) ? ' pozor' : ''), 'aria-label': `${cas(p.kdy)} ${p.popisek}`, onclick: () => otevri(p) }, obrazek(video(p.video_id)), h('span', {}, `${cas(p.kdy)} ${p.popisek}`)))); }));
}
function sekceNaTobe() {
  const v = naTobe();
  return h('section', { class: 'sekce' }, h('header', {}, h('h2', {}, 'Čeká na tebe'), v.length > 0 && h('span', { class: 'tl cislo' }, String(v.length))),
    v.length ? v.map(({ p, c, s }) => h('div', { class: 'radek' }, obrazek(video(p.video_id)),
      h('div', {}, h('p', { class: 'nadpis' }, `${SITE[c.sit].jmeno}: ${p.popisek || video(p.video_id)?.nazev}`),
        h('p', { class: 'maly ' + (s === 'chyba' ? 'pozor-text' : 'tl') }, s === 'chyba' ? c.chyba : c.stav === 'dokonci' ? 'Video je v TikToku, stačí ho tam dokončit.' : `Termín byl ${kdyText(termin(p, c) || p.kdy)}.`)),
      s === 'chyba' ? h('button', { class: 'btn', onclick: () => otevri(p) }, 'Vyřešit') : h('button', { class: 'btn', onclick: () => pruvodce(p, c) }, c.stav === 'dokonci' ? 'Dokončit' : 'Zveřejnit')))
      : h('p', { class: 'prazdno' }, 'Nic. Až bude potřeba něco zveřejnit ručně nebo se něco nepovede, objeví se to tady.'));
}
function sekceVolna() {
  const pouzita = new Set(S.posty.filter(p => p.kdy).map(p => p.video_id)), v = S.videa.filter(x => !pouzita.has(x.id));
  return h('section', { class: 'sekce' }, h('header', {}, h('h2', {}, 'Videa bez termínu'), v.length > 0 && h('span', { class: 'tl cislo' }, String(v.length))),
    v.length ? [v.slice(0, 5).map(x => { const konc = S.posty.find(p => p.video_id === x.id); return h('div', { class: 'radek', draggable: true, ondragstart: e => e.dataTransfer.setData('text/x-video', x.id) }, obrazek(x), h('div', {}, h('p', { class: 'nadpis' }, x.nazev), h('p', { class: 'maly tl' }, popisVidea(x))), h('button', { class: 'btn', onclick: () => konc ? otevri(konc) : novy({ video: x.id }) }, 'Naplánovat')); }),
      v.length > 5 && h('p', { class: 'prazdno' }, h('button', { class: 'btn holy', onclick: () => { S.pohled = 'knihovna'; kresli(); } }, `Všech ${v.length} v knihovně`))]
      : h('p', { class: 'prazdno' }, S.videa.length ? 'Všechna nahraná videa mají svůj den.' : 'Zatím tu žádné video není.'));
}

// ---------- knihovna ----------
const popisVidea = v => [v.delka ? Math.round(v.delka) + ' s' : null, velikost(v.velikost)].filter(Boolean).join(', ');
function knihovna() {
  return [h('header', { class: 'zahlavi' }, h('div', {}, h('h1', {}, 'Knihovna'), h('p', { class: 'tl' }, S.videa.length ? `${sklon(S.videa.length, 'video', 'videa', 'videí')}, ${velikost(S.videa.reduce((n, v) => n + Number(v.velikost), 0))} z 1 GB. Zveřejněná videa můžeš smazat, na sítích zůstanou.` : 'Tady budou všechna nahraná videa.')), h('div', { class: 'akce' }, tlNahrat())),
    prubeh(),
    S.videa.length ? h('div', { class: 'mrizka' }, S.videa.map(v => {
      const p = S.posty.filter(x => x.video_id === v.id), n = p.filter(x => x.kdy).length;
      return h('article', { class: 'karta' }, h('span', { class: 'obraz' }, obrazek(v)), h('p', { class: 'nadpis', title: v.nazev }, v.nazev), h('p', { class: 'maly tl' }, popisVidea(v)), h('p', { class: 'maly tl' }, n ? sklon(n, 'termín', 'termíny', 'termínů') : 'bez termínu'),
        h('div', { class: 'akce' }, h('button', { class: 'btn', onclick: () => novy({ video: v.id }) }, 'Naplánovat'), h('button', { class: 'btn ikona holy', 'aria-label': 'Smazat ' + v.nazev, onclick: akce(() => smazVideo(v, p)) }, ikona('kos')))); }))
      : h('div', { class: 'pust' }, h('p', {}, 'Přetáhni sem videa, nebo je vyber ze zařízení.'), h('p', { class: 'tl maly' }, 'MP4 nebo MOV, nejvýš 50 MB na jedno video.'), tlNahrat(false))];
}
async function smazVideo(v, posty) {
  if (posty.some(p => p.cile.some(c => ['bezi', 'zpracovava'].includes(c.stav)))) return hlaska('Video se zrovna publikuje. Zkus to za chvíli.');
  const ceka = posty.filter(p => p.stav === 'naplanovano' && p.cile.some(c => c.stav !== 'hotovo')).length;
  if (!confirm(`Smazat „${v.nazev}“ z plánovače?` + (ceka ? ` Zruší se i ${sklon(ceka, 'nedokončený termín', 'nedokončené termíny', 'nedokončených termínů')}.` : posty.length ? ' Zmizí i jeho záznamy v kalendáři.' : '') + ' Nejde to vrátit.')) return;
  for (const p of posty) await data.smazPost(p.id);
  await data.smazVideo(v); await obnov(); hlaska('Video je smazané.');
}

// ---------- nahrávání ----------
const vstup = h('input', { type: 'file', accept: 'video/mp4,video/quicktime,.mp4,.mov', multiple: true, hidden: true, onchange: () => { nahrajVse([...vstup.files]); vstup.value = ''; } });
document.body.append(vstup);
function vyberSoubory() { vstup.click(); }
function prubeh() {
  return S.nahravani.length ? h('div', { class: 'nahravani' }, S.nahravani.map(n => { n.bar = h('progress', { max: 1, value: n.kolik, 'aria-label': n.jmeno }); n.txt = h('span', { class: 'tl cislo' }, Math.round(n.kolik * 100) + ' %'); return h('div', {}, h('span', { class: 'nadpis' }, n.jmeno), n.txt, n.bar); })) : null;
}
/** Rozměry, délka a náhledový snímek přímo v prohlížeči. */
function prozkoumej(f) {
  return new Promise(ok => {
    const v = document.createElement('video'), url = URL.createObjectURL(f); let hotovo = false;
    const konec = o => { if (hotovo) return; hotovo = true; clearTimeout(t); URL.revokeObjectURL(url); ok(o); };
    const zaklad = () => ({ delka: Number.isFinite(v.duration) ? +v.duration.toFixed(1) : null, sirka: v.videoWidth || null, vyska: v.videoHeight || null, nahled: null });
    const t = setTimeout(() => konec(zaklad()), 12000);
    v.muted = true; v.playsInline = true; v.preload = 'auto';
    v.onloadeddata = () => { v.currentTime = Math.min(1, (v.duration || 1) / 3); };
    v.onseeked = () => {
      const o = zaklad();
      try { const m = 320 / Math.max(v.videoWidth, v.videoHeight), c = document.createElement('canvas'); c.width = Math.round(v.videoWidth * m); c.height = Math.round(v.videoHeight * m); c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); o.nahled = c.toDataURL('image/jpeg', .75); } catch { /* bez náhledu */ }
      konec(o);
    };
    v.onerror = () => konec(zaklad());
    v.src = url; v.load();
  });
}
async function nahrajVse(soubory) {
  const dobre = [];
  for (const f of soubory) {
    if (!/\.(mp4|mov)$/i.test(f.name)) hlaska(`${f.name}: umím jen MP4 a MOV.`);
    else if (f.size > MAX) hlaska(`${f.name} má ${velikost(f.size)}, limit je 50 MB. V DaVinci sniž při exportu bitrate.`);
    else dobre.push(f);
  }
  let posledni;
  for (const f of dobre) {
    const n = { jmeno: f.name, kolik: 0 }; S.nahravani.push(n); kresli();
    try {
      const meta = await prozkoumej(f);
      posledni = await data.nahraj(f, { nazev: f.name.replace(/\.[^.]+$/, ''), ...meta }, k => { n.kolik = k; if (n.bar) { n.bar.value = k; n.txt.textContent = Math.round(k * 100) + ' %'; } });
      if (meta.sirka && meta.sirka >= meta.vyska) hlaska(`${f.name} není na výšku. Reels, TikTok i Shorts čekají formát 9:16.`);
    } catch (e) { console.error(e); hlaska(`${f.name}: ${chybaText(e)}`); posledni = null; }
    S.nahravani = S.nahravani.filter(x => x !== n);
    await obnov().catch(e => { hlaska(chybaText(e)); kresli(); });
  }
  if (dobre.length === 1 && posledni && !document.querySelector('dialog')) novy({ video: posledni.id });
}
let hloubka = 0; const jeSoubor = e => [...(e.dataTransfer?.types || [])].includes('Files');
addEventListener('dragenter', e => { if (jeSoubor(e) && S.uzivatel) { hloubka++; document.body.classList.add('tahne'); } });
addEventListener('dragleave', e => { if (jeSoubor(e) && --hloubka <= 0) { hloubka = 0; document.body.classList.remove('tahne'); } });
addEventListener('dragover', e => jeSoubor(e) && e.preventDefault());
addEventListener('drop', e => { if (!jeSoubor(e)) return; e.preventDefault(); hloubka = 0; document.body.classList.remove('tahne'); if (S.uzivatel) nahrajVse([...e.dataTransfer.files]); });

// ---------- okno ----------
function okno(popis, ...obsah) {
  const d = h('dialog', { 'aria-label': popis, onclose: () => d.remove() }, obsah);
  document.body.append(d); d.showModal(); return d;
}
const zavrit = () => h('button', { class: 'btn ikona holy', type: 'button', 'aria-label': 'Zavřít', onclick: e => e.currentTarget.closest('dialog').close() }, ikona('zavrit'));
function prehravac(v) {
  const box = h('div', { class: 'nahled' }, v?.nahled ? h('img', { src: v.nahled, alt: 'Náhled videa' }) : h('p', {}, 'Náhled není k dispozici.'));
  if (v) data.adresa(v).then(u => u && box.replaceChildren(h('video', { src: u, controls: true, playsinline: true, preload: 'metadata', poster: v.nahled }))).catch(() => {});
  return box;
}
function novy({ video: vid, den, kopie } = {}) {
  if (!S.videa.length) { hlaska('Nejdřív nahraj video.'); return vyberSoubory(); }
  let kdy = new Date(den || new Date()); kdy.setHours(18, 0, 0, 0);
  if (kdy <= new Date()) kdy = stejny(kdy, new Date()) && den ? new Date(Math.ceil((Date.now() + 6e5) / 9e5) * 9e5) : plus(kdy, 1);
  const pouzita = new Set(S.posty.map(p => p.video_id));
  editor({ video_id: vid || (S.videa.find(v => !pouzita.has(v.id)) || S.videa[0]).id, popisek: '', titulek: '', stav: 'koncept', cile: [...KLICE, 'ig_story'].map(sit => ({ sit })), ...kopie, kdy: (kopie?.kdy || kdy).valueOf() });
}
const otevri = p => zamceny(p) ? detail(p) : editor(p);

function editor(p) {
  const kdy = p.kdy ? new Date(p.kdy) : null, site = new Set(p.cile.map(c => c.sit));
  const f = {
    video: h('select', { id: 'f-video' }, S.videa.map(v => h('option', { value: v.id, selected: v.id === p.video_id }, v.nazev))),
    popisek: h('textarea', { id: 'f-popisek', placeholder: 'Text pod video i s hashtagy' }), titulek: h('input', { type: 'text', id: 'f-titulek', maxlength: '100' }),
    den: h('input', { type: 'date', id: 'f-den', value: kdy ? iso(kdy) : '' }), cas: h('input', { type: 'time', id: 'f-cas', value: kdy ? `${String(kdy.getHours()).padStart(2, '0')}:${String(kdy.getMinutes()).padStart(2, '0')}` : '18:00' })
  };
  f.popisek.value = p.popisek; f.titulek.value = p.titulek;
  const pocitadlo = h('span', { class: 'maly tl cislo' }), info = h('p', { class: 'maly tl' }), pTitulek = h('div', { class: 'pole' }, h('label', { for: 'f-titulek' }, 'Název na YouTube'), f.titulek);
  const nahled = h('div', { style: 'display:contents' }, prehravac(video(p.video_id)));
  const pStory = h('label', { class: 'zaskrt' }, h('input', { type: 'checkbox', checked: site.has('ig_story'), onchange: e => { e.target.checked ? site.add('ig_story') : site.delete('ig_story'); prekresli(); } }), h('span', {}, 'Hodinu po Reelu i do Stories na Instagramu'));
  let chceStory = site.has('ig_story');
  const prekresli = () => {
    pStory.hidden = !site.has('instagram');
    const limit = Math.min(...[...site].map(s => SITE[s].popisek), 5000), n = [...f.popisek.value].length;
    pocitadlo.textContent = `${n} z ${limit}`; pocitadlo.classList.toggle('pozor-text', n > limit);
    pTitulek.hidden = !site.has('youtube');
    const auto = [...site].filter(s => rezim(s) === 'auto'), ruc = KLICE.filter(s => site.has(s) && rezim(s) !== 'auto');
    info.textContent = [auto.includes('instagram') && 'Na Instagram to půjde samo.', auto.includes('ig_story') && 'Do Stories půjde za hodinu stejné video, bez prokliku na Reel.', auto.includes('tiktok') && 'Do TikToku pošlu koncept, dokončíš ho v aplikaci.', auto.includes('youtube') && 'Na YouTube to půjde samo.', ruc.length && `${vypis(ruc.map(s => SITE[s].jmeno))}: v daný čas se objeví v části Čeká na tebe a zveřejníš to ručně.`].filter(Boolean).join(' ');
  };
  f.popisek.addEventListener('input', prekresli);
  f.video.addEventListener('change', () => nahled.replaceChildren(prehravac(video(f.video.value))));
  const uloz = stav => akce(async () => {
    const k = f.den.value ? new Date(`${f.den.value}T${f.cas.value || '18:00'}`) : null, limit = Math.min(...[...site].map(s => SITE[s].popisek));
    if (stav === 'naplanovano') {
      if (!site.size) return hlaska('Vyber aspoň jednu síť.');
      if (!k) { f.den.focus(); return hlaska('Vyber den.'); }
      if (k <= new Date()) { f.cas.focus(); return hlaska('Tenhle čas už byl. Vyber pozdější.'); }
      if ([...f.popisek.value].length > limit) { f.popisek.focus(); return hlaska(`Popisek je moc dlouhý, limit je ${limit} znaků.`); }
      const delka = Number(video(f.video.value)?.delka);
      if (site.has('ig_story') && delka && (delka < 3 || delka > 60)) return hlaska('Do Stories jde jen video od 3 do 60 sekund. Vypni Stories, nebo vyber jiné video.');
      if (site.has('youtube') && !f.titulek.value.trim()) { f.titulek.focus(); return hlaska('YouTube potřebuje název videa.'); }
      if (site.has('youtube') && /[<>]/.test(f.titulek.value + f.popisek.value)) return hlaska('YouTube nedovolí znaky < a >.');
    }
    await data.ulozPost({ id: p.id, video_id: f.video.value, popisek: f.popisek.value.trim(), titulek: f.titulek.value.trim(), kdy: k?.toISOString() || null, stav, site: [...site] });
    d.close(); if (k) S.den = pulnoc(k); S.pohled = 'kalendar'; await obnov(); hlaska(stav === 'koncept' ? 'Koncept je uložený.' : `Naplánováno, ${kdyText(k)}.`);
  });
  const chyby = p.cile.filter(c => c.stav === 'chyba');
  const d = okno(p.id ? 'Upravit post' : 'Nový post', h('div', { class: 'okno' }, nahled, h('form', { class: 'formular', onsubmit: e => e.preventDefault() },
    h('header', {}, h('h2', {}, p.id ? (p.stav === 'koncept' ? 'Koncept' : 'Naplánovaný post') : 'Nový post'), zavrit()),
    chyby.map(c => h('p', { class: 'pozor-text' }, c.chyba, ' Vyber nový čas a naplánuj ho znovu.')),
    h('div', { class: 'pole' }, h('label', { for: 'f-video' }, 'Video'), f.video),
    h('fieldset', { class: 'pole' }, h('legend', {}, 'Kam'), h('div', { class: 'volby' }, KLICE.map(s => h('label', { class: 'volba' }, h('input', { type: 'checkbox', checked: site.has(s), onchange: e => { e.target.checked ? site.add(s) : site.delete(s); if (s === 'instagram') { if (!e.target.checked) { chceStory = site.has('ig_story'); site.delete('ig_story'); } else if (chceStory) site.add('ig_story'); } prekresli(); } }), h('span', {}, SITE[s].jmeno)))), pStory),
    h('div', { class: 'pole' }, h('label', { for: 'f-popisek' }, 'Popisek'), f.popisek, pocitadlo), pTitulek,
    h('div', { class: 'dva' }, h('div', { class: 'pole' }, h('label', { for: 'f-den' }, 'Den'), f.den), h('div', { class: 'pole' }, h('label', { for: 'f-cas' }, 'Čas'), f.cas)), info,
    h('div', { class: 'pata' }, p.id && h('button', { class: 'btn holy smaz', type: 'button', onclick: akce(async () => { if (!confirm('Zrušit tenhle post? Video v knihovně zůstane.')) return; await data.smazPost(p.id); d.close(); await obnov(); hlaska('Post je zrušený.'); }) }, 'Zrušit post'),
      h('span', { class: 'mezera' }), h('button', { class: 'btn', type: 'button', onclick: uloz('koncept') }, p.stav === 'naplanovano' ? 'Vrátit do konceptů' : 'Uložit koncept'), h('button', { class: 'btn plny', type: 'button', onclick: uloz('naplanovano') }, p.stav === 'naplanovano' ? 'Uložit změny' : 'Naplánovat')))));
  prekresli();
}

/** Post, který už (aspoň někde) běží nebo je venku. */
function detail(p) {
  const v = video(p.video_id), zaMesic = () => { const k = new Date(p.kdy), den = k.getDate(); k.setDate(1); do k.setMonth(k.getMonth() + 1); while (k <= new Date()); k.setDate(Math.min(den, new Date(k.getFullYear(), k.getMonth() + 1, 0).getDate())); return k <= new Date() ? plus(new Date(), 1) : k; };
  const d = okno('Detail postu', h('div', { class: 'okno' }, prehravac(v), h('div', { class: 'formular' },
    h('header', {}, h('h2', {}, kdyText(p.kdy).replace(/^./, c => c.toUpperCase())), zavrit()), h('p', { style: 'white-space:pre-wrap' }, p.popisek || 'Bez popisku'),
    h('div', { class: 'stavy' }, p.cile.map(c => { const s = stavCile(p, c); return h('div', { class: 'radek' }, h('div', {}, h('p', { class: 'nadpis' }, SITE[c.sit].jmeno), h('p', { class: 'maly ' + (c.chyba ? 'pozor-text' : 'tl') }, c.chyba || (c.sit === 'ig_story' && s === 'ceka' ? 'Půjde ven hodinu po Reelu' : popisStavu[s].replace(/^./, x => x.toUpperCase())))),
      /^https:\/\//.test(c.url || '') && h('a', { class: 'btn', href: c.url, target: '_blank', rel: 'noopener' }, 'Otevřít'),
      s === 'tvoje' && h('button', { class: 'btn', onclick: () => { d.close(); pruvodce(p, c); } }, c.stav === 'dokonci' ? 'Dokončit' : 'Zveřejnit'),
      s === 'chyba' && [h('button', { class: 'btn', onclick: akce(async () => { await data.zmenCil(c.id, { stav: 'hotovo', chyba: null }); d.close(); await obnov(); }) }, 'Už je venku'), h('button', { class: 'btn', onclick: akce(async () => { await data.zmenCil(c.id, { stav: 'ceka', externi: null, chyba: null, zacatek: null }); d.close(); await obnov(); hlaska('Zkusím to znovu během minuty.'); }) }, 'Zkusit znovu')]); })),
    h('div', { class: 'pata' }, h('span', { class: 'mezera' }), h('button', { class: 'btn', onclick: () => { d.close(); novy({ kopie: { video_id: p.video_id, popisek: p.popisek, titulek: p.titulek, cile: p.cile.map(c => ({ sit: c.sit })), kdy: zaMesic() } }); } }, 'Zopakovat za měsíc')))));
}

/** Ruční zveřejnění: video, popisek, odškrtnout. */
function pruvodce(p, c) {
  if (c.sit === 'ig_story') return pruvodceStory(p, c);
  const v = video(p.video_id), S_ = SITE[c.sit], koncept = c.stav === 'dokonci';
  const kopiruj = t => akce(async () => { await navigator.clipboard.writeText(t); hlaska('Zkopírováno.'); });
  const umiSdilet = !!navigator.canShare && matchMedia('(pointer: coarse)').matches, misto = h('div', { class: 'akce' });
  const stahni = akce(async () => { const u = await data.adresa(v, true); if (!u) return hlaska('Ukázkové video se stáhnout nedá.'); const a = h('a', { href: u, download: v.nazev }); a.click(); });
  const priprav = akce(async ev => {
    const b = ev.currentTarget; b.textContent = 'Připravuju video…';
    try {
      const u = await data.adresa(v); if (!u) { hlaska('Ukázkové video se sdílet nedá.'); return; }
      const blob = await (await fetch(u)).blob(), s = new File([blob], v.nazev + (blob.type === 'video/quicktime' ? '.mov' : '.mp4'), { type: blob.type || 'video/mp4' });
      if (!navigator.canShare({ files: [s] })) return hlaska('Tohle zařízení sdílení videa neumí, použij Stáhnout.');
      // iPhone dovolí sdílet jen hned po klepnutí, proto druhé tlačítko.
      misto.replaceChildren(h('button', { class: 'btn plny', onclick: () => navigator.share({ files: [s] }).catch(() => {}) }, `Sdílet do ${c.sit === 'instagram' ? 'Instagramu' : c.sit === 'tiktok' ? 'TikToku' : 'YouTube'}`));
    } finally { b.textContent = 'Připravit ke sdílení'; }
  });
  misto.append(...[umiSdilet && h('button', { class: 'btn', onclick: priprav }, 'Připravit ke sdílení'), h('button', { class: 'btn', onclick: stahni }, 'Stáhnout video')].filter(Boolean));
  const text = c.sit === 'youtube' ? 'Zkopíruj název a popisek.' : 'Zkopíruj popisek.';
  const d = okno('Zveřejnit na ' + S_.jmeno, h('div', { class: 'okno' }, prehravac(v), h('div', { class: 'formular' },
    h('header', {}, h('h2', {}, (koncept ? 'Dokončit: ' : 'Zveřejnit: ') + S_.jmeno), zavrit()),
    h('ol', { class: 'kroky' },
      h('li', {}, text, h('div', { class: 'akce' }, c.sit === 'youtube' && h('button', { class: 'btn', onclick: kopiruj(p.titulek) }, 'Kopírovat název'), h('button', { class: 'btn', onclick: kopiruj(p.popisek) }, 'Kopírovat popisek'))),
      koncept ? h('li', {}, 'Otevři TikTok v telefonu. Ve schránce najdeš upozornění, že je video nahrané. Klepni na něj, vlož popisek a zveřejni.')
        : h('li', {}, 'Vezmi video a nahraj ho.', misto, h('div', { class: 'akce' }, h('a', { class: 'btn holy', href: S_.web, target: '_blank', rel: 'noopener' }, 'Otevřít ' + S_.jmeno))),
      c.sit === 'tiktok' && h('li', {}, 'Propaguješ vlastní značku? Zapni v TikToku v části Další možnosti označení propagačního obsahu.')),
    h('div', { class: 'pata' }, h('button', { class: 'btn plny', onclick: akce(async () => { await data.zmenCil(c.id, { stav: 'hotovo', chyba: null }); d.close(); await obnov(); hlaska(`${S_.jmeno}: hotovo.`); }) }, 'Je to venku')))));
}

/** Ručně jde Reel přesdílet i s proklikem, to přes API neumí nikdo. */
function pruvodceStory(p, c) {
  const reel = p.cile.find(x => x.sit === 'instagram')?.url;
  const d = okno('Přesdílet do Stories', h('div', { class: 'okno' }, prehravac(video(p.video_id)), h('div', { class: 'formular' },
    h('header', {}, h('h2', {}, 'Přesdílet Reel do Stories'), zavrit()),
    h('ol', { class: 'kroky' },
      h('li', {}, 'Otevři svůj Reel v Instagramu.', /^https:\/\//.test(reel || '') && h('div', { class: 'akce' }, h('a', { class: 'btn', href: reel, target: '_blank', rel: 'noopener' }, 'Otevřít Reel'))),
      h('li', {}, 'Klepni na vlaštovku a vyber Přidat do příběhu.'), h('li', {}, 'Přidej krátký text nebo anketu a zveřejni.')),
    h('div', { class: 'pata' }, h('button', { class: 'btn plny', onclick: akce(async () => { await data.zmenCil(c.id, { stav: 'hotovo', chyba: null }); d.close(); await obnov(); hlaska('Stories: hotovo.'); }) }, 'Je to venku')))));
}

// ---------- statistiky ----------
const RADIT = { kdy: 'Nejnovější', zhlednuti: 'Nejvíc zhlédnutí', lajky: 'Nejvíc lajků' };
const cisloT = n => n == null ? '–' : new Intl.NumberFormat('cs-CZ').format(n);
const des = n => new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: 1 }).format(n);
async function nactiStatistiky() {
  if (S.statNacita) return; S.statNacita = true; S.statChyba = ''; if (S.pohled === 'statistiky') kresli();
  try { S.stat = await data.statistiky(); } catch (e) { S.statChyba = e.message === 'Neznámá akce.' ? 'V Supabase je ještě stará verze funkce „planovac“. Nasaď novou.' : chybaText(e); }
  S.statNacita = false; if (S.pohled === 'statistiky' && !document.querySelector('dialog')) kresli();
}
const statVidea = () => (S.stat?.site || []).filter(x => S.statSit === 'vse' || x.sit === S.statSit).flatMap(x => x.videa.map(v => ({ ...v, sit: x.sit })))
  .sort((a, b) => S.statRadit === 'kdy' ? b.kdy.localeCompare(a.kdy) : (b[S.statRadit] ?? -1) - (a[S.statRadit] ?? -1));
const divaci = v => [v.sekundy != null && `průměr ${des(v.sekundy)} s`, v.dokoukano != null && `vidí ${des(v.dokoukano)} % videa`, v.preskoceno != null && `přeskočilo ${des(v.preskoceno)} %`].filter(Boolean).join(', ');
const soucet = x => x.videa.some(v => v.zhlednuti != null) ? x.videa.reduce((n, v) => n + (v.zhlednuti || 0), 0) : null;
/** Text na vložení do chatu. */
function statText() {
  const r = [`Statistiky, načteno ${kdyText(S.stat.nacteno)}`];
  for (const x of S.stat.site) {
    r.push('', `${SITE[x.sit].jmeno}: ${x.sledujici == null ? 'sledující neznámo' : 'sledující ' + x.sledujici}${x.chyba ? ', chyba: ' + x.chyba : ''}`);
    for (const v of x.videa) r.push(`- ${dm(new Date(v.kdy))} ${cas(v.kdy)} | ${v.nazev.replace(/\s+/g, ' ').slice(0, 90)} | zhlédnutí ${v.zhlednuti ?? '?'}, lajky ${v.lajky ?? '?'}, komentáře ${v.komentare ?? '?'}` + (v.sdileni != null ? `, sdílení ${v.sdileni}` : '') + (v.ulozeni != null ? `, uložení ${v.ulozeni}` : '') + (divaci(v) ? ', ' + divaci(v) : ''));
  }
  return r.join('\n');
}
function statistiky() {
  const st = S.stat, videa = statVidea();
  const prep = (sit, n) => h('button', { 'aria-pressed': String(S.statSit === sit), onclick: () => { S.statSit = sit; kresli(); } }, n);
  const udaj = (n, t) => h('span', { class: 'udaj' }, h('b', { class: 'cislo' }, cisloT(n)), h('span', { class: 'maly tl' }, t));
  return [h('header', { class: 'zahlavi' },
      h('div', {}, h('h1', {}, 'Statistiky'), h('p', { class: 'tl', role: 'status' }, S.statNacita ? 'Načítám čísla ze sítí…' : st ? `Přímo ze sítí, načteno ${kdyText(st.nacteno)}. Posledních 20 videí z každé.` : 'Čísla přímo ze sítí.')),
      h('div', { class: 'akce' }, st && h('button', { class: 'btn', onclick: akce(async () => { await navigator.clipboard.writeText(statText()); hlaska('Zkopírováno. Vlož to do chatu.'); }) }, 'Kopírovat pro Claude'), h('button', { class: 'btn', disabled: S.statNacita, onclick: nactiStatistiky }, 'Načíst znovu'))),
    S.statChyba && h('p', { class: 'pozor-text' }, S.statChyba),
    st && !st.site.length && h('p', { class: 'prazdno' }, 'Nejdřív v Účtech připoj aspoň jednu síť.'),
    st && st.site.length > 0 && [
      h('div', { class: 'souhrn' }, KLICE.map(s => st.site.find(x => x.sit === s)).filter(Boolean).map(x => h('section', {}, h('h2', {}, SITE[x.sit].jmeno),
        h('div', { class: 'udaje' }, udaj(x.chyba ? null : soucet(x), 'zhlédnutí'), x.sledujici != null && udaj(x.sledujici, x.sit === 'youtube' ? 'odběratelé' : 'sledující')),
        (x.chyba || x.chybi) && h('p', { class: 'maly ' + (x.chyba ? 'pozor-text' : 'tl') }, x.chyba || x.chybi)))),
      h('div', { class: 'akce filtr' }, h('div', { class: 'prepinac', role: 'group', 'aria-label': 'Síť' }, prep('vse', 'Vše'), st.site.map(x => prep(x.sit, x.sit === 'youtube' ? 'YouTube' : SITE[x.sit].jmeno))),
        h('select', { 'aria-label': 'Seřadit', onchange: e => { S.statRadit = e.target.value; kresli(); } }, Object.entries(RADIT).map(([k, n]) => h('option', { value: k, selected: S.statRadit === k }, n)))),
      videa.length ? h('div', {}, videa.map(v => h('article', { class: 'stat' },
        v.nahled ? h('img', { referrerpolicy: 'no-referrer', src: v.nahled, alt: '', loading: 'lazy', onerror: e => e.target.replaceWith(h('i')) }) : h('i'),
        h('div', { class: 'co' }, h('p', { class: 'nadpis' }, /^https:\/\//.test(v.url || '') ? h('a', { href: v.url, target: '_blank', rel: 'noopener' }, v.nazev || 'Bez popisku') : v.nazev || 'Bez popisku'),
          h('p', { class: 'maly tl' }, `${SITE[v.sit].jmeno}${v.druh === 'Příspěvek' ? ', příspěvek' : ''}, ${dm(new Date(v.kdy))} ${cas(v.kdy)}`), divaci(v) && h('p', { class: 'maly' }, divaci(v).replace(/^./, x => x.toUpperCase()))),
        h('div', { class: 'udaje' }, udaj(v.zhlednuti, 'zhlédnutí'), udaj(v.lajky, 'lajky'), udaj(v.komentare, 'komentáře'), udaj(v.sdileni, 'sdílení')))))
        : h('p', { class: 'prazdno' }, 'Zatím tu žádné video není.')]];
}

// ---------- účty ----------
async function zjistiFunkci() {
  try { S.pripraveno = await data.pripraveno(); S.stavFunkce = ''; } catch (e) { S.pripraveno = null; S.stavFunkce = chybaText(e); }
  if (S.pohled === 'ucty') kresli();
}
const REZIMY = {
  instagram: ['Zveřejnit samo', 'V naplánovaný čas vyjde jako Reel.'],
  tiktok: ['Poslat koncept do TikToku', 'Video přijde do schránky v aplikaci, tam vložíš popisek a zveřejníš.'],
  youtube: ['Zveřejnit samo', 'Zapni až po schválení auditu od YouTube. Do té doby zamyká videa nahraná přes API jako soukromá.']
};
function ucty() {
  return [h('header', { class: 'zahlavi' }, h('div', {}, h('h1', {}, 'Účty'), h('p', { class: 'tl' }, 'Síť bez připojeného účtu jde plánovat taky, jen ji v daný čas zveřejníš ručně.'))),
    S.stavFunkce && h('p', { class: 'pozor-text' }, S.stavFunkce),
    KLICE.map(s => {
      const k = S.kanaly.find(x => x.sit === s), hotova = S.pripraveno?.[s];
      const volba = (r, t, popis) => h('label', {}, h('input', { type: 'radio', name: 'rezim-' + s, checked: k?.rezim === r, onchange: async e => {
        if (s === 'youtube' && r === 'auto' && !confirm('Prošel už tvůj projekt auditem YouTube? Bez něj zůstanou videa soukromá.')) return kresli();
        try { await data.rezim(s, r); hlaska('Uloženo.'); } catch (x) { hlaska(chybaText(x)); } await obnov();
      } }), h('span', {}, t, h('br'), h('span', { class: 'maly tl' }, popis)));
      return h('section', { class: 'ucet' }, h('h2', {}, SITE[s].jmeno),
        h('div', {}, h('p', {}, k ? k.jmeno : 'Nepřipojeno'), k?.chyba && h('p', { class: 'pozor-text maly' }, k.chyba), !k && hotova === false && h('p', { class: 'maly tl' }, 'Nejdřív ulož klíče k API do Supabase, postup je v návodu.'),
          k && [volba('auto', ...REZIMY[s]), volba('rucne', 'Zveřejním ručně', 'Appka v daný čas připraví video a popisek.')]),
        h('div', { class: 'akce' }, h('button', { class: 'btn', disabled: !hotova, onclick: akce(async () => { location.href = await data.pripojit(s); }) }, k ? 'Připojit znovu' : 'Připojit'),
          k && h('button', { class: 'btn holy smaz', onclick: akce(async () => { if (!confirm(`Odpojit ${SITE[s].jmeno}? Naplánované posty zůstanou a zveřejníš je ručně.`)) return; await data.odpojit(s); await obnov(); }) }, 'Odpojit')));
    }),
    h('div', { class: 'akce', style: 'margin-top:24px' }, h('span', { class: 'tl' }, S.uzivatel.email), h('button', { class: 'btn', onclick: akce(async () => { await data.odhlas(); S.uzivatel = null; prihlaseni(); }) }, 'Odhlásit se'), h('a', { class: 'btn holy', href: 'https://github.com/robinpetrus2000-cmyk/planovac-videi#readme', target: '_blank', rel: 'noopener' }, 'Návod'))];
}

// ---------- přihlášení a start ----------
function prihlaseni() {
  const e = h('input', { type: 'email', id: 'p-mail', autocomplete: 'username', required: true }), h_ = h('input', { type: 'password', id: 'p-heslo', autocomplete: 'current-password', required: true }), b = h('button', { class: 'btn plny' }, 'Přihlásit se');
  app.replaceChildren(h('main', { class: 'prihlaseni' }, h('img', { src: 'icon.svg', alt: '' }), h('div', {}, h('h1', {}, 'Plánovač videí'), h('p', { class: 'tl' }, 'Přihlas se stejně jako do Řídicího panelu.')),
    h('form', { onsubmit: async ev => { ev.preventDefault(); b.disabled = true; try { await data.prihlas(e.value.trim(), h_.value); await start(); } catch (x) { hlaska(x.message === 'Invalid login credentials' ? 'E-mail nebo heslo nesedí.' : chybaText(x)); } finally { b.disabled = false; } } },
      h('div', { class: 'pole' }, h('label', { for: 'p-mail' }, 'E-mail'), e), h('div', { class: 'pole' }, h('label', { for: 'p-heslo' }, 'Heslo'), h_), b),
    h('a', { href: '?ukazka' }, 'Jen si prohlédnout ukázku')));
}
async function start() {
  S.uzivatel = await data.uzivatel(); if (!S.uzivatel) return prihlaseni();
  // Návrat z přihlášení k síti: ?state=…&code=…
  const q = new URLSearchParams(location.search);
  if (q.has('state')) {
    history.replaceState(null, '', location.pathname); S.pohled = 'ucty';
    if (q.has('code')) try { const r = await data.dokoncit(q.get('state'), q.get('code')); hlaska(`${SITE[r.sit].jmeno}: připojeno jako ${r.jmeno}.`); } catch (e) { hlaska(chybaText(e)); }
    else hlaska('Připojení jsi zrušil.');
  }
  try { await obnov(); } catch (e) {
    const chybi = /pl_|schema cache|does not exist/i.test(e.message || '');
    app.replaceChildren(h('main', { class: 'prihlaseni' }, h('h1', {}, chybi ? 'Chybí databáze' : 'Nepodařilo se načíst data'), h('p', {}, chybi ? 'V Supabase ještě neproběhl skript supabase/nastaveni.sql. Postup je v návodu, krok 1.' : chybaText(e)), h('div', { class: 'akce' }, h('button', { class: 'btn plny', onclick: () => location.reload() }, 'Zkusit znovu'), h('button', { class: 'btn', onclick: async () => { await data.odhlas(); prihlaseni(); } }, 'Odhlásit se'))));
    return;
  }
  if (S.pohled === 'ucty') zjistiFunkci();
}
// Stav se sám obnovuje, dokud se na appku někdo dívá a nemá otevřené okno.
const tise = () => { if (S.uzivatel && !UKAZKA && !document.hidden && !document.querySelector('dialog') && !S.nahravani.length) obnov().catch(() => {}); };
setInterval(tise, 60000); document.addEventListener('visibilitychange', tise);
start().catch(e => { console.error(e); app.replaceChildren(h('p', { class: 'nacitam' }, chybaText(e))); });
if ('serviceWorker' in navigator && !UKAZKA) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
