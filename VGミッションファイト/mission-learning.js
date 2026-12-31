/* 対戦ごとの合法な行動選択を記録し、似た状況での結果から選択の評価を更新する。 */
const MissionLearning = (() => {
  const storageKey = 'vanguard.fightLearning.v1';
  const maxSteps = 2000;
  const priorWeight = 8;
  const actionKinds = ['attack', 'call', 'ride', 'rideCost', 'order', 'move', 'ability', 'abilityCost', 'trigger', 'heal', 'feather'];
  const publicKinds = new Set(['attack', 'call', 'ride', 'rideCost', 'move', 'trigger']);
  const modes = ['take', 'minimum', 'reserve'];
  let records = [], shared = [], sharedModel = null, sharedIds = new Set(), model = Object.create(null), storageError = '';
  function contextKey(c) {
    return [c.target, Math.min(5, c.damage), Math.min(3, c.critical), c.drives,
    Math.min(4, Math.ceil(Math.max(0, c.attack - c.defense) / 10000)),
    Math.min(3, Math.floor(c.hand / 3)), Math.min(3, c.remaining), c.abilities].join('|');
  }
  function reward(step, won) {
    const urgency = step.context.target === 'vanguard' ? 0.18 + step.context.damage * 0.12 : 0.25;
    return (step.blocked ? urgency : -urgency) - step.spent * 0.12 + (won ? 0.3 : -0.3);
  }
  function evaluation(record, step) {
    const won = step.actor === 'player' ? !record.won : record.won;
    return {
      situation:step.kind ? step.situation : contextKey(step.context),
      kind:step.kind || 'guard', option:step.kind ? step.action : step.mode,
      points:step.kind ? (won ? 1 : -1) : reward(step, won), won
    };
  }
  function modelKey(kind, situation) {
    return kind === 'guard' ? situation : kind + '|' + situation;
  }
  function candidateScore(prior, learned) {
    return learned ? (prior * priorWeight + learned.total) / (priorWeight + learned.count) : prior;
  }
  function isPublicStep(step) {
    return !step.kind || (publicKinds.has(step.kind) && step.action !== 'skip');
  }
  function addEvidence(target, key, option, count, total) {
    const row = target[key] ||= Object.create(null);
    const value = row[option] ||= {count:0, total:0};
    value.count += count;
    value.total += total;
  }
  function addStep(target, record, step) {
    const {kind, situation, option, points} = evaluation(record, step);
    addEvidence(target, modelKey(kind, situation), option, 1, points);
  }
  function publicSummary(recent) {
    const summary = Object.create(null);
    const entries = new Map(recent.map(record => [record.id, record]));
    for (const record of entries.values()) for (const step of record.steps) {
      if (isPublicStep(step)) addStep(summary, record, step);
    }
    return {version:4, recordIds:[...entries.keys()].sort(), model:summary};
  }
  function alreadyShared(record, step) {
    if (record.mode !== 'online' || !sharedIds.has(record.id) || !isPublicStep(step)) return false;
    const {kind, situation, option} = evaluation(record, step);
    return !!sharedModel[modelKey(kind, situation)]?.[option];
  }
  function rebuild() {
    model = Object.create(null);
    if (sharedModel) {
      for (const [key, row] of Object.entries(sharedModel)) for (const [option, value] of Object.entries(row)) {
        addEvidence(model, key, option, value.count, value.total);
      }
    }
    const localIds = new Set(records.map(record => record.id));
    const available = records.concat(shared.filter(record => !localIds.has(record.id)));
    for (const record of available) for (const step of record.steps) {
      if (alreadyShared(record, step)) continue;
      addStep(model, record, step);
    }
  }
  function validate(data) {
    if (![1, 2, 3].includes(data?.version) || !Array.isArray(data.records)) throw Error('対応する対戦学習JSONではありません。');
    for (const r of data.records) {
      if (typeof r?.id !== 'string' || !r.id || r.id.length > 100 || typeof r.won !== 'boolean' || !Array.isArray(r.steps) || r.steps.length > maxSteps) throw Error('対戦記録の形式が不正です。');
      if (r.match != null) {
        const {finishedAt, player, opponent} = r.match;
        const participant = side => side && typeof side === 'object' && !Array.isArray(side) && ['name', 'deckName'].every(key =>
          side[key] === undefined || typeof side[key] === 'string');
        if (!Number.isInteger(finishedAt) || finishedAt <= 0 || finishedAt > 8.64e15 ||
            !participant(player) || !participant(opponent)) throw Error('対戦履歴の形式が不正です。');
      }
      for (const s of r.steps) {
        if (!s || typeof s !== 'object') throw Error('判断の記録が不正です。');
        if (s.actor != null && !['player', 'opponent'].includes(s.actor)) throw Error('判断者の形式が不正です。');
        if (s.kind) {
          if (!actionKinds.includes(s.kind) || typeof s.situation !== 'string' || s.situation.length > 250 ||
            typeof s.action !== 'string' || !s.action || s.action.length > 250) throw Error('行動の学習記録が不正です。');
          continue;
        }
        const c = s.context;
        if (!modes.includes(s.mode) || typeof s.blocked !== 'boolean' || !Number.isInteger(s.spent) || s.spent < 0 || s.spent > 100 || !c || !['vanguard', 'rear'].includes(c.target) || typeof c.abilities !== 'boolean' ||
          !['damage', 'critical', 'drives', 'attack', 'defense', 'hand', 'remaining'].every(k => Number.isFinite(c[k]) && c[k] >= 0 && c[k] <= 1000000000)) throw Error('ガードの記録が不正です。');
      }
    }
    return data.records;
  }
  function merge(incoming) {
    const ids = new Set(records.map(record => record.id));
    for (const record of incoming) if (!ids.has(record.id)) {
      records.push(record);
      ids.add(record.id);
    }
  }
  async function restoreBackup() {
    if (typeof BrowserData === 'undefined' || typeof indexedDB === 'undefined') return;
    const backup = await BrowserData.fallback(storageKey);
    if (backup) { merge(validate(backup)); rebuild(); }
  }
  async function persist() {
    async function save() {
      try {
        await restoreBackup();
        const saved = localStorage.getItem(storageKey);
        if (saved) merge(validate(JSON.parse(saved)));
        rebuild();
        const data = {version:3, records};
        if (typeof BrowserData !== 'undefined') await BrowserData.save(storageKey, data);
        else localStorage.setItem(storageKey, JSON.stringify(data));
        storageError = '';
      } catch { storageError = 'ブラウザに保存できませんでした。閉じる前にJSONを書き出してください。'; }
    }
    if (globalThis.navigator?.locks) {
      try { await navigator.locks.request(storageKey, save); }
      catch { await save(); }
    } else await save();
  }
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(storageKey);
      if (saved) { records = validate(JSON.parse(saved)); rebuild(); }
    }
  } catch { storageError = '保存済みの学習データを読み込めませんでした。'; }
  async function refresh() {
    try { await restoreBackup(); }
    catch { storageError = '保存済みの学習データを読み込めませんでした。'; }
  }
  function useShared(data) {
    if (data?.version === 4) {
      const object = value => value && typeof value === 'object' && !Array.isArray(value);
      if (!Array.isArray(data.recordIds) || data.recordIds.some(id => typeof id !== 'string') || !object(data.model) ||
          Object.values(data.model).some(row => !object(row) || Object.values(row).some(value =>
            !Number.isSafeInteger(value?.count) || value.count < 1 || !Number.isFinite(value.total)))) {
        throw Error('対戦学習の集計形式が不正です。');
      }
      shared = [];
      sharedIds = new Set(data.recordIds);
      sharedModel = data.model;
    } else {
      shared = [...new Map(validate(data).map(record => [record.id, record])).values()];
      sharedIds = new Set();
      sharedModel = null;
    }
    rebuild();
  }
  globalThis.window?.addEventListener('storage', event => {
    if (event.key !== storageKey || !event.newValue) return;
    try {
      merge(validate(JSON.parse(event.newValue)));
      rebuild();
    } catch { storageError = '保存済みの学習データを読み込めませんでした。'; }
  });
  // 必要なシールドを満たす組み合わせを、消費する手札の枚数・価値で比較する。
  function guardSet(options, required) {
    if (required <= 0) return [];
    let states = new Map([[0, { cost: 0, indices: [] }]]);
    for (const option of options) {
      for (const [shield, plan] of [...states]) {
        const sum = Math.min(required, shield + option.shield);
        const cost = plan.cost + 1 + option.keep;
        if (!states.has(sum) || states.get(sum).cost > cost) states.set(sum, { cost, indices: [...plan.indices, option.index] });
      }
    }
    return states.get(required)?.indices;
  }
  function choose(context, options, random = Math.random) {
    const required = Math.max(0, context.attack - context.defense + 1);
    const candidates = [{ mode: 'take', indices: [] }];
    const minimum = guardSet(options, required);
    if (required === 0) return { mode: 'take', indices: [], context };
    if (minimum) candidates.push({ mode: 'minimum', indices: minimum });
    if (context.drives) {
      const reserve = guardSet(options, required + 10000);
      if (reserve && reserve.join(',') !== minimum?.join(',')) candidates.push({ mode: 'reserve', indices: reserve });
    }
    const lethal = context.target === 'vanguard' && context.damage + context.critical >= 6;
    const eligible = lethal && candidates.length > 1 ? candidates.filter(c => c.mode !== 'take') : candidates;
    const row = model[contextKey(context)] || {};
    function score(candidate) {
      const guarded = candidate.mode !== 'take';
      const prior = (guarded ? (context.target === 'vanguard' ? context.damage * 0.22 : 0.35) : 0.3)
        - candidate.indices.length * (0.14 + context.remaining * 0.04) + (candidate.mode === 'reserve' ? 0.08 : 0);
      return candidateScore(prior, row[candidate.mode]);
    }
    eligible.sort((a, b) => score(b) - score(a));
    // 危険な攻撃は守る。余裕がある状況のみ少量の探索で別の選択を評価する。
    const explore = !lethal && context.damage < 4 && random() < 0.08;
    const choice = explore ? eligible[Math.min(eligible.length - 1, Math.floor(random() * eligible.length))] : eligible[0];
    return { ...choice, context: { ...context } };
  }
  function situationKey(state, cards, actor) {
    const own = state[actor], foe = state[actor === 'player' ? 'opponent' : 'player'];
    // 相手の手札の中身・山札の順番は判断にも学習用の状況にも含めない。
    return [state.phase, Number(cards.get(own.field.vanguard)?.grade) || 0,
    own.damage.length, foe.damage.length, Math.min(5, Math.floor(own.hand.length / 2)),
    Object.values(own.field).filter(Boolean).length, Object.values(foe.field).filter(Boolean).length,
    own.damage.length - own.damageDown.size, own.rested.size, state.abilities !== false].join('|');
  }
  function observe(state, cards, kind, key, actor = 'player') {
    if (!actionKinds.includes(kind) || typeof key !== 'string' || !key) return;
    append(state, {kind, situation:situationKey(state, cards, actor), action:key.slice(0,250), actor});
  }
  function append(state, step) {
    state.learningSteps ??= [];
    if (state.learningSteps.length < maxSteps) state.learningSteps.push(step);
  }
  function guard(state, actor, context, mode, spent, blocked) {
    const power = value => Math.max(0, Math.min(1000000000, value));
    const recorded = {...context, attack:power(context.attack), defense:power(context.defense)};
    append(state, {actor, context:recorded, mode, spent:Math.min(100,spent), blocked:!!blocked});
  }
  function abilityKey(rule, used) {
    return (rule.event + '|' + rule.id + '|' + rule.title).slice(0,240) + (used ? '|use' : '|skip');
  }
  function skillChoiceKey(rule, title, option) {
    const prefix = (rule.id || '') + '|' + title.slice(0,60) + '|';
    const label = option?.faceDown && !option.inspectFaceDown ? option.slot || 'faceDown' :
      option?.id || option?.slot || option?.label;
    return (prefix + (option ? label + '|' + (option.zone || '') : 'skip')).slice(0,250);
  }
  function opponentWon(result) {
    if (result === 'ミッションクリア！' || result === '相手の山札切れ') return false;
    if (/^\d+ダメージで敗北$/u.test(result) || result === '山札切れで敗北') return true;
    return null;
  }
  function action(state, cards, kind, options, random = Math.random) {
    if (!options.length) return null;
    const own = state.opponent, situation = situationKey(state, cards, 'opponent');
    const row = model[modelKey(kind, situation)] || {};
    const score = option => candidateScore(option.prior, row[option.key]) + (option.strategy || 0);
    const ordered = [...options].sort((a, b) => score(b) - score(a));
    const comparable = options.some(option=>option.strategy!=null)
      ? ordered.filter(option=>score(ordered[0])-score(option)<=.35)
      : ordered;
    const explore = own.damage.length < 4 && random() < 0.06;
    const choice = explore ? comparable[Math.min(comparable.length - 1, Math.floor(random() * comparable.length))] : ordered[0];
    append(state, {kind, situation, action:choice.key.slice(0,250), actor:'opponent'});
    return choice.value;
  }
  async function complete(id, steps, won, mode, match) {
    if (records.some(r => r.id === id)) return;
    const [record] = validate({version:3, records:[{id, won, steps:steps.slice(0,maxSteps), mode, match}]});
    records.push(structuredClone(record));
    rebuild(); await persist();
  }
  async function importData(data) {
    await refresh();
    const incoming = validate(data), ids = new Set(records.map(r => r.id));
    const additions = [];
    for (const r of incoming) if (!ids.has(r.id)) { ids.add(r.id); additions.push(r); }
    records.push(...structuredClone(additions)); rebuild(); await persist(); return additions.length;
  }
  function exportData() { return { version: 3, records, model }; }
  const matchId = record => record.mode === 'online' ? record.id.replace(/-online-[01]$/, '') : record.id;
  const isFreeFight = record => record.mode === 'npc' || record.mode === 'online';
  function perspective(group, preferredId) {
    const preferred = group.find(record => record.id === preferredId && record.match);
    const firstSeat = group.find(record => record.id.endsWith('-online-0') && record.match);
    const record = preferred || firstSeat || group.find(record => record.match) || group[0];
    return {record, bothSeats:group.length > 1 && !preferred};
  }
  function history(preferredId, sourceRecords = records) {
    const matches = new Map();
    for (const record of sourceRecords) {
      if (!isFreeFight(record)) continue;
      const id = matchId(record);
      const group = matches.get(id) || [];
      group.push(record);
      matches.set(id, group);
    }
    return [...matches].reverse().map(([id, group]) => {
      const {record, bothSeats} = perspective(group, preferredId);
      return {id, mode:record.mode, match:record.match, bothSeats,
        decisions:group.reduce((count, record) => count + record.steps.length, 0)};
    }).sort((a, b) => (b.match?.finishedAt || 0) - (a.match?.finishedAt || 0));
  }
  function matchDetails(id, preferredId, archive) {
    const group = (archive?.records ?? records).filter(record => isFreeFight(record) && matchId(record) === id);
    if (!group.length) return;
    const {record, bothSeats} = perspective(group, preferredId);
    const playerActor = record.mode === 'online' && record.id.endsWith('-online-1') ? 'opponent' : 'player';
    const groups = new Map();
    const keyFor = ({kind, situation, option}) => JSON.stringify([kind, situation, option]);
    for (const source of group) for (const step of source.steps) {
      const result = evaluation(source, step), key = keyFor(result);
      const {kind, situation, option, points, won} = result;
      const entry = groups.get(key) || {kind, situation, option, samples:[], points:0, sharedCount:0};
      entry.samples.push({side:step.actor ? (step.actor === playerActor ? 'player' : 'opponent') : undefined,
        won, blocked:step.blocked, spent:step.spent});
      entry.points += points;
      if (archive ? archive.sharedIds.has(source.id) && isPublicStep(step) : alreadyShared(source, step)) entry.sharedCount++;
      groups.set(key, entry);
    }
    const localIds = new Set(group.map(record => record.id));
    for (const source of archive ? [] : shared) if (localIds.has(source.id)) for (const step of source.steps) {
      const entry = groups.get(keyFor(evaluation(source, step)));
      if (entry) entry.sharedCount++;
    }
    const judgments = [...groups.values()].map(entry => {
      if (archive) return entry;
      const {count, total} = model[modelKey(entry.kind, entry.situation)][entry.option];
      return {...entry, count, total, without:{count:count - entry.samples.length, total:total - entry.points}};
    });
    return {mode:record.mode, match:record.match, bothSeats, judgments};
  }
  function stats() {
    const matchCount = list => new Set(list.map(matchId)).size;
    return {
      matches:matchCount(records), online:matchCount(records.filter(record => record.mode === 'online')),
      sharedMatches:sharedModel ? new Set([...sharedIds].map(id => id.replace(/-online-[01]$/, ''))).size : matchCount(shared),
      decisions:records.reduce((n, r) => n + r.steps.length, 0), situations:Object.keys(model).length, storageError
    };
  }
  return { choose, action, observe, guard, abilityKey, skillChoiceKey, opponentWon, complete, importData, exportData,
    history, matchDetails, priorWeight, stats, refresh, useShared, isPublicStep, publicSummary, validate };
})();
if (typeof module !== 'undefined') module.exports = MissionLearning;
