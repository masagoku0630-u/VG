const VGDeckStore = (() => {
  const key = "vanguard.savedDecks.v1";
  // 旧版は公開JSONのデッキを、別のデッキと一緒にブラウザへ保存することがあった。
  const formerlyPublic = new Set([
    "87136540-21ab-4b9f-9ce3-4578f348395f",
    "77921cbf-fd3f-45ce-a543-64be96a95e96",
    "7a0d6911-cb59-4f93-8012-af2ddc966ae6"
  ]);
  let fallback = [];
  function validate(data) {
    const map = value => value && typeof value === "object" && !Array.isArray(value);
    if (!Array.isArray(data) || data.some(d => !map(d) || typeof d.id !== "string" || !d.id || typeof d.name !== "string" || typeof d.nation !== "string" || typeof d.updatedAt !== "string" || !Number.isFinite(Date.parse(d.updatedAt)) || !map(d.ride) || !map(d.main) || !map(d.g) || Object.values(d.ride).some(v => typeof v !== "string") || [d.main,d.g].some(m => Object.values(m).some(q => !Number.isInteger(q) || q < 1)))) throw new Error("ヴァンガードのデッキJSONではありません。");
    if (new Set(data.map(d=>d.id)).size !== data.length) throw new Error("デッキIDが重複しています。");
    return data;
  }
  function merge(a,b) {
    const result = new Map(a.map(d=>[d.id,d]));
    for (const incoming of b) {
      const existing = result.get(incoming.id);
      const latest = existing && Date.parse(existing.updatedAt) > Date.parse(incoming.updatedAt) ? existing : incoming;
      const locallySaved = existing?.savedLocally === true || incoming.savedLocally === true;
      result.set(incoming.id, locallySaved ? {...latest, savedLocally:true} : latest);
    }
    return [...result.values()];
  }
  function readStored() {
    let raw;
    try { raw = localStorage.getItem(key); } catch { /* IndexedDB を使うブラウザ */ }
    return merge(fallback, validate(JSON.parse(raw || "[]")));
  }
  function read() {
    return structuredClone(readStored().filter(deck => !formerlyPublic.has(deck.id) || deck.savedLocally === true));
  }
  async function load() {
    fallback = validate((await BrowserData.fallback(key)) || []);
    return read();
  }
  async function update(change) {
    const write = async () => {
      fallback = validate((await BrowserData.fallback(key)) || []);
      const {all, result} = change(readStored());
      await BrowserData.save(key, validate(all));
      fallback = all;
      return result;
    };
    return navigator.locks ? navigator.locks.request(key, write) : write();
  }
  function save(deck) {
    return update(all => {
      const now = new Date().toISOString();
      const existing = all.find(d => d.id === deck.id);
      const previous = existing || deck;
      // 既存データで分かる作成・最終保存日時も引き継ぐ。
      const savedAtHistory = [...new Set([
        ...(Array.isArray(previous.savedAtHistory) ? previous.savedAtHistory : []),
        previous.createdAt, previous.updatedAt, now,
      ].filter(value => typeof value === "string" && Number.isFinite(Date.parse(value))))]
        .sort((a, b) => Date.parse(a) - Date.parse(b));
      const id = deck.id || (crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)),
        byte => byte.toString(16).padStart(2, '0')).join(''));
      // 作成日は再編集で更新しない。旧データの不明な作成日は推測しない。
      const saved = {...deck, id, updatedAt:now, savedLocally:true,
        createdAt: existing ? (existing.createdAt || null) : (deck.createdAt || (deck.id ? null : now)),
        savedAtHistory};
      const index = all.findIndex(d=>d.id===saved.id);
      if (index < 0) all.push(saved);
      else all[index] = saved;
      return {all, result:{deck:structuredClone(saved), message:"このブラウザにデッキを保存しました。"}};
    });
  }
  async function importFile(file) {
    const incoming = validate(JSON.parse((await file.text()).replace(/^\uFEFF/, '')))
      .map(deck => ({...deck, savedLocally:true}));
    return update(decks => {
      const all = merge(decks, incoming);
      return {all, result: all};
    });
  }
  return {read,load,save,importFile};
})();

