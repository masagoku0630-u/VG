/* 対戦ごとの合法な行動選択を記録し、似た状況での結果から選択の評価を更新する。 */
const MissionLearning = (() => {
  const storageKey = 'vanguard.fightLearning.v1';
  const actionKinds = ['attack', 'call', 'ride', 'rideCost', 'order', 'move', 'ability', 'abilityCost', 'trigger', 'heal', 'feather'];
  const modes = ['take', 'minimum', 'reserve'];
  let records = [], model = Object.create(null), storageError = '';
  function contextKey(c) {
    return [c.target, Math.min(5, c.damage), Math.min(3, c.critical), c.drives,
    Math.min(4, Math.ceil(Math.max(0, c.attack - c.defense) / 10000)),
    Math.min(3, Math.floor(c.hand / 3)), Math.min(3, c.remaining), c.abilities].join('|');
  }
  function reward(step, won) {
    const urgency = step.context.target === 'vanguard' ? 0.18 + step.context.damage * 0.12 : 0.25;
    return (step.blocked ? urgency : -urgency) - step.spent * 0.12 + (won ? 0.3 : -0.3);
  }
  function rebuild() {
    model = Object.create(null);
    for (const record of records) for (const step of record.steps) {
      const key = step.kind ? step.kind + "|" + step.situation : contextKey(step.context);
      const row = model[key] ||= Object.create(null);
      const value = row[step.kind ? step.action : step.mode] ||= { count: 0, total: 0 };
      value.count++;
      const won = step.actor === 'player' ? !record.won : record.won;
      value.total += step.kind ? (won ? 1 : -1) : reward(step, won);
    }
  }
  function validate(data) {
    if (![1, 2, 3].includes(data?.version) || !Array.isArray(data.records) || data.records.length > 20000) throw Error('対応する対戦学習JSONではありません。');
    for (const r of data.records) {
      if (typeof r.id !== 'string' || !r.id || r.id.length > 100 || typeof r.won !== 'boolean' || !Array.isArray(r.steps) || r.steps.length > 2000) throw Error('対戦記録の形式が不正です。');
      for (const s of r.steps) {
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
  async function persist() {
    function save() {
      try {
        const saved = localStorage.getItem(storageKey);
        const existing = saved ? validate(JSON.parse(saved)) : [];
        const ids = new Set(records.map(r => r.id));
        for (const record of existing) if (!ids.has(record.id)) { records.push(record); ids.add(record.id); }
        rebuild();
        localStorage.setItem(storageKey, JSON.stringify({ version: 3, records }));
        storageError = '';
      } catch { storageError = 'ブラウザに保存できませんでした。閉じる前にJSONを書き出してください。'; }
    }
    if (globalThis.navigator?.locks) await navigator.locks.request(storageKey, save);
    else save();
  }
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(storageKey);
      if (saved) { records = validate(JSON.parse(saved)); rebuild(); }
    }
  } catch { storageError = '保存済みの学習データを読み込めませんでした。'; }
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
      const learned = row[candidate.mode];
      return learned ? (prior * 8 + learned.total) / (8 + learned.count) : prior;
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
    if (!actionKinds.includes(kind)) return;
    state.learningSteps.push({ kind, situation: situationKey(state, cards, actor), action: key, actor });
  }
  function action(state, cards, kind, options, random = Math.random) {
    if (!options.length) return null;
    const own = state.opponent, situation = situationKey(state, cards, 'opponent');
    const row = model[kind + '|' + situation] || {};
    const score = option => {
      const learned = row[option.key];
      const learnedScore = learned ? (option.prior * 8 + learned.total) / (8 + learned.count) : option.prior;
      return learnedScore + (option.strategy || 0);
    };
    const ordered = [...options].sort((a, b) => score(b) - score(a));
    const comparable = options.some(option=>option.strategy!=null)
      ? ordered.filter(option=>score(ordered[0])-score(option)<=.35)
      : ordered;
    const explore = own.damage.length < 4 && random() < 0.06;
    const choice = explore ? comparable[Math.min(comparable.length - 1, Math.floor(random() * comparable.length))] : ordered[0];
    state.learningSteps.push({ kind, situation, action: choice.key });
    return choice.value;
  }
  async function complete(id, steps, won) {
    if (!steps.length || records.some(r => r.id === id)) return;
    records.push({ id, won, steps: structuredClone(steps) });
    rebuild(); await persist();
  }
  async function importData(data) {
    const incoming = validate(data), ids = new Set(records.map(r => r.id));
    const additions = [];
    for (const r of incoming) if (!ids.has(r.id)) { ids.add(r.id); additions.push(r); }
    records.push(...structuredClone(additions)); rebuild(); await persist(); return additions.length;
  }
  function exportData() { return { version: 3, records, model }; }
  function stats() { return { matches: records.length, decisions: records.reduce((n, r) => n + r.steps.length, 0), situations: Object.keys(model).length, storageError }; }
  return { choose, action, observe, complete, importData, exportData, stats };
})();
if (typeof module !== 'undefined') module.exports = MissionLearning;
