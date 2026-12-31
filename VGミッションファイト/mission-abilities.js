/* カード番号ごとの追加能力。保存データは画像を持たない。 */
const MissionAbilities = (() => {
  const key = 'vg.missionAbilities.v1';
  const labels = { power: 'パワー増減', shield: 'シールド増減', call: 'コール', ride: 'ライド', retire: '退却', bind: 'バインド', lock: '呪縛', set: 'オーダーをセット' };
  const zones = { deck: '山札', hand: '手札', drop: 'ドロップ' };
  const slots = { vanguard: '中央前列（V）', frontLeft: '左前列', frontRight: '右前列', backLeft: '左後列', backCenter: '中央後列', backRight: '右後列' };
  const movement = kind => ['call', 'ride', 'set'].includes(kind);
  function validate(list) {
    if (!Array.isArray(list)) throw Error('能力一覧の形式を確認してください');
    const ids = new Set();
    for (const r of list) {
      if (!r || typeof r.id !== 'string' || ids.has(r.id) || !r.cardId || !Object.hasOwn(labels, r.kind) ||
        !Object.hasOwn(zones, r.from) || !['own', 'enemy'].includes(r.target) ||
        !Number.isSafeInteger(r.amount) || (['power', 'shield'].includes(r.kind) && !r.amount)) throw Error('能力の設定値を確認してください');
      if ((r.trigger != null && !['main', 'enter'].includes(r.trigger)) ||
        (r.gradeMax != null && (!Number.isSafeInteger(r.gradeMax) || r.gradeMax < 0)) ||
        ['cb', 'optional', 'once'].some(k => r[k] != null && typeof r[k] !== 'boolean')) throw Error('発動条件を確認してください');
      ids.add(r.id);
    }
    return list;
  }
  async function read() {
    const local = localStorage.getItem(key);
    if (local !== null) return validate(JSON.parse(local));
    if (location.protocol === 'file:' && !window.__receiveLocalSiteData) return [];
    const response = await fetch('mission-abilities.json', { cache: 'no-store' });
    if (!response.ok) throw Error('mission-abilities.json を読み込めません');
    return validate(await response.json());
  }
  function save(list) { localStorage.setItem(key, JSON.stringify(validate(list))); }
  function bonus(list, id, kind) { return list.filter(r => r.cardId === id && r.kind === kind).reduce((n, r) => n + r.amount, 0); }
  function options(state, cards, rule, entered, skills) {
    const own = state[state.turn], enemy = state[state.turn === 'player' ? 'opponent' : 'player'];
    const onEntry = rule.trigger === 'enter';
    if (state.result || onEntry !== Boolean(entered) || (!onEntry && state.phase !== 'main')) return [];
    const sources = Object.keys(own.field).filter(slot => (!onEntry || entered === slot) && own.field[slot] === rule.cardId && !own.locked.has(slot) &&
      !(rule.once && own.usedAbilities?.[slot]?.has(rule.id)));
    if (!sources.length || (rule.cb && own.damage.every((_, i) => own.damageDown.has(i)))) return [];
    const gradeOK = id => rule.gradeMax == null || (cards.get(id)?.grade != null && cards.get(id).grade !== '' && Number(cards.get(id).grade) <= rule.gradeMax);
    const choices = [];
    if (movement(rule.kind)) {
      own[rule.from].forEach((id, index) => {
        const card = cards.get(id);
        if (!gradeOK(id)) return;
        if(rule.kind==='ride'&&skills&&!skills.allowsRide(own,id))return;
        if (!(rule.kind === 'set' ? card?.cardType?.includes('セットオーダー') : card?.cardType?.includes('ユニット'))) return;
        const places = rule.kind === 'call' ? Object.keys(slots).filter(s => s !== 'vanguard' && !own.locked.has(s)) : [rule.kind === 'ride' ? 'vanguard' : 'order'];
        for (const slot of places) choices.push({ index, id, slot });
      });
    } else if (['retire', 'bind', 'lock'].includes(rule.kind)) {
      const who = rule.target === 'enemy' ? enemy : own;
      for (const [slot, id] of Object.entries(who.field)) if (slot !== 'vanguard' && !who.locked.has(slot) && gradeOK(id) &&
        !(who===enemy&&skills?.protectedRear(who,slot)) && !(rule.kind==='bind'&&skills&&!skills.canBind(id))) choices.push({ slot, id });
    }
    if (rule.optional && !['power', 'shield'].includes(rule.kind)) choices.push({ skip: true });
    return sources.flatMap(source => choices.map(choice => ({ ...choice, source })));
  }
  function apply(state, cards, rule, choice, entered, damageIndex, skills, motions) {
    if (!options(state, cards, rule, entered,skills).some(c => c.source === choice.source && c.skip === choice.skip && c.id === choice.id && c.slot === choice.slot && c.index === choice.index)) return false;
    const own = state[state.turn], who = !movement(rule.kind) && rule.target === 'enemy' ? state[state.turn === 'player' ? 'opponent' : 'player'] : own;
    if ((state.turn === 'player' || state.learningMode === 'online') && typeof MissionLearning !== 'undefined') {
      if (rule.cb && !choice.skip && (!Number.isInteger(damageIndex) || damageIndex < 0 || damageIndex >= own.damage.length || own.damageDown.has(damageIndex))) return false;
      MissionLearning.observe(state, cards, 'ability', rule.id + '|' + (choice.skip ? 'skip' : choice.source + '|' + choice.id + '|' + choice.slot), state.turn);
      if (rule.cb && !choice.skip) MissionLearning.observe(state, cards, 'abilityCost', own.damage[damageIndex], state.turn);
    }
    if (choice.skip) return true;
    if (rule.cb) {
      if (!Number.isInteger(damageIndex) || damageIndex < 0 || damageIndex >= own.damage.length || own.damageDown.has(damageIndex)) return false;
      own.damageDown.add(damageIndex);
    }
    if (rule.once) { own.usedAbilities ??= {}; (own.usedAbilities[choice.source] ??= new Set()).add(rule.id); }
    const { slot, id, index } = choice;
    if (slot !== 'order' && who.usedAbilities) delete who.usedAbilities[slot];
    if (slot !== 'order' && rule.kind !== 'lock' && who.attackCounts) delete who.attackCounts[slot];
    if (movement(rule.kind)) {
      who[rule.from].splice(index, 1);
      if (rule.from === 'deck') for (let i = who.deck.length - 1; i > 0; i--) { const j = Math.floor((state.random ?? Math.random)() * (i + 1));[who.deck[i], who.deck[j]] = [who.deck[j], who.deck[i]]; }
      if (rule.kind === 'set') { who.order.push({ cardId: id, rested: false }); return true; }
      if (rule.kind === 'ride') state.ridden = who.field[slot] ? {side: state.turn, id: who.field[slot],toId:id,soulIndex:who.soul.length} : null;
      const previous = who.field[slot];
      if (previous && (rule.kind !== 'call' || !VGCardMetadata.isAbilityExternalCard(cards.get(previous)))) {
        who[rule.kind === 'ride' ? 'soul' : 'drop'].push(previous);
      }
      who.field[slot] = id;
    } else if (rule.kind === 'lock') {
      who.locked.add(slot);
      motions?.push({lock:true, id, slot, side:who === state.player ? 'player' : 'opponent',
        sourceSide:state.turn, sourceSlot:choice.source, sourceId:rule.cardId});
    } else { who[rule.kind === 'bind' ? 'bind' : 'drop'].push(id); delete who.field[slot]; }
    delete who.turnPower[slot]; who.rested.delete(slot); return true;
  }
  return { labels, zones, slots, movement, validate, read, save, bonus, options, apply };
})();
