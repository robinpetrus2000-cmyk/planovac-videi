// Data: buď skutečná (Supabase), nebo ukázková (jen v paměti prohlížeče).
const CFG = window.PL_CONFIG || {};
const KBELIK = 'pl-videa';
export const MAX = 50 * 1024 * 1024;
export const UKAZKA = new URLSearchParams(location.search).has('ukazka');

const pad = async p => { const { data, error } = await p; if (error) throw error; return data; };

function cloud() {
  const sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, {
    auth: { detectSessionInUrl: false, storageKey: 'planovac-videi' }
  });
  const funkce = async telo => {
    const { data: { session } } = await sb.auth.getSession();
    let res;
    try {
      res = await fetch(CFG.supabaseUrl + '/functions/v1/planovac', {
        method: 'POST', body: JSON.stringify(telo),
        headers: { 'Content-Type': 'application/json', apikey: CFG.supabaseKey, Authorization: 'Bearer ' + session?.access_token }
      });
    } catch { throw Object.assign(new Error('Serverová funkce „planovac“ neodpovídá. Je v Supabase nasazená?'), { bezFunkce: true }); }
    const d = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(d.chyba || 'Serverová funkce „planovac“ neodpovídá. Je v Supabase nasazená?'), { bezFunkce: !d.chyba });
    return d;
  };
  return {
    async uzivatel() { return (await sb.auth.getSession()).data.session?.user || null; },
    async prihlas(email, password) { await pad(sb.auth.signInWithPassword({ email, password })); },
    async odhlas() { await sb.auth.signOut({ scope: 'local' }); },
    async nacti() {
      const [videa, posty, kanaly] = await Promise.all([
        pad(sb.from('pl_videa').select('*').order('vytvoreno', { ascending: false }).limit(500)),
        pad(sb.from('pl_posty').select('*, cile:pl_cile(*)').order('kdy', { ascending: false, nullsFirst: true }).limit(1000)),
        pad(sb.from('pl_kanaly').select('*'))
      ]);
      return { videa, posty, kanaly };
    },
    async nahraj(soubor, meta, postup) {
      const { data: { session } } = await sb.auth.getSession();
      if (!session) throw new Error('Přihlášení vypršelo. Přihlas se znovu.');
      const typ = /\.mov$/i.test(soubor.name) || soubor.type === 'video/quicktime' ? 'video/quicktime' : 'video/mp4';
      const cesta = `${session.user.id}/${crypto.randomUUID()}.${typ === 'video/mp4' ? 'mp4' : 'mov'}`;
      await new Promise((ok, ne) => {
        const x = new XMLHttpRequest();
        x.open('POST', `${CFG.supabaseUrl}/storage/v1/object/${KBELIK}/${cesta}`);
        x.setRequestHeader('Authorization', 'Bearer ' + session.access_token);
        x.setRequestHeader('apikey', CFG.supabaseKey);
        x.setRequestHeader('Content-Type', typ);
        x.upload.onprogress = e => e.lengthComputable && postup(e.loaded / e.total);
        x.onload = () => {
          if (x.status < 300) return ok();
          let m = ''; try { m = JSON.parse(x.responseText).message; } catch {}
          ne(new Error(m || 'Nahrání se nepovedlo (' + x.status + ').'));
        };
        x.onerror = () => ne(new Error('Nahrání se přerušilo. Zkontroluj připojení.'));
        x.send(soubor);
      });
      try { return await pad(sb.from('pl_videa').insert({ cesta, velikost: soubor.size, ...meta }).select().single()); }
      catch (e) { await sb.storage.from(KBELIK).remove([cesta]); throw e; }
    },
    async smazVideo(v) {
      await pad(sb.from('pl_videa').delete().eq('id', v.id));
      await pad(sb.storage.from(KBELIK).remove([v.cesta]));
    },
    async adresa(v, stahnout) {
      return (await pad(sb.storage.from(KBELIK).createSignedUrl(v.cesta, 3600, stahnout ? { download: v.nazev } : undefined))).signedUrl;
    },
    ulozPost: p => pad(sb.rpc('pl_uloz_post', { p_id: p.id || null, p_video: p.video_id, p_popisek: p.popisek, p_titulek: p.titulek, p_kdy: p.kdy, p_stav: p.stav, p_site: p.site })),
    smazPost: id => pad(sb.from('pl_posty').delete().eq('id', id)),
    zmenCil: (id, z) => pad(sb.from('pl_cile').update({ ...z, zamek: null, upraveno: new Date().toISOString() }).eq('id', id)),
    rezim: async (sit, rezim) => { const u = await this_uid(sb); return pad(sb.from('pl_kanaly').update({ rezim }).eq('user_id', u).eq('sit', sit)); },
    pripraveno: async () => (await funkce({ akce: 'stav' })).pripraveno,
    pripojit: async sit => (await funkce({ akce: 'pripojit', sit })).url,
    dokoncit: (stav, code) => funkce({ akce: 'dokoncit', stav, code }),
    odpojit: sit => funkce({ akce: 'odpojit', sit }),
    statistiky: () => funkce({ akce: 'statistiky' })
  };
}
const this_uid = async sb => (await sb.auth.getSession()).data.session.user.id;

