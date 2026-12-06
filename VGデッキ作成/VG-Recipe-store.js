/* 通常の保存デッキとは別の保存先。書き出したJSONには全レシピを含める。 */
const VGRecipeStore = (() => {
  const key = 'vanguard.registeredRecipes.v1';
  const fileName = 'VG-registered-recipes.json';
  const sourceURL = new URL(fileName, document.currentScript.src).href;
  let published = [];
  let publishedIndex;
  let cardResetRevision = null;
  let pending = [];
  let persistenceWarning = '';
  // localStorage が満杯でも、再読み込み後に編集を続けられる保存先。
  function database(action, value) {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open('vanguard.recipeStorage', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('data');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction('data', action === 'get' ? 'readonly' : 'readwrite');
        const store = tx.objectStore('data');
        const operation = action === 'get' ? store.get(key) : store.put(value, key);
        tx.oncomplete = () => { db.close(); resolve(operation.result); };
        tx.onabort = tx.onerror = () => { db.close(); reject(tx.error); };
      };
    });
  }
  async function persist(recipes) {
    // 公開JSONと同じ内容を重複保存しない。書き出すJSONには全件を含める。
    const base = new Map(published.map(r => [r.recipeId, JSON.stringify(r)]));
    pending = recipes.filter(r => JSON.stringify(r) !== base.get(r.recipeId));
    const data = {cardResetRevision, recipes:pending};
    persistenceWarning = '';
    try {
      localStorage.setItem(key, JSON.stringify(data));
    } catch (error) {
      try { await database('put', data); }
      catch (_) {
        persistenceWarning = 'ブラウザ内には保存できませんでした。書き出したJSONを保管し、再読み込み前に既存のJSONへ反映してください。';
      }
    }
  }
  function validate(data) {
    if (!data || !Array.isArray(data.recipes)) throw new Error('再現デッキJSONの形式が不正です。');
    const ids = new Set();
    for (const r of data.recipes) {
      if (!r || typeof r.recipeId !== 'string' || !r.recipeId || ids.has(r.recipeId)
        || typeof r.character !== 'string' || !r.character.trim() || typeof r.title !== 'string' || !r.title.trim()
        || ['rideDeck','mainDeck','gDeck'].some(k => r[k] !== undefined && (!Array.isArray(r[k]) || r[k].some(e => !e || typeof e.cardNumber !== 'string' || !e.cardNumber || !Number.isInteger(e.quantity ?? 1) || (e.quantity ?? 1) < 1)))) throw new Error('再現デッキの名前・ID・カード枚数を確認してください。');
      ids.add(r.recipeId);
    }
    return data.recipes;
  }
  // 採番変更前のブラウザ保存・バックアップも元の話数に対応させる。
  function currentEpisode(recipe) {
    const formatTitle = title => title.replace(/(#\d+)[ \t　]*(?=[^\d\s/#])/g, '$1 ');
    recipe = {...recipe, title:formatTitle(recipe.title)};
    if (recipe.episodes) recipe.episodes = recipe.episodes.map(e => e.title ? {...e, title:formatTitle(e.title)} : e);
    if (recipe.editorDeck?.name) recipe.editorDeck = {...recipe.editorDeck, name:formatTitle(recipe.editorDeck.name)};
    if (recipe.character !== '伊勢木マサノリ') return recipe;
    const match = published.find(r => r.character === recipe.character && r.title === recipe.title);
    if (!match || match.recipeId === recipe.recipeId) return recipe;
    const updated = {...recipe, recipeId:match.recipeId};
    if (recipe.editorDeck) updated.editorDeck = {...recipe.editorDeck, id:match.recipeId};
    return updated;
  }
  function merge(base, overrides) {
    const map = new Map(base.map(r => [r.recipeId, r]));
    for (const r of overrides) {
      const previous = map.get(r.recipeId);
      if (!previous || !previous.updatedAt || (r.updatedAt && r.updatedAt >= previous.updatedAt)) map.set(r.recipeId, r);
    }
    return [...map.values()];
  }
  function read() {
    let local = JSON.parse(localStorage.getItem(key) || '{"recipes":[]}');
    validate(local);
    // 全消去前のブラウザ保存からカード構成が復活しないよう、一度だけ空にする。
    // レシピの名前・話数・写真・動画や、ここから再登録したカードは保持する。
    if (cardResetRevision && local.cardResetRevision !== cardResetRevision) {
      local = {cardResetRevision, recipes:[]};
    }
    return merge(merge(published, local.recipes.map(currentEpisode)), pending);
  }
  async function load() {
    const response = await CardCatalog.fetch(sourceURL, {cache:'no-store'});
    if (!response.ok) throw new Error(fileName + 'を読み込めませんでした。');
    const data = await response.json();
    published = validate(data);
    publishedIndex = await response.index();
    cardResetRevision = data.cardResetRevision || null;
    try {
      const fallback = await database('get');
      if (fallback && fallback.cardResetRevision === cardResetRevision) {
        pending = merge(validate(fallback).map(currentEpisode), pending);
      }
    } catch (_) { /* IndexedDBが利用できない環境では従来の保存先を使う。 */ }
    return read();
  }
  function hasCards(recipe) {
    return ['rideDeck','mainDeck','gDeck','gZone'].some(key => recipe[key]?.length)
      || ['ride','main','g'].some(key => Object.keys(recipe.editorDeck?.[key] || {}).length);
  }
  async function recover(fileData) {
    const imported = validate(fileData);
    const current = new Map((await load()).map(recipe => [recipe.recipeId, recipe]));
    let added = 0;
    for (const recipe of imported.map(currentEpisode)) {
      const existing = current.get(recipe.recipeId);
      if (hasCards(recipe) && (!existing || !hasCards(existing))) {
        current.set(recipe.recipeId, {...recipe, updatedAt:new Date().toISOString()});
        added++;
      }
    }
    if (added) await persist([...current.values()]);
    return added;
  }
  function staleFile(error) {
    return ['InvalidStateError','NotReadableError','NotFoundError'].includes(error?.name)
      || /state had changed since it was read from disk/i.test(error?.message || '');
  }
  async function save(recipe) {
    const retryTarget = {};
    for (let attempt = 0; ; attempt++) {
      try {
        const count = await saveOnce(recipe, retryTarget);
        return count;
      } catch (error) {
        if (!staleFile(error)) throw error;
        if (attempt === 0 && retryTarget.handle) continue;
        throw new Error('保存先の最新の状態を取得できませんでした。編集内容は画面に残っています。もう一度「登録する」を押して保存先を選び直してください。');
      }
    }
  }
  async function saveOnce(recipe, retryTarget) {
    let handle;
    if (typeof window.showSaveFilePicker === 'function') {
      handle = retryTarget.handle || await window.showSaveFilePicker({startIn:'downloads', suggestedName:fileName,
        types:[{description:'再現デッキJSON', accept:{'application/json':['.json']}}]});
      retryTarget.handle = handle;
    }
    const current = await load();
    let combined = current;
    if (handle) {
      const file = await handle.getFile();
      if (file.size) {
        const disk = JSON.parse(await file.text());
        if (disk.format === 'card-catalog-parts-v1') {
          if (JSON.stringify(disk) !== JSON.stringify(publishedIndex)) {
            throw new Error('保存先の分割一覧が、登録画面で読み込んだものと異なります。書き出す先を選び直してください。');
          }
        } else {
          if ((disk.cardResetRevision || null) !== cardResetRevision) {
            throw new Error('保存先のJSONの版が異なります。登録画面と同じ版のファイルを選んでください。');
          }
          combined = merge(current, validate(disk).map(currentEpisode));
        }
      }
    }
    const byId = new Map(combined.map(entry => [entry.recipeId, entry]));
    byId.set(recipe.recipeId, recipe);
    const next = [...byId.values()];
    const json = JSON.stringify({cardResetRevision, recipes:validate({recipes:next})}, null, 2);
    if (handle) {
      const writer = await handle.createWritable();
      try { await writer.write(json); await writer.close(); }
      catch (error) { await writer.abort().catch(()=>{}); throw error; }
    } else {
      const url = URL.createObjectURL(new Blob([json], {type:'application/json'}));
      const a = document.createElement('a'); a.href = url; a.download = fileName;
      document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    await persist(next);
    return next.filter(hasCards).length;
  }
  return {load, read, save, merge, validate, recover, get persistenceWarning() { return persistenceWarning; }};
})();
if (typeof module !== 'undefined') module.exports = VGRecipeStore;
