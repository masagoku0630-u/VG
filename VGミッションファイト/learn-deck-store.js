// V・Pの「ゲームで覚える」専用。カード画像や効果は共通のカードJSONを参照する。
const LearnDeckStore = (() => {
  const source = new URL('learn-decks.json', document.currentScript.src);
  const key = 'vanguard.learnDecks.v1';
  let bundled = [];
  let bundledCharacters = [];
  let localCharacters = [];

  const regulations = Object.freeze(['Vスタンダード', 'Pスタンダード']);
  const supports = regulation => regulations.includes(regulation);

  function validate(decks) {
    const counts = value => value && typeof value === 'object' && !Array.isArray(value)
      && Object.values(value).every(n => Number.isInteger(n) && n > 0);
    if (!Array.isArray(decks) || decks.some(deck => !deck?.id || typeof deck.id !== 'string'
      || !supports(deck.regulation) || typeof deck.name !== 'string' || !deck.name.trim()
      || typeof deck.clan !== 'string' || !deck.clan.trim() || !counts(deck.main) || !counts(deck.g)
      || (deck.characterId !== undefined && typeof deck.characterId !== 'string')
      || Object.keys(deck.ride || {}).length) || new Set(decks.map(deck => deck.id)).size !== decks.length) {
      throw Error('V・Pスタンダードの練習用デッキJSONを確認してください。');
    }
    return decks;
  }

  function localDecks() { return validate(JSON.parse(localStorage.getItem(key) || '[]')); }

  function read() {
    return [...new Map([...bundled, ...localDecks()].map(deck => [deck.id, deck])).values()];
  }

  function validateCharacter(character) {
    const invalid = () => Error('キャラクターの名前・画像・セリフを確認してください。');
    if (typeof character?.id !== 'string' || !character.id || typeof character.name !== 'string' || !character.name.trim()) {
      throw invalid();
    }
    let { profiles } = character;
    if (profiles === undefined) {
      // 旧形式の設定を各レギュレーションの初期値にする。以降はそれぞれ独立して編集する。
      const legacy = { image: character.image, dialogue: character.dialogue };
      profiles = Object.fromEntries(regulations.map(regulation => [regulation, structuredClone(legacy)]));
    }
    if (!profiles || typeof profiles !== 'object' || Array.isArray(profiles)) throw invalid();
    for (const [regulation, profile] of Object.entries(profiles)) {
      if (!supports(regulation) || typeof profile?.image !== 'string'
        || (profile.image && !/^data:image\/(?:webp|png|jpeg);base64,[a-z\d+/]+=*$/i.test(profile.image))
        || !profile.dialogue || typeof profile.dialogue !== 'object' || Array.isArray(profile.dialogue)
        || Object.values(profile.dialogue).some(lines => !Array.isArray(lines) || lines.some(line => typeof line !== 'string'))) {
        throw invalid();
      }
    }
    return { id: character.id, name: character.name, profiles };
  }

  // 画像を含むため、キャラクターの保存にはIndexedDBを使う。
  async function characterStorage(character) {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('vanguard.learnCharacters', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('characters', { keyPath: 'id' });
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction('characters', character ? 'readwrite' : 'readonly');
        const store = tx.objectStore('characters');
        const request = character ? store.put(character) : store.getAll();
        tx.oncomplete = () => resolve(request.result);
        tx.onabort = () => reject(tx.error || request.error || Error('キャラクターを保存できませんでした。'));
      });
    } finally {
      db.close();
    }
  }

  function characters() {
    return [...new Map([...bundledCharacters, ...localCharacters].map(character => [character.id, character])).values()];
  }

  async function saveCharacter(character) {
    const saved = validateCharacter({ ...character, id: character.id || crypto.randomUUID() });
    await characterStorage(saved);
    localCharacters = [...localCharacters.filter(item => item.id !== saved.id), saved];
    return saved;
  }

  async function load() {
    const response = await fetch(source, { cache: 'no-store' });
    if (!response.ok) throw Error('練習用デッキJSONを読み込めませんでした。');
    const data = await response.json();
    bundled = validate(Array.isArray(data) ? data : data?.decks);
    bundledCharacters = (data?.characters || []).map(validateCharacter);
    localCharacters = (await characterStorage().catch(() => [])).map(validateCharacter);
    return read();
  }

  function save(deck) {
    const saved = { ...deck, id: deck.id || crypto.randomUUID(), ride: {} };
    const local = new Map(localDecks().map(item => [item.id, item]));
    local.set(saved.id, saved);
    localStorage.setItem(key, JSON.stringify(validate([...local.values()])));
    return { deck: saved, message: '練習用デッキを登録しました。' };
  }

  async function publish() {
    return JsonPublisher.publish('VGミッションファイト/learn-decks.json', disk => {
      const data = Array.isArray(disk) ? {decks: disk} : disk;
      const decks = JsonPublisher.merge(validate(data?.decks), localDecks(), row => row.id);
      const roster = JsonPublisher.merge((data.characters || []).map(validateCharacter), localCharacters, row => row.id);
      return {...data, decks: validate(decks), characters: roster};
    });
  }

  return { regulations, supports, load, read, save, publish, characters, saveCharacter };
})();