// ---------- ukázka ----------
function ukazka() {
  const obr = (a, b, tvar) => {
    const c = document.createElement('canvas'); c.width = 180; c.height = 320; const x = c.getContext('2d');
    x.fillStyle = a; x.fillRect(0, 0, 180, 320); x.fillStyle = b; x.strokeStyle = b; x.lineWidth = 10;
    if (tvar === 'slunce') { x.beginPath(); x.arc(90, 190, 46, 0, 7); x.fill(); x.fillRect(0, 236, 180, 84); }
    if (tvar === 'hory') { x.beginPath(); x.moveTo(0, 260); x.lineTo(60, 130); x.lineTo(100, 210); x.lineTo(130, 160); x.lineTo(180, 260); x.lineTo(180, 320); x.lineTo(0, 320); x.fill(); }
    if (tvar === 'hrnek') { x.fillRect(50, 140, 68, 80); x.beginPath(); x.arc(118, 178, 20, -1.5, 1.5); x.stroke(); x.fillRect(30, 230, 112, 8); }
    if (tvar === 'cesta') { x.beginPath(); x.moveTo(78, 120); x.lineTo(102, 120); x.lineTo(170, 320); x.lineTo(10, 320); x.fill(); }
    if (tvar === 'okno') { x.strokeRect(40, 80, 100, 140); x.fillRect(85, 80, 10, 140); x.fillRect(40, 145, 100, 10); }
    return c.toDataURL('image/jpeg', .8);
  };
  const id = () => crypto.randomUUID(), soubory = new Map();
  const videa = [['Východ slunce, verze 1', '#23405a', '#f0a65a', 'slunce', 14.2, 31], ['Ranní káva', '#d9cbb5', '#5b3d2b', 'hrnek', 9.8, 18], ['Cesta do hor', '#9db7c4', '#2d4a45', 'hory', 21.5, 44], ['Večerní jízda', '#1f2433', '#8d8fa3', 'cesta', 17, 36], ['Okno a déšť', '#6f8791', '#dfe7e8', 'okno', 12.4, 22], ['Východ slunce, verze 2', '#4b3350', '#f4bf74', 'slunce', 13.1, 29]]
    .map(([n, a, b, t, d, mb]) => ({ id: id(), nazev: n, nahled: obr(a, b, t), delka: d, velikost: mb * 1048576, sirka: 1080, vyska: 1920, vytvoreno: new Date().toISOString() }));
  const den = (posun, h, m = 0) => { const d = new Date(); d.setDate(d.getDate() - (d.getDay() + 6) % 7 + posun); d.setHours(h, m, 0, 0); return d; };
  const post = (v, kdy, popisek, site, stav = 'naplanovano') => {
    const pid = id(), minuly = kdy && kdy < new Date();
    return { id: pid, video_id: videa[v].id, popisek, titulek: popisek.split('.')[0].slice(0, 100), kdy: kdy?.toISOString() || null, stav,
      cile: site.map(sit => ({ id: id(), post_id: pid, sit, stav: stav === 'koncept' || !minuly ? 'ceka' : sit === 'instagram' || sit === 'ig_story' ? 'hotovo' : sit === 'tiktok' ? 'dokonci' : 'ceka' })) };
  };
  const vse = ['instagram', 'ig_story', 'tiktok', 'youtube'];
  const posty = [
    post(0, den(0, 8), 'Stálo to za to vstávat. Východ slunce nad městem.', vse), post(1, den(1, 18), 'Nejdřív káva, pak všechno ostatní.', ['instagram', 'tiktok']),
    post(2, den(3, 18), 'Nahoru jsme šli tři hodiny. Dolů se nám nechtělo.', vse), post(3, den(4, 20, 30), 'Bez cíle, s dobrou hudbou.', ['instagram', 'youtube']),
    post(5, den(5, 9), 'Druhý pokus o východ slunce.', vse, 'koncept')];
  let kanaly = [{ sit: 'instagram', jmeno: 'ukazkovy.ucet', rezim: 'auto' }, { sit: 'tiktok', jmeno: 'ukazkovy.ucet', rezim: 'auto' }];
  const kopie = x => structuredClone(x);
  const najdi = i => posty.flatMap(p => p.cile).find(c => c.id === i);
  return {
    uzivatel: async () => ({ email: 'ukázka' }), prihlas: async () => {}, odhlas: async () => { location.search = ''; },
    nacti: async () => kopie({ videa, posty, kanaly }),
    async nahraj(f, meta, postup) { for (let i = 1; i <= 10; i++) { await new Promise(r => setTimeout(r, 40)); postup(i / 10); } const v = { id: id(), velikost: f.size, vytvoreno: new Date().toISOString(), ...meta }; soubory.set(v.id, URL.createObjectURL(f)); videa.unshift(v); return kopie(v); },
    async smazVideo(v) { videa.splice(videa.findIndex(x => x.id === v.id), 1); },
    async adresa(v) { return soubory.get(v.id) || null; },
    async ulozPost(p) {
      let q = posty.find(x => x.id === p.id); if (!q) posty.push(q = { id: id(), cile: [] });
      Object.assign(q, { video_id: p.video_id, popisek: p.popisek, titulek: p.titulek, kdy: p.kdy, stav: p.stav, cile: p.site.map(sit => ({ id: id(), post_id: q.id, sit, stav: 'ceka' })) }); return q.id;
    },
    async smazPost(i) { posty.splice(posty.findIndex(p => p.id === i), 1); },
    async zmenCil(i, z) { Object.assign(najdi(i), z); },
    async rezim(sit, rezim) { kanaly.find(k => k.sit === sit).rezim = rezim; },
    pripraveno: async () => ({ instagram: true, tiktok: true, youtube: false }),
    async pripojit() { throw new Error('V ukázce se účty nepřipojují.'); }, dokoncit: async () => {},
    async statistiky() {
      const cisla = (i, z, l, k, s, sek, pres) => ({ id: id(), druh: 'Video', nazev: posty[i].popisek, kdy: den(-1 - i, 18).toISOString(), url: null, nahled: videa[posty[i].video_id === videa[0].id ? 0 : i].nahled, zhlednuti: z, dosah: null, lajky: l, komentare: k, sdileni: s, ulozeni: null, sekundy: sek, dokoukano: null, preskoceno: pres });
      return { nacteno: new Date().toISOString(), site: [
        { sit: 'instagram', sledujici: 214, chybi: null, videa: [cisla(0, 1840, 96, 7, 31, 6.2, 38), cisla(1, 412, 18, 1, 2, 3.1, 61)] },
        { sit: 'tiktok', sledujici: null, chybi: null, videa: [cisla(0, 2310, 120, 9, 14, null, null), cisla(1, 98, 2, 0, 0, null, null)] },
        { sit: 'youtube', sledujici: 57, chybi: 'Dobu sledování YouTube nepustil. Zapni v Google Cloudu YouTube Analytics API a připoj účet znovu.', videa: [cisla(0, 3120, 41, 3, null, null, null), cisla(3, 1105, 12, 0, null, null, null)] }] };
    },
    async odpojit(sit) { kanaly = kanaly.filter(k => k.sit !== sit); }
  };
}
export const data = UKAZKA ? ukazka() : cloud();
