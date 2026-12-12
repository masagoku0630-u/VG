const VGDeckStore = (() => {
  const key = "vanguard.savedDecks.v1", fileName = "VG-decks_data.json";
  let bundled = [], fallback = [];
  function validate(data) {
    const map = value => value && typeof value === "object" && !Array.isArray(value);
    if (!Array.isArray(data) || data.some(d => !map(d) || typeof d.id !== "string" || !d.id || typeof d.name !== "string" || typeof d.nation !== "string" || typeof d.updatedAt !== "string" || !Number.isFinite(Date.parse(d.updatedAt)) || !map(d.ride) || !map(d.main) || !map(d.g) || Object.values(d.ride).some(v => typeof v !== "string") || [d.main,d.g].some(m => Object.values(m).some(q => !Number.isInteger(q) || q < 1)))) throw new Error("ヴァンガードのデッキJSONではありません。");
    if (new Set(data.map(d=>d.id)).size !== data.length) throw new Error("デッキIDが重複しています。");
    return data;
  }
  function merge(a,b) {
    const result = new Map(a.map(d=>[d.id,d]));
    for (const d of b) if (!result.has(d.id) || Date.parse(d.updatedAt) > Date.parse(result.get(d.id).updatedAt)) result.set(d.id,d);
    return [...result.values()];
  }
  function read() { return structuredClone(merge(merge(bundled, fallback), validate(JSON.parse(localStorage.getItem(key) || "[]")))); }
  async function load() {
    const response = await fetch(fileName, { cache: "no-store" });
    if (!response.ok) throw new Error(fileName + "を読み込めませんでした。");
    bundled = validate(await response.json());
    fallback = validate((await BrowserData.fallback(key)) || []);
    return read();
  }
  async function publish(data) {
    return JsonPublisher.publish("VGデッキ作成/" + fileName, disk => validate(merge(validate(disk), validate(data))));
  }
  async function save(deck) {
    const all = read(), now = new Date().toISOString();
    const existing = all.find(d => d.id === deck.id);
    const previous = existing || deck;
    // 日時だけの保存履歴。既存データで分かる作成・最終保存日時も引き継ぐ。
    const savedAtHistory = [...new Set([
      ...(Array.isArray(previous.savedAtHistory) ? previous.savedAtHistory : []),
      previous.createdAt, previous.updatedAt, now,
    ].filter(value => typeof value === "string" && Number.isFinite(Date.parse(value))))]
      .sort((a, b) => Date.parse(a) - Date.parse(b));
    // 作成日は再編集で更新しない。旧データの不明な作成日は推測しない。
    const saved = {...deck,id:deck.id || crypto.randomUUID(),updatedAt:now,
      createdAt: existing ? (existing.createdAt || null) : (deck.createdAt || (deck.id ? null : now)),
      savedAtHistory};
    const index = all.findIndex(d=>d.id===saved.id);
    if(index<0) all.push(saved); else all[index]=saved;
    const updatePublic = await JsonPublisher.useProjectFolder();
    const published = updatePublic ? await publish(all) : all;
    const message = updatePublic ? "公開用JSONを上書き保存しました。" : "このブラウザにデッキを保存しました。";
    // JSONへの書き出し完了後、同じブラウザでの画面移動用に控えを残す。
    if (updatePublic) bundled=published;
    try {
      await BrowserData.save(key,published);
      fallback = published;
    }
    catch (error) {
      if (!updatePublic) throw error;
      return {deck:structuredClone(saved),message:message+" ブラウザの控えは更新できませんでした。トップでJSONを読み込んでください。"};
    }
    return {deck:structuredClone(saved),message};
  }
  async function importFile(file) {
    const incoming=validate(JSON.parse(await file.text()));
    const all=merge(read(),incoming);
    await BrowserData.save(key,all); bundled=all;
    return all;
  }
  return {read,load,save,importFile,exportJson:()=>publish(read())};
})();

