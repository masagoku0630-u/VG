const MissionData = (() => {
  const key = 'vg.missions.v1';
  const base = new URL('.', document.currentScript.src);
  function validate(data) { if (!data || !Array.isArray(data.missions)) throw Error('ミッションJSONの形式が違います'); const ids = new Set(); for (const m of data.missions) { if (!m || typeof m.id !== 'string' || !m.id || typeof m.title !== 'string' || ids.has(m.id)) throw Error('ミッションのID・名前を確認してください'); ids.add(m.id); } return data; }
  // 毎回ファイルも確認し、ブラウザだけにある未書き出しのミッションも残す。
  async function load() {
    let published, local, fileError;
    try { const r = await fetch(new URL('missions.json', base).href, { cache: 'no-store' }); if (!r.ok) throw Error('missions.jsonを読み込めません'); published = validate(await r.json()); } catch (e) { fileError = e; }
    try { const raw = localStorage.getItem(key); if (raw) local = validate(JSON.parse(raw)); } catch (e) { if (!published) throw e; }
    if (!published && !local) throw fileError;
    const merged = new Map((published?.missions || []).map(m => [m.id, m]));
    for (const m of local?.missions || []) { const other = merged.get(m.id); if (!other || (Date.parse(m.updatedAt) || 0) >= (Date.parse(other.updatedAt) || 0)) merged.set(m.id, m); }
    return { version: 1, missions: [...merged.values()] };
  }
  function newId(data) { const used = new Set(data.missions.map(m => m.id)); let number = 1; while (used.has(String(number).padStart(2, '0'))) number++; return String(number).padStart(2, '0'); }
  async function cards() { const r = await CardCatalog.fetch(new URL('../VGカードリスト/cards_data.json', base).href, { cache: 'no-store' }); if (!r.ok) throw Error('カードデータを読み込めません'); const data = await r.json(); return CardCatalog.withLocal(Array.isArray(data) ? data : data.cards, 'VanguardCardDB'); }
  function save(data) {
    validate(data); let previous; try { previous = JSON.parse(localStorage.getItem(key) || 'null'); } catch { }
    const old = new Map((previous?.missions || []).map(m => [m.id, m]));
    for (const m of data.missions) { const before = old.get(m.id); if (!m.updatedAt || JSON.stringify(before) !== JSON.stringify(m)) m.updatedAt = new Date().toISOString(); }
    localStorage.setItem(key, JSON.stringify(data));
  }
  async function publish(data) {
    validate(data);
    return JsonPublisher.publish('VGミッションファイト/missions.json', disk => {
      const missions = JsonPublisher.merge(validate(disk).missions, data.missions, row => row.id);
      return validate({...disk, version: 1, missions});
    });
  }
  return { load, cards, save, publish, newId };
})();
