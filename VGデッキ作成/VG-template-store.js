/* 配布JSON＋このブラウザで登録したテンプレート。カード画像は保存しない。 */
const VGTemplateStore = (() => {
  const publishedRows = new Map();
  const base = new URL('.', document.currentScript.src), files = { trial: 'VG-trial-decks.json', trigger: 'VG-trigger-sets.json' };
  const field = type => type === 'trial' ? 'decks' : 'sets', key = type => 'vanguard.templates.' + type + '.v1';
  function validate(type, data) {
    const rows = data?.[field(type)]; if (!Array.isArray(rows)) throw Error('JSONの形式を確認してください'); const ids = new Set();
    for (const r of rows) {
      const id = type === 'trial' ? r.id : r.name; if (typeof id !== 'string' || !id.trim() || ids.has(id)) throw Error('名前・IDが空か重複しています'); ids.add(id);
      const lists = type === 'trial' ? [Object.entries(r.main || {}).map(([cardNumber, quantity]) => ({ cardNumber, quantity })), Object.entries(r.g || {}).map(([cardNumber, quantity]) => ({ cardNumber, quantity }))] : Object.values(r.cardsByNation || {});
      if (type === 'trial' && (!r.name || !r.regulation || !r.ride || Object.values(r.ride).some(id => typeof id !== 'string'))) throw Error('デッキ名・レギュレーション・ライドラインを確認してください');
      if (type === 'trigger' && (!r.cardsByNation || typeof r.cardsByNation !== 'object')) throw Error('国家別の設定がありません');
      for (const entries of lists) if (!Array.isArray(entries) || entries.some(e => !e || typeof e.cardNumber !== 'string' || !e.cardNumber.trim() || !Number.isInteger(e.quantity) || e.quantity < 1 || e.quantity > 100)) throw Error('カード番号・枚数を確認してください');
    }
    if (type !== 'trial') return rows;
    return rows.map(row => {
      const cover = CardCatalog.productImageReference(row.cover);
      return cover && cover !== row.cover ? {...row, cover} : row;
    });
  }
  function localData(type) {
    return JSON.parse(localStorage.getItem(key(type)) || JSON.stringify({ [field(type)]: [] }));
  }
  function hasTrialMain(deck) {
    return Object.keys(deck.main || {}).length > 0;
  }
  function isListedTrial(deck) {
    if (deck.draft === true || !hasTrialMain(deck)) return false;
    if (deck.published === true) return true;
    // 以前は完成した構成でも、表示チェックを入れずに保存すると非公開になっていた。
    const mainCount = Object.values(deck.main).reduce((total, count) => total + count, 0);
    return mainCount === VGDeckRules.mainTarget(deck, false)
      && (!VGDeckRules.isD(deck) || ['0', '1', '2', '3'].every(grade => deck.ride[grade]));
  }
  function trialDatabase(value) {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open('vanguard.templateStorage', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('templates');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        try {
          const tx = db.transaction('templates', value === undefined ? 'readonly' : 'readwrite');
          const store = tx.objectStore('templates');
          const operation = value === undefined ? store.get('trial') : store.put(value, 'trial');
          tx.oncomplete = () => { db.close(); resolve(operation.result); };
          tx.onabort = () => { db.close(); reject(tx.error); };
        } catch (error) { db.close(); reject(error); }
      };
    });
  }
  async function load(type) {
    const response = await fetch(new URL(files[type], base), { cache: 'no-store' });
    if (!response.ok) throw Error(files[type] + 'を読み込めません');
    const published = validate(type, await response.json());
    publishedRows.set(type, published);
    const saved = localData(type);
    const legacy = validate(type, saved);
    const stored = type === 'trial' ? await trialDatabase().catch(() => undefined) : undefined;
    const latest = stored ? validate(type, stored) : [];
    const map = new Map();
    for (const row of [...published, ...legacy, ...latest]) {
      const name = type === 'trial' && row.id.startsWith('DZ-SS22:') && typeof row.name === 'string'
        ? row.name.replace(/(「26人の先導者」)\s+\/\s+/, '$1 ') : row.name;
      map.set(type === 'trial' ? row.id : row.name, name === row.name ? row : {...row, name});
    }
    for (const name of saved.renamedNames || []) map.delete(name);
    return [...map.values()];
  }
  async function save(type, rows, renamed) {
    const list = field(type);
    const data = { version: 1, [list]: validate(type, {[list]: rows}) };
    if (type === 'trial') await trialDatabase(data);
    else {
      const renamedNames = new Set(localData(type).renamedNames || []);
      if (renamed) renamedNames.add(renamed);
      for (const row of rows) renamedNames.delete(row.name);
      localStorage.setItem(key(type), JSON.stringify({...data, renamedNames: [...renamedNames]}));
    }
  }
  async function publish(type, rows) {
    const list = field(type);
    const registered = validate(type, {[list]: rows});
    const rowKey = row => type === 'trial' ? row.id : row.name;
    const baseline = new Map((publishedRows.get(type) || []).map(row => [rowKey(row), JSON.stringify(row)]));
    const data = await JsonPublisher.publish('VGデッキ作成/' + files[type], disk => {
      const removed = new Set(type === 'trigger' ? localData(type).renamedNames || [] : []);
      const existing = validate(type, disk).filter(row => !removed.has(rowKey(row)));
      const changes = registered.filter(row => !(type === 'trial' && row.draft === true) &&
        baseline.get(rowKey(row)) !== JSON.stringify(row));
      const next = {...disk, version: 1, [list]: JsonPublisher.merge(existing, changes, rowKey)};
      validate(type, next);
      return next;
    });
    publishedRows.set(type, registered);
    return data;
  }
  return { load, save, publish, validate, field, hasTrialMain, isListedTrial };
})();
