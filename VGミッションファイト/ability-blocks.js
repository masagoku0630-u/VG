const AbilityBlocks = (() => {
  const filename = 'ability-blocks.json';
  const path = 'VGミッションファイト/' + filename;
  const storageKey = 'vanguard.abilityBlocks.v1';
  const normalizeSource = text => text.replace(/\r\n?/g, '\n').trim();
  const standard = /^【[自起永]】(?![ \t]*(?:能力|効果|を|の|は))/u;
  const namedAbility = /^(?:【[^】\n]+】|≪[^≫\n]+≫|《[^》\n]+》)[ \t]*(?:[-‐‑–—―－:：]|$)/u;
  const dress = /^(?:x[- ]?overDress|overDress)\b(?:[ \t]*[-‐‑–—―－:：]|$)/iu;
  const prefixedAbility = /^【[^】]+】[ \t]*[-‐‑–—―－][ \t]*【[自起永]】/u;
  const bareAbility = /^(?:ディヴァインスキル|ファントムスキル|フレンド|過充填|稼働|抜錨)[ \t]*[-‐‑–—―－][ \t]*【[自起永]】/u;
  const inlineEffect = /^(?:【(?:コスト|ソウルチャージ|カウンターチャージ|エネルギーチャージ)】)/u;
  const closingMarks = new Map([['「', '」'], ['『', '』'], ['（', '）'], ['(', ')']]);
  let published = [];
  let drafts = [];
  const draftStorage = (operation, write = false) =>
    BrowserData.request('vanguard.abilityBlocks', 'blocks', operation, { write, keyPath: 'text' });

  function split(effect = '') {
    const source = normalizeSource(String(effect || ''));
    const blocks = [], closers = [];
    let start = 0;
    const finish = index => {
      const text = source.slice(start, index).trim();
      if (text) blocks.push(text);
      start = index;
    };
    for (let index = 0; index < source.length; index++) {
      const char = source[index];
      if (!closers.length && /[【≪《oOxXデフ過稼抜]/u.test(char)) {
        const before = source.slice(Math.max(start, source.lastIndexOf('\n', index - 1) + 1), index);
        const lineStart = !before.trim();
        if (lineStart || /[。)）][ \t]*$/u.test(before)) {
          const newline = source.indexOf('\n', index);
          const after = source.slice(index, newline < 0 ? source.length : newline);
          if (standard.test(after) || prefixedAbility.test(after) || bareAbility.test(after) || dress.test(after) ||
            (lineStart && namedAbility.test(after) && !inlineEffect.test(after))) finish(index);
        }
      }
      if (closingMarks.has(char)) closers.push(closingMarks.get(char));
      else if (char === closers.at(-1)) closers.pop();
      if (!closers.length && char === '\n') {
        const following = source.slice(index + 1);
        if (/^[ \t]*\n/u.test(following) && !/^[・●]/u.test(following.trimStart())) finish(index);
      }
    }
    finish(source.length);
    return blocks;
  }

  function validate(rows, allowDeleted = false) {
    if (!Array.isArray(rows)) throw Error('能力ブロックの一覧を読み込めません。');
    const keys = new Set();
    return rows.map(row => {
      const { text, notes, execution, deleted, ai, timing, clarifications } = row || {};
      if (typeof text !== 'string' || !text || text !== normalizeSource(text) || keys.has(text)) {
        throw Error('能力ブロックの原文が空か、重複しています。');
      }
      keys.add(text);
      if (allowDeleted && deleted === true) return { text, deleted };
      if (timing && (typeof timing.phrase !== 'string' || !timing.phrase.trim() || typeof timing.canonical !== 'string' || !timing.canonical.trim())) {
        throw Error('発動タイミングの登録内容を確認してください。');
      }
      if (clarifications !== undefined && (!Array.isArray(clarifications) || clarifications.some(item =>
        typeof item?.fragment !== 'string' || !item.fragment.trim() || typeof item.explanation !== 'string' || !item.explanation.trim()))) {
        throw Error('未対応箇所の補足内容を確認してください。');
      }
      if (typeof notes !== 'string' || (!notes.trim() && !timing && !clarifications?.length) || typeof execution !== 'string') {
        throw Error('能力ブロックの処理内容を確認してください。');
      }
      const registration = { text, notes: notes.trim(), execution: execution.trim() };
      if (ai === true && registration.execution) registration.ai = true;
      if (timing) registration.timing = { phrase: timing.phrase.trim(), canonical: timing.canonical.trim() };
      if (clarifications?.length) {
        registration.clarifications = clarifications.map(({ fragment, explanation }) => ({ fragment: fragment.trim(), explanation: explanation.trim() }));
        if (new Set(registration.clarifications.map(item => item.fragment)).size !== registration.clarifications.length) throw Error('同じ箇所の補足が重複しています。');
      }
      return registration;
    });
  }

  async function migrateLocal() {
    const raw = localStorage.getItem(storageKey);
    if (raw === null) return;
    const legacy = validate(JSON.parse(raw), true);
    if (legacy.length) {
      await draftStorage(store => {
        const request = store.getAllKeys();
        request.onsuccess = () => {
          if (localStorage.getItem(storageKey) !== raw) return;
          const stored = new Set(request.result);
          for (const row of legacy) {
            if (!stored.has(row.text)) store.put(row);
          }
        };
        return request;
      }, true);
    }
    // 移行が完了したデータだけを旧ストレージから削除する。
    if (localStorage.getItem(storageKey) === raw) localStorage.removeItem(storageKey);
  }

  function index(rows, changes) {
    const entries = new Map(rows.map(row => [row.text, row]));
    for (const row of changes) {
      if (row.deleted) entries.delete(row.text);
      else entries.set(row.text, row);
    }
    return entries;
  }

  async function loadPublished(url) {
    const response = await fetch(url, { cache: 'no-cache' });
    if (!response.ok) throw Error('公開済みの能力ブロックを読み込めません。');
    published = validate(await response.json());
  }

  async function load(url = filename) {
    const results = await Promise.allSettled([loadPublished(url), refreshLocal()]);
    const failure = results.find(result => result.status === 'rejected');
    if (failure) throw failure.reason;
  }

  function snapshot() {
    return index(published, drafts);
  }

  async function writeLocal(write) {
    const locks = globalThis.navigator?.locks;
    return locks ? locks.request(storageKey, write) : write();
  }

  async function refreshLocal() {
    await writeLocal(async () => {
      await migrateLocal();
      drafts = validate(await draftStorage(store => store.getAll()), true);
    });
  }

  async function update(rows) {
    const updates = validate(rows, true);
    await writeLocal(async () => {
      await migrateLocal();
      drafts = validate(await draftStorage(store => {
        for (const row of updates) store.put(row);
        return store.getAll();
      }, true), true);
    });
  }

  // AIの変換中に別のタブで再編集・削除された登録を上書きしない。
  async function updateIfCurrent(row, expected) {
    const [next] = validate([row]);
    let changed = false;
    await writeLocal(async () => {
      await migrateLocal();
      await draftStorage(store => {
        const request = store.get(next.text);
        request.onsuccess = () => {
          if (JSON.stringify(request.result) !== JSON.stringify(expected)) return;
          store.put(next);
          changed = true;
        };
        return request;
      }, true);
      drafts = validate(await draftStorage(store => store.getAll()), true);
    });
    return changed;
  }

  async function approveAIExecution(text, execution, expected) {
    let saved = false;
    await writeLocal(async () => {
      await migrateLocal();
      await draftStorage(store => {
        const request = store.get(text);
        request.onsuccess = () => {
          const draft = request.result;
          if (draft?.deleted) return;
          const current = draft || published.find(row => row.text === text);
          if (current?.ai && current.execution === execution) {
            saved = true;
            return;
          }
          if (JSON.stringify(current) !== JSON.stringify(expected)) return;
          const [next] = validate([{...current, text, notes:current?.notes || execution, execution, ai:true}]);
          store.put(next);
          saved = true;
        };
        return request;
      }, true);
      drafts = validate(await draftStorage(store => store.getAll()), true);
    });
    return saved;
  }

  async function publish() {
    await refreshLocal();
    const changes = drafts;
    const saved = await JsonPublisher.publish(path, current => [...index(validate(current), changes).values()]);
    published = saved;
    // 保存中に別のタブで編集された下書きは次の公開に残す。
    const sent = new Map(changes.map(row => [row.text, JSON.stringify(row)]));
    await writeLocal(async () => {
      await migrateLocal();
      await draftStorage(store => {
        const request = store.getAll();
        request.onsuccess = () => {
          for (const row of request.result) {
            if (sent.get(row.text) === JSON.stringify(row)) store.delete(row.text);
          }
        };
        return request;
      }, true);
      drafts = validate(await draftStorage(store => store.getAll()), true);
    });
  }

  function similar(text, entries) {
    const grams = value => {
      const chars = [...value.normalize('NFKC').replace(/\s/g, '')];
      return new Set(chars.slice(1).map((char, i) => chars[i] + char));
    };
    const target = grams(text);
    if (!target.size) return [];
    return [...entries.values()].flatMap(row => {
      if (row.text === text || (!row.notes && !row.clarifications?.length)) return [];
      const other = grams(row.text);
      const overlap = [...other].filter(pair => target.has(pair)).length;
      const score = 2 * overlap / (target.size + other.size);
      return score >= 0.55 ? [{ row, score }] : [];
    }).sort((a, b) => b.score - a.score).slice(0, 3).map(({ row }) => row);
  }

  return { split, load, refreshLocal, snapshot, update, updateIfCurrent, approveAIExecution, validate, publish, similar };
})();

if (typeof module !== 'undefined') module.exports = AbilityBlocks;
