/* テキストから確実に解釈できる能力と、複合能力の専用処理。未知の文章は実行しない。 */
const MissionSkillEngine = (() => {
  const norm = s => String(s || '').normalize('NFKC').replace(/[\s“”"「」]/g, '');
  const vita = '奇跡の運命王レザエル・ヴィータ', rez = '奇跡の運命者レザエル', ras = '無双の魔刃竜ヴァルガ・ドラグレス羅刹';
  const compiler = typeof MissionTextCompiler !== 'undefined' ? MissionTextCompiler : (typeof require === 'function' ? require('./mission-text-compiler.js') : null);
  const runtime = typeof MissionTextRuntime !== 'undefined' ? MissionTextRuntime : (typeof require === 'function' ? require('./mission-text-runtime.js') : null);
  const metadata = typeof VGCardMetadata !== 'undefined' ? VGCardMetadata : (typeof module !== 'undefined' ? require('../VGカードリスト/card-metadata.js') : null);
  const rear = ['frontLeft', 'frontRight', 'backLeft', 'backCenter', 'backRight'];
  function create(state, cards) {
    const card = id => cards.get(id) || {}, name = id => norm(card(id).name), other = s => s === 'player' ? 'opponent' : 'player';
    const enabled = () => state.abilities !== false;
    function names(id, zone = 'V') { const out = [name(id)]; if (enabled()) for (const line of (card(id).effect || '').split(/\r?\n/)) { const m = /^【永】(?:【\(V\)】)?:この(?:ユニット|カード)は「([^」]+)」としても扱う/.exec(line); if (m && (zone === 'V' || !line.includes('【(V)】'))) out.push(norm(m[1])); } return out; }
    function persona(oldId, newId) {
      const hasIcon = id => metadata ? metadata.personaIcon(card(id)) : card(id).personaRideIcon === true;
      return hasIcon(oldId) && hasIcon(newId) && names(oldId).some(n => names(newId).includes(n));
    }
    function resetSlot(who, slot) { if (who.skillModifiers) delete who.skillModifiers[slot]; for (const key of Object.keys(who.skillUsed || {})) if (key.startsWith(slot + '|')) delete who.skillUsed[key]; }
    function onRide(who, oldId, newId) {
      resetSlot(who, 'vanguard'); const previous = !!who.release?.vanguard; who.release ??= {}; delete who.release.vanguard;
      if (enabled() && name(newId) === ras && ((name(oldId).includes('ヴァルガ') && name(oldId) !== name(newId)) || previous)) { who.release.vanguard = true; return true; } return false;
    }
    function granted(who, slot) {
      if (!enabled() || slot !== 'vanguard' || state[state.turn] !== who || name(who.field[slot]) !== vita) return [];
      return who.soul.filter(id => name(id) === rez).flatMap(id => (card(id).effect || '').split(/\r?\n/).filter(l => l.includes('【ディヴァインスキル】')));
    }
    function markKey(r) { return r.slot + '|' + r.kind + '|' + (r.text || ''); }
    function used(who, r) { return (r.divine && who.divineUsed) || (r.once && Object.hasOwn(who.skillUsed || {}, markKey(r)) && who.skillUsed[markKey(r)] === state.turnNumber); }
    function available(event, ctx = {}) {
      if (!enabled() || state.result) return []; const side = ctx.side || state.turn, who = state[side]; if (!who) return [];
      const result = []; const add = r => { r = { side, event, targetSlot: ctx.targetSlot, ...r }; if (!used(who, r)) result.push(r); };
      for (const [slot, id] of Object.entries(who.field)) {
        if (!id || who.locked.has(slot) || (ctx.slot && ctx.slot !== slot)) continue; const text = card(id).effect || '', n = name(id);
        if (slot === 'vanguard' && event === 'attack' && ctx.targetSlot === 'vanguard') {
          if (n === vita) add({ id, slot, kind: 'rez-call', title: 'アタック時：ドロップからコール', vita: n === vita });
          if (n === ras && who.release?.vanguard) add({ id, slot, kind: 'ras-attack', title: '邪竜解放：前列を退却・パワー+10000', once: true });
        }
        if (slot === 'vanguard' && event === 'battleEnd' && n === ras) {
          if (who.rasPending) add({ id, slot, kind: 'ras-end', title: 'CB①：後列を退却・スタンド・ドライブ-2' });
          if (who.rasStood === state.turnNumber) add({ id, slot, kind: 'ras-divine', title: 'ディヴァインスキル：CB①でスタンド・ドライブ+2', divine: true });
        }
        if (slot === 'vanguard' && event === 'main' && state.turn === side && state.phase === 'main' && (n === rez || granted(who, slot).length)) add({ id, slot, kind: 'rez-divine', title: 'ディヴァインスキル：SB①・クリティカルを山札へ戻す・ドライブ+1', divine: true });
        for (const program of compiler.compile(text)) {
          if (!program.ok || program.event !== event || !program.zones.includes(slot === 'vanguard' ? '(V)' : '(R)')) continue;
          if (event === 'main' && (state.turn !== side || state.phase !== 'main')) continue;
          const c = program.condition;
          if (c && !(c.kind === 'targetV' ? ctx.targetSlot === 'vanguard' : c.kind === 'gauge' ? (who.gauge || []).length >= c.min : c.kind === 'enemyGrade' ? grade(state[other(side)], 'vanguard') >= c.min : false)) continue;
          add({ id, slot, kind: 'program', text: program.text, title: program.text, program, once: program.once, divine: program.divine });
        }
        // 単純な起／自能力のみ全体を照合。残りの文章を読み飛ばして一部分だけ実行しない。
        for (const line of text.split(/\r?\n/)) {
          if (compiler.compileLine(line).ok) continue;
          const m = /^(【ディヴァインスキル】-)?【(起|自)】【\(([VR])\)】(【ターン1回】)?:(.+)$/.exec(line.normalize('NFKC')); if (!m) continue;
          if ((m[3] === 'V') !== (slot === 'vanguard')) continue;
          let body = m[5], ev = m[2] === '起' ? 'main' : null;
          for (const [phrase, timing] of [['このユニットがアタックした時、', 'attack'], ['あなたのバトルフェイズ開始時、', 'battleStart'], ['バトルフェイズ開始時、', 'battleStart'], ['このユニットが登場した時、', 'enter'], ['このユニットがアタックしたバトル終了時、', 'battleEnd']]) if (body.startsWith(phrase)) { ev = timing; body = body.slice(phrase.length); break; }
          if (ev !== event || (ev === 'main' && (state.turn !== side || state.phase !== 'main'))) continue;
          const cost = /^【コスト】\[【(カウンターブラスト|ソウルブラスト)】\((\d+)\)\]することで、/.exec(body); if (cost) body = body.slice(cost[0].length);
          let effect;
          let a; if ((a = /^そのターン中、このユニットのパワー([+-]\d+)。$/.exec(body))) effect = { op: 'power', count: Number(a[1]) };
          else if ((a = /^(?:あなたは)?(?:山札から)?(\d+)枚引く。$/.exec(body))) effect = { op: 'draw', count: Number(a[1]) };
          else if ((a = /^【(ソウルチャージ|カウンターチャージ)】\((\d+)\)。$/.exec(body))) effect = { op: a[1] === 'ソウルチャージ' ? 'sc' : 'cc', count: Number(a[2]) };
          else if ((a = /^相手のリアガードを(\d+)枚選び、(退却させる|バインドする|除外する)。$/.exec(body))) effect = { op: ({ 退却させる: 'retire', バインドする: 'bind', 除外する: 'remove' })[a[2]], count: Number(a[1]) };
          if (effect) add({ id, slot, kind: 'simple', text: line, title: line, effect, cost: cost ? { op: cost[1] === 'カウンターブラスト' ? 'cb' : 'sb', count: Number(cost[2]) } : null, once: !!m[4], divine: !!m[1] });
        }
      } return result;
    }
    async function run(rule, choose) {
      state.skillMotions = []; const side = rule.side, original = state[side]; if (!enabled() || used(original, rule) || original.field[rule.slot] !== rule.id || !available(rule.event, { side, slot: rule.slot, targetSlot: rule.targetSlot }).some(r => r.kind === rule.kind && r.text === rule.text)) return false;
      const own = structuredClone(original), enemy = structuredClone(state[other(side)]), entries = [], motions = []; let pendingTurns = [];
      const option = (id, index, zone, extra = {}) => ({ id, index, zone, side, ...extra, label: card(id).name || id });
      async function pick(title, options, optional = false) { if (!options.length) return null; const choice = await choose(title, options, optional); return options.includes(choice) ? choice : null; }
      async function spend(op, n) { for (let k = 0; k < n; k++) { const zone = op === 'sb' ? 'soul' : 'damage'; const opts = own[zone].map((id, index) => option(id, index, zone)).filter(o => op === 'sb' || !own.damageDown.has(o.index)); const x = await pick((op === 'sb' ? 'ソウルブラスト' : 'カウンターブラスト') + '：' + (k + 1) + '/' + n, opts); if (!x) return false; if (op === 'sb') { motions.push({ side, id: x.id, from: 'soul', to: 'drop' }); own.drop.push(...own.soul.splice(x.index, 1)); } else own.damageDown.add(x.index); } return true; }
      function retire(who, slots, to = 'drop') { for (const slot of slots) { if (who.field[slot] && !who.locked.has(slot)) { motions.push({ side: who === own ? side : other(side), id: who.field[slot], from: slot, to }); resetSlot(who, slot); who[to].push(who.field[slot]); delete who.field[slot]; delete who.turnPower[slot]; delete who.critical[slot]; who.rested.delete(slot); if (who.usedAbilities) delete who.usedAbilities[slot]; if (who.release) delete who.release[slot]; } } }
      async function calls(max, filter, bonus) { let total = 0; const grades = new Set(); for (let n = 0; n < max; n++) { const opts = own.drop.map((id, index) => option(id, index, 'drop')).filter(o => /ユニット/.test(card(o.id).cardType || '') && filter(card(o.id), total, grades)); const x = await pick('ドロップからコール（使わないで終了）', opts, true); if (!x) break; const slot = await pick('コールするサークル', rear.filter(s => !own.locked.has(s)).map(s => ({ slot: s, side, label: s }))); if (!slot) return false; own.drop.splice(x.index, 1); retire(own, [slot.slot]); resetSlot(own, slot.slot); motions.push({ side, id: x.id, from: 'drop', to: slot.slot, summon: true }); own.field[slot.slot] = x.id; entries.push({ side, slot: slot.slot, id: x.id }); own.rested.delete(slot.slot); own.turnPower[slot.slot] = bonus; total += Number(card(x.id).grade); grades.add(Number(card(x.id).grade)); } return true; }
      if (rule.kind === 'program') {
        const result = await runtime.execute(rule, { own, enemy, side, state, cards, pick, option, retire, entries, resetSlot, grade, motions });
        if (!result) return false; pendingTurns = result.pendingTurns;
      } else if (rule.kind === 'ras-attack') { retire(own, ['frontLeft', 'frontRight']); retire(enemy, ['frontLeft', 'frontRight']); own.turnPower[rule.slot] = (own.turnPower[rule.slot] || 0) + 10000; own.rasPending = true; }
      else if (rule.kind === 'ras-end' || rule.kind === 'ras-divine') {
        if (!await spend('cb', 1)) return false;
        if (rule.kind === 'ras-end') { retire(own, ['backLeft', 'backCenter', 'backRight']); retire(enemy, ['backLeft', 'backCenter', 'backRight']); own.rasPending = false; own.rasStood = state.turnNumber; }
        own.rested.delete(rule.slot); own.driveDelta = (own.driveDelta || 0) + (rule.kind === 'ras-end' ? -2 : 2);
      } else if (rule.kind === 'rez-call') {
        if (!await spend('cb', 1)) return false; const bonus = rule.vita && Number(card(enemy.field.vanguard).grade) >= 3 ? 5000 : 0;
        if (!await calls(2, (c, total, grades) => !grades.has(Number(c.grade)) && total + Number(c.grade) <= own.damage.length, bonus)) return false;
        if (rule.vita) { const x = await pick('追加コスト：手札のグレード3以上のレザエルをソウルへ（任意）', own.hand.map((id, index) => option(id, index, 'hand')).filter(o => name(o.id).includes('レザエル') && Number(card(o.id).grade) >= 3), true); if (x) { motions.push({ side, id: x.id, from: 'hand', index: x.index, to: 'soul' }); own.soul.push(...own.hand.splice(x.index, 1)); if (!await calls(1, c => Number(c.grade) <= 3, bonus)) return false; } }
      } else if (rule.kind === 'rez-divine') {
        if (!await spend('sb', 1)) return false;
        const returned = own.drop.filter(id => card(id).triggerType === 'クリティカル'); own.drop = own.drop.filter(id => !returned.includes(id)); for (const id of returned) motions.push({ side, id, from: 'drop', to: 'deck' }); own.deck.push(...returned); motions.push({ side, shuffle: true }); for (let i = own.deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1));[own.deck[i], own.deck[j]] = [own.deck[j], own.deck[i]]; }
        own.driveDelta = (own.driveDelta || 0) + 1; own.rezaRideOnly = true; own.rezaHeal = true;
      } else if (rule.kind === 'simple') {
        if (rule.cost && !await spend(rule.cost.op, rule.cost.count)) return false; const e = rule.effect;
        if (e.op === 'power') own.turnPower[rule.slot] = (own.turnPower[rule.slot] || 0) + e.count;
        if (e.op === 'draw' || e.op === 'sc') { if (own.deck.length < e.count) return false; own[e.op === 'draw' ? 'hand' : 'soul'].push(...own.deck.splice(0, e.count)); }
        if (e.op === 'cc') for (let i = 0; i < e.count; i++) { const x = await pick('表向きにするダメージ', own.damage.map((id, index) => option(id, index, 'damage')).filter(o => own.damageDown.has(o.index))); if (!x) return false; own.damageDown.delete(x.index); }
        if (['retire', 'bind', 'remove'].includes(e.op)) for (let i = 0; i < e.count; i++) { const x = await pick('対象のリアガード', rear.filter(s => enemy.field[s] && !enemy.locked.has(s)).map(s => option(enemy.field[s], null, 'field', { side: other(side), slot: s }))); if (!x) return false; retire(enemy, [x.slot], { retire: 'drop', bind: 'bind', remove: 'removed' }[e.op]); }
      } else return false;
      if (rule.divine) own.divineUsed = true; if (rule.once) { own.skillUsed ??= {}; own.skillUsed[markKey(rule)] = state.turnNumber; }
      if (pendingTurns.length) state.extraTurns = [...pendingTurns, ...(state.extraTurns || [])]; state.skillMotions = motions; state.skillEntries = entries; Object.assign(original, own); Object.assign(state[other(side)], enemy); state.log.push(card(rule.id).name + '：' + rule.title); if (!original.deck.length) state.result = side === 'player' ? '山札切れで敗北' : '相手の山札切れ'; return true;
    }
    function modifiers(who, slot) { return enabled() ? (who.skillModifiers?.[slot] || []) : []; }
    function grade(who, slot) { return Number(card(who.field[slot]).grade || 0) + modifiers(who, slot).reduce((n, m) => n + (m.grade || 0), 0); }
    function bonus(who, slot, stat) {
      let value = modifiers(who, slot).reduce((n, m) => n + (m[stat] || 0), 0);
      if (enabled() && stat === 'power' && slot.startsWith('front') && state[state.turn] === who) {
        for (const [source, id] of Object.entries(who.field)) {
          if (who.locked.has(source)) continue;
          for (const p of compiler.compile(card(id).effect)) if (p.ok && p.event === 'continuous' && p.zones.includes(source === 'vanguard' ? '(V)' : '(R)')) for (const e of p.steps) if (e.op === 'gaugeAura') value += (who.gauge || []).filter(id => card(id).name === e.name).length * e.amount;
        }
      } return value;
    }
    function drive(who, slot) { const base = modifiers(who, slot).findLast(m => m.driveBase != null)?.driveBase ?? (grade(who, slot) >= 3 ? 2 : 1); return Math.max(0, base + bonus(who, slot, 'drive') + (who.driveDelta || 0)); }
    function canAttackRear(who, slot) { return modifiers(who, slot).some(m => m.rearAttack); }
    function endTurn(ended) {
      for (const who of [state.player, state.opponent]) for (const slot of Object.keys(who.skillModifiers || {})) who.skillModifiers[slot] = who.skillModifiers[slot].filter(m => m.duration !== 'turn' && !(m.duration === 'enemyEnd' && m.owner !== ended));
      const next = (state.extraTurns || []).shift(); state.activeExtra = next || null;
      if (next && state[next.side].field[next.slot] === next.sourceId) { const who = state[next.side]; who.skillModifiers ??= {}; (who.skillModifiers[next.slot] ??= []).push({ drive: next.drive, duration: 'turn', owner: next.side }); }
      return next?.side || (ended === 'player' ? 'opponent' : 'player');
    }
    function diagnostics(id) { return compiler.compile(card(id).effect).filter(p => !p.ok).map(p => ({ text: p.text, reason: p.reason, rest: p.rest })); }
    return { names, persona, onRide, granted, available, run, resetSlot, grade, bonus, drive, canAttackRear, endTurn, diagnostics };
  }
  return { create };
})();
if (typeof module !== 'undefined') module.exports = MissionSkillEngine;
