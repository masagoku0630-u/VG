/* 通常の保存デッキとは別の保存先。書き出したJSONには全レシピを含める。 */
const VGRecipeStore = (() => {
  const key = 'vanguard.registeredRecipes.v1';
  const fileName = 'VG-registered-recipes.json';
  const sourceURL = new URL(fileName, document.currentScript.src).href;
  const seriesNames = Object.freeze([
    'overDress',
    'will+Dress Season1',
    'will+Dress Season2',
    'will+Dress Season3',
    'Divinez',
    'Divinez2',
    'Divinez デラックス編',
    'Divinez デラックス決勝編',
    'Divinez 幻真星戦編',
    'Divinez 運命星戦編'
  ].map(name => 'カードファイト!!ヴァンガード ' + name));
  const seriesOrder = new Map(seriesNames.map((name, index) => [name, index]));
  let published = [];
  let publishedIndex;
  let cardResetRevision = null;
  let deletedRecipeIds = new Set();
  let pending = [];
  let publishedMedia = {};
  let pendingMedia = {};
  let characterMedia = {};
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
  function mergeMedia(base, ...overrides) {
    const merged = Object.assign(Object.create(null), base);
    for (const source of overrides) {
      for (const [name, media] of Object.entries(source || {})) {
        if (!merged[name] || (media.updatedAt || '') > (merged[name].updatedAt || '')) merged[name] = media;
      }
    }
    return merged;
  }
  function youtubeVideo(source) {
    if (typeof source !== 'string' || !/^https?:\/\//i.test(source.trim())) return;
    let url;
    try { url = new URL(source.trim()); }
    catch { return; }
    if (url.username || url.password || url.port) return;
    const host = url.hostname;
    let id;
    if (host === 'youtu.be') {
      id = /^\/([\w-]{11})\/?$/.exec(url.pathname)?.[1];
    } else if (['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtube-nocookie.com', 'www.youtube-nocookie.com'].includes(host)) {
      id = url.pathname === '/watch' ? url.searchParams.get('v')
        : /^\/(?:embed|shorts|live)\/([\w-]{11})\/?$/.exec(url.pathname)?.[1];
    }
    if (!id || !/^[\w-]{11}$/.test(id)) return;
    return {
      watch: 'https://www.youtube.com/watch?v=' + id,
      embed: 'https://www.youtube-nocookie.com/embed/' + id
    };
  }
  async function persist(recipes, media = characterMedia) {
    // 公開JSONと同じ内容を重複保存しない。書き出すJSONには全件を含める。
    const base = new Map(published.map(r => [r.recipeId, JSON.stringify(r)]));
    pending = recipes.filter(r => JSON.stringify(r) !== base.get(r.recipeId));
    pendingMedia = Object.fromEntries(Object.entries(media).filter(([name, entry]) => entry !== publishedMedia[name]));
    characterMedia = media;
    const data = {cardResetRevision, recipes:pending, characterMedia:pendingMedia};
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
    if (data.deletedRecipeIds !== undefined && (!Array.isArray(data.deletedRecipeIds) ||
        data.deletedRecipeIds.some(id => typeof id !== 'string' || !id))) {
      throw new Error('再現デッキJSONの削除済みIDの形式が不正です。');
    }
    if (data.characterMedia !== undefined && (!data.characterMedia || Array.isArray(data.characterMedia) ||
        typeof data.characterMedia !== 'object' || Object.values(data.characterMedia).some(media =>
          !media || !Array.isArray(media.photos) || media.photos.some(photo => typeof photo !== 'string') ||
          !Array.isArray(media.videos) || media.videos.some(video => typeof video?.src !== 'string')))) {
      throw new Error('再現デッキJSONのキャラクター写真・動画の形式が不正です。');
    }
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
  function sortRecipes(recipes) {
    const byCharacter = new Map();
    for (const recipe of recipes) {
      const series = recipe.title.split(/(?=#[0-9０-９])/u, 1)[0].trim().replace(/\s+/gu, ' ')
        .replace(/^カードファイト!! ヴァンガード /, 'カードファイト!!ヴァンガード ');
      if (!byCharacter.has(recipe.character)) byCharacter.set(recipe.character, []);
      byCharacter.get(recipe.character).push({recipe, order:seriesOrder.get(series) ?? seriesNames.length});
    }
    return [...byCharacter.values()].flatMap(group => group.sort((a, b) => a.order - b.order).map(entry => entry.recipe));
  }
  function readLocal() {
    const local = JSON.parse(localStorage.getItem(key) || '{"recipes":[]}');
    validate(local);
    // 全消去前のブラウザ保存からカード構成が復活しないよう、一度だけ空にする。
    // レシピの名前・話数・写真・動画や、ここから再登録したカードは保持する。
    if (cardResetRevision && local.cardResetRevision !== cardResetRevision) {
      return {cardResetRevision, recipes:[]};
    }
    return local;
  }
  function read(local = readLocal()) {
    const recipes = merge(merge(published, local.recipes.map(currentEpisode)), pending);
    return sortRecipes(recipes.filter(recipe => !deletedRecipeIds.has(recipe.recipeId)));
  }
  async function load({fresh = true} = {}) {
    const response = await CardCatalog.fetch(sourceURL, fresh ? {cache:'no-store'} : undefined);
    if (!response.ok) throw new Error(fileName + 'を読み込めませんでした。');
    let data;
    try {
      data = await response.json();
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
      throw invalidJSON(fileName, error);
    }
    published = validate(data);
    publishedIndex = await response.index();
    cardResetRevision = data.cardResetRevision || null;
    deletedRecipeIds = new Set(data.deletedRecipeIds);
    publishedMedia = data.characterMedia || {};
    try {
      const fallback = await database('get');
      if (fallback && fallback.cardResetRevision === cardResetRevision) {
        pending = merge(validate(fallback).map(currentEpisode), pending);
        pendingMedia = mergeMedia(fallback.characterMedia, pendingMedia);
      }
    } catch (_) { /* IndexedDBが利用できない環境では従来の保存先を使う。 */ }
    const local = readLocal();
    characterMedia = mergeMedia(publishedMedia, local.characterMedia, pendingMedia);
    return read(local);
  }
  function hasCards(recipe) {
    return ['rideDeck','mainDeck','gDeck','gZone'].some(key => recipe[key]?.length)
      || ['ride','main','g'].some(key => Object.keys(recipe.editorDeck?.[key] || {}).length);
  }
  function invalidJSON(name, cause) {
    return new Error(`「${name}」のJSONが空か、内容が壊れています。正常なバックアップファイルを確認してください。`, {cause});
  }
  async function readFile(file) {
    const text = (await file.text()).replace(/^\uFEFF/, '');
    try {
      return JSON.parse(text);
    } catch (error) {
      throw invalidJSON(file.name || fileName, error);
    }
  }
  async function recover(fileData) {
    const imported = validate(fileData);
    const current = new Map((await load()).map(recipe => [recipe.recipeId, recipe]));
    let added = 0;
    for (const recipe of imported.map(currentEpisode)) {
      if (deletedRecipeIds.has(recipe.recipeId)) continue;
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
  function nextRecipeId(recipe, existing, deleted) {
    const characterRecipes = existing.filter(item => item.character === recipe.character);
    if (characterRecipes.some(item => item.title === recipe.title)) {
      throw new Error('同じキャラクター・題名のレシピが登録されています。「レシピ選択」から編集してください。');
    }
    const prefix = characterRecipes.map(item => /^(.*)-\d+$/.exec(item.recipeId)?.[1]).find(Boolean) || 'recipe';
    let number = 0;
    for (const id of [...existing.map(item => item.recipeId), ...deleted]) {
      const parts = /^(.*)-(\d+)$/.exec(id);
      if (parts?.[1] === prefix) number = Math.max(number, Number(parts[2]));
    }
    return prefix + '-' + String(number + 1).padStart(3, '0');
  }
  async function save(recipe, {create = false, gallery} = {}) {
    if (!publishedIndex) await load();
    const retryTarget = {};
    for (let attempt = 0; ; attempt++) {
      try {
        return await saveOnce(recipe, retryTarget, create, gallery);
      } catch (error) {
        if (!staleFile(error)) throw error;
        if (attempt === 0 && retryTarget.handle) continue;
        throw new Error('保存先の最新の状態を取得できませんでした。編集内容は画面に残っています。もう一度「登録する」を押して保存先を選び直してください。');
      }
    }
  }
  async function saveOnce(recipe, retryTarget, create, gallery) {
    let handle;
    if (typeof window.showSaveFilePicker === 'function') {
      handle = retryTarget.handle || await window.showSaveFilePicker({startIn:'downloads', suggestedName:fileName,
        types:[{description:'再現デッキJSON', accept:{'application/json':['.json']}}]});
      retryTarget.handle = handle;
    }
    const file = handle && await handle.getFile();
    let current;
    try {
      current = await load();
    } catch (error) {
      // 空の保存先には、登録画面を開いたときに検証したレシピから書き出せる。
      if (!file || file.size !== 0 || !(error.cause instanceof SyntaxError) || !publishedIndex) throw error;
      current = read();
    }
    let combined = current;
    let media = characterMedia;
    const deleted = new Set(deletedRecipeIds);
    if (file?.size) {
      const disk = await readFile(file);
      if (disk.format === 'card-catalog-parts-v1') {
        if (JSON.stringify(disk) !== JSON.stringify(publishedIndex)) {
          throw new Error('保存先の分割一覧が、登録画面で読み込んだものと異なります。書き出す先を選び直してください。');
        }
      } else {
        if ((disk.cardResetRevision || null) !== cardResetRevision) {
          throw new Error('保存先のJSONの版が異なります。登録画面と同じ版のファイルを選んでください。');
        }
        combined = merge(current, validate(disk).map(currentEpisode));
        media = mergeMedia(media, disk.characterMedia);
        for (const id of disk.deletedRecipeIds || []) deleted.add(id);
      }
    }
    combined = combined.filter(entry => !deleted.has(entry.recipeId));
    if (create) {
      const recipeId = nextRecipeId(recipe, combined, deleted);
      recipe = {...recipe, recipeId, editorDeck:{...recipe.editorDeck, id:recipeId}};
    } else if (deleted.has(recipe.recipeId)) {
      throw new Error('このレシピは削除されています。ページを再読み込みしてください。');
    }
    const byId = new Map(combined.map(entry => [entry.recipeId, entry]));
    byId.set(recipe.recipeId, recipe);
    const next = sortRecipes([...byId.values()]);
    if (gallery) media = {...media, [recipe.character]:{...gallery, updatedAt:new Date().toISOString()}};
    const data = {cardResetRevision, ...(deleted.size ? {deletedRecipeIds:[...deleted]} : {}), recipes:next};
    if (Object.keys(media).length) data.characterMedia = media;
    validate(data);
    const json = JSON.stringify(data, null, 2);
    if (handle) {
      const writer = await handle.createWritable();
      try { await writer.write(json); await writer.close(); }
      catch (error) { await writer.abort().catch(()=>{}); throw error; }
    } else {
      const url = URL.createObjectURL(new Blob([json], {type:'application/json'}));
      const a = document.createElement('a'); a.href = url; a.download = fileName;
      document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    deletedRecipeIds = deleted;
    await persist(next, media);
    return {recipe, recipes:next, count:next.filter(hasCards).length};
  }
  return {seriesNames, sortRecipes, load, read, readFile, save, merge, validate, recover, youtubeVideo,
    mediaFor: name => Object.hasOwn(characterMedia, name) ? characterMedia[name] : undefined,
    get persistenceWarning() { return persistenceWarning; }};
})();
if (typeof module !== 'undefined') module.exports = VGRecipeStore;
