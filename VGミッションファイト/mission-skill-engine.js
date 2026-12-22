/* テキストから確実に解釈できる能力と、複合能力の専用処理。未知の文章は実行しない。 */
const MissionSkillEngine = (() => {
  const norm = s => String(s || '').normalize('NFKC').replace(/[\s“”"「」]/g, '');
  const vita = '奇跡の運命王レザエル・ヴィータ', rez = '奇跡の運命者レザエル', veritas = '月の奇跡レザエル・ヴェリタス', ras = '無双の魔刃竜ヴァルガ・ドラグレス羅刹';
  const compiler = typeof MissionTextCompiler !== 'undefined' ? MissionTextCompiler : (typeof require === 'function' ? require('./mission-text-compiler.js') : null);
  const runtime = typeof MissionTextRuntime !== 'undefined' ? MissionTextRuntime : (typeof require === 'function' ? require('./mission-text-runtime.js') : null);
  const metadata = typeof VGCardMetadata !== 'undefined' ? VGCardMetadata : (typeof module !== 'undefined' ? require('../VGカードリスト/card-metadata.js') : null);
  const rear = ['frontLeft', 'frontRight', 'backLeft', 'backCenter', 'backRight'];
  function create(state, cards, registrations, getPower) {
    const card = id => cards.get(id) || {}, name = id => norm(card(id).name), other = s => s === 'player' ? 'opponent' : 'player';
    const enabled = () => state.abilities !== false;
    const programsByEffect = new Map();
    function programs(effect = '') {
      if (!programsByEffect.has(effect)) programsByEffect.set(effect, compiler.compile(effect, registrations));
      return programsByEffect.get(effect);
    }
    const hasOp = (id, op) => programs(card(id).effect).some(p => p.ok && p.steps.some(step => step.op === op));
    function names(id, zone = 'V') { const out = [name(id)]; if (enabled()) for (const line of (card(id).effect || '').split(/\r?\n/)) { const m = /^【永】(?:【\(V\)】)?:この(?:ユニット|カード)は「([^」]+)」としても扱う/.exec(line); if (m && (zone === 'V' || !line.includes('【(V)】'))) out.push(norm(m[1])); } return out; }
    function persona(oldId, newId) {
      const hasIcon = id => metadata ? metadata.personaIcon(card(id)) : card(id).personaRideIcon === true;
      return hasIcon(oldId) && hasIcon(newId) && names(oldId).some(n => names(newId).includes(n));
    }
    function resetSlot(who, slot) {
      if (who.skillModifiers) delete who.skillModifiers[slot];
      if (who.attackCounts) delete who.attackCounts[slot];
      if (who.abilityCalled) delete who.abilityCalled[slot];
      for (const key of Object.keys(who.skillUsed || {})) if (key.startsWith(slot + '|')) delete who.skillUsed[key];
    }
    function onRide(who, oldId, newId) {
      resetSlot(who, 'vanguard'); const previous = !!who.release?.vanguard; who.release ??= {}; delete who.release.vanguard;
      if (enabled() && name(newId) === ras && ((name(oldId).includes('ヴァルガ') && name(oldId) !== name(newId)) || previous)) { who.release.vanguard = true; return true; } return false;
    }
    function granted(who, slot) {
      if (!enabled() || slot !== 'vanguard' || state[state.turn] !== who) return [];
      const source = name(who.field[slot]);
      const pool = source === vita ? who.soul : hasOp(who.field[slot], 'veritasAura') ? [...who.soul, ...who.drop] : [];
      return pool.filter(id => name(id) === rez).flatMap(id => (card(id).effect || '').split(/\r?\n/).filter(l => l.includes('【ディヴァインスキル】')));
    }
    function markKey(r) { return r.slot + '|' + r.kind + '|' + (r.text || ''); }
    function used(who, r) {
      if (r.divine && who.divineUsed) return true;
      if (!r.once) return false;
      const marks = r.orderIndex == null ? who.skillUsed : who.order[r.orderIndex]?.skillUsed;
      const key = r.orderIndex == null ? markKey(r) : r.text;
      return Object.hasOwn(marks || {}, key) && marks[key] === state.turnNumber;
    }
    function canRestOrder(who, index) {
      const order = who.order[index];
      return !!order && !order.rested && !(who.magicRestRestricted && metadata?.isMagicOrder(card(order.cardId)));
    }
    function suppressesCalledAuto(id) {
      return programs(card(id).effect).some(rule => rule.ok && rule.event === 'continuous' &&
        compiler.matchesZone(rule.zones, 'order') && rule.steps.some(step => step.op === 'suppressCalledAuto'));
    }
    function orderEffects(who, op) {
      if (!enabled()) return [];
      return who.order.flatMap(order => programs(card(order.cardId).effect).flatMap(program =>
        program.ok && program.event === 'continuous' && compiler.matchesZone(program.zones, 'order') && !order.lostSkills?.has(program.text)
          ? program.steps.filter(step => step.op === op) : []));
    }
    const hasRace = (id, race) => String(card(id).race || '').normalize('NFKC').split(/[\s/、,]+/u).includes(race);
    const hasMoon = who => who.order.some(order => name(order.cardId) === '月の門');
    const rezVanguard = who => grade(who, 'vanguard') >= 3 && name(who.field.vanguard).includes('レザエル');
    function called(who, slot) {
      const source = who.abilityCalled?.[slot];
      return source && source.turn === state.turnNumber ? source : null;
    }
    function recordAbilityCall(who, slot, sourceId, vanguard) {
      who.abilityCalled ??= {};
      who.abilityCalled[slot] = { turn: state.turnNumber, sourceId, vanguard, grade: Number(card(sourceId).grade || 0) };
      who.abilityCallCount = (who.abilityCallCount || 0) + 1;
    }
    const calledByVanguard = (who, slot, rezOnly = false) => { const source = called(who, slot); return !!source?.vanguard && source.grade >= 3 && (!rezOnly || name(source.sourceId).includes('レザエル')); };
    const isSentinel = id => programs(card(id).effect).some(p => p.ok && p.event === 'deckRule' && p.sentinel) || /【永】[:：]守護者/.test(card(id).effect || '');
    function recipeEligible(op, who, slot, id, ctx, sourceZone) {
      switch (op) {
        case 'moonToken': return name(state.ridden?.toId) === rez && Number(card(state.ridden?.toId).grade) === 3;
        case 'ventesta': return name(state.ridden?.toId) === '真勇の騎士アゼンシオル';
        case 'flavAttack': return hasMoon(who) && grade(state[other(ctx.side || state.turn)], 'vanguard') >= 3;
        case 'flavStand': return hasMoon(who) && name(who.field.vanguard) === veritas && ctx.attackerSlot === 'vanguard' && slot.startsWith('front') && called(who, slot)?.vanguard && who.vanguardStoodTurn !== state.turnNumber && !who.rested.has(slot) && who.drop.filter(id => name(id).includes('幻真獣')).length >= 2;
        case 'orcadesAttack': case 'refistolAttack': case 'nilberisEnd': case 'noviaEnter': return rezVanguard(who);
        case 'noviaAttack': return rezVanguard(who) && ctx.targetGrade >= 3;
        case 'exaltedCall': return state[state.turn] === who && grade(who, 'vanguard') >= 2 && sourceZone === 'drop';
        case 'nilberisEnter': return calledByVanguard(who, slot);
        case 'savelusEnter': case 'savelusEnd': return calledByVanguard(who, slot, true);
        case 'soelBoost': return who.damageDown.size > 0 && ctx.attackerSlot === 'vanguard' && rezVanguard(who);
        case 'soelProtect': return who.field[ctx.targetSlot] && name(who.field[ctx.targetSlot]).includes('レザエル') && grade(who, ctx.targetSlot) >= 3;
        case 'orcadesEnter': case 'imperviousRear': case 'imperviousGuard': return rezVanguard(who) || who.rideDeck.some(id => name(id).includes('レザエル') && Number(card(id).grade) === 3);
        default: return true;
      }
    }
    function allowsRide(who, id) {
      if (enabled() && hasOp(id, 'veritasRide') && !name(who.field.vanguard).includes('レザエル')) return false;
      if (orderEffects(who, 'moonRide').length && name(id) !== veritas) return false;
      return orderEffects(who, 'restrictRide').every(step => Number(card(id).grade) < step.minGrade || name(id) === norm(step.name));
    }
    function gainsBoostIntercept(who, id) {
      return card(id).cardType === 'ノーマルユニット' && orderEffects(who, 'grantBoostIntercept').some(step => name(id) !== norm(step.exceptName) && hasRace(id, step.race));
    }
    const gainsBoost = (who, slot) => enabled() && hasOp(who.field[slot], 'exaltedBoost') && (who.abilityCallCount || 0) > (called(who, slot) ? 1 : 0);
    const gainsIntercept = (who, id) => enabled() && hasOp(id, 'flavShield') && hasMoon(who);
    function orderShield(who, id) {
      return (enabled() && hasOp(id, 'flavShield') ? 10000 : 0) + orderEffects(who, 'raceShield').filter(step => Number(card(id).grade) >= step.minGrade && name(id).includes(norm(step.nameIncludes)) && hasRace(id, step.race))
        .reduce((sum, step) => sum + step.amount, 0);
    }
    function markedRearEffects(who, slot) {
      const id = who.field[slot];
      if (!rear.includes(slot) || !id || who.locked.has(slot) || !(who.markers?.[slot] || []).some(marker => metadata.isKakugetsuOrder(card(marker)))) return [];
      return orderEffects(who, 'markedRearProtection').filter(step => name(id).includes(norm(step.nameIncludes)) && grade(who, slot) === step.grade);
    }
    const protectedRear = (who, slot) => markedRearEffects(who, slot).length > 0;
    const canBind = id => !enabled() || !programs(card(id).effect).some(p => p.ok && p.event === 'restriction' && p.steps.some(step => step.op === 'protectBind'));
    function available(event, ctx = {}) {
      if (!enabled() || state.result) return []; const side = ctx.side || state.turn, who = state[side]; if (!who) return [];
      if (event === 'main' && (state.turn !== side || state.phase !== 'main')) return [];
      const result = [];
      const enemy = state[other(side)];
      function add(rule) {
        rule = {
          side, event, targetSlot: ctx.targetSlot, battleEndEffects: ctx.battleEndEffects,
          attackerId: ctx.attackerId, attackerSlot: ctx.attackerSlot, attackerSide: ctx.attackerSide, attackerGrade: ctx.attackerGrade, targetGrade: ctx.targetGrade, boostId: ctx.boostId, enterFrom: ctx.enterFrom, ...rule
        };
        if (!used(who, rule)) result.push(rule);
      }
      if (['battleEnd', 'boostEnd'].includes(event)) {
        for (const effect of ctx.battleEndEffects || []) {
          const { id, slot, text, steps } = effect;
          const resolveRetirement = steps.some(step => step.op === 'retireSelf');
          if ((effect.event || 'battleEnd') !== event || effect.side !== side || slot !== ctx.slot || (!resolveRetirement && (who.field[slot] !== id || who.locked.has(slot)))) continue;
          add({
            id, slot, text, title: (event === 'boostEnd' ? 'ブースト時能力' : 'アタック時能力') + 'のバトル終了時処理', kind: 'program',
            program: { steps }, pendingEffect: effect, optional: steps.some(step => step.op === 'retireSelfCost')
          });
        }
      }
      function addPrograms(slot, id, orderIndex = null, sourceZone = null, sourceIndex = null) {
        const scope = sourceZone || (orderIndex === null ? slot : 'order');
        const compiled = programs(card(id).effect);
        const order = orderIndex === null ? null : who.order[orderIndex];
        const suppressCalledAuto = !!order && suppressesCalledAuto(id);
        for (const program of compiled) {
          if (!program.ok || (program.event !== event && !(event === 'rideDiscard' && program.event === 'handDiscard')) || !compiler.matchesZone(program.zones, scope)) continue;
          if (program.steps.at(-1)?.op === 'rezDivine' || !recipeEligible(program.steps.at(-1)?.op, who, slot, id, ctx, sourceZone)) continue;
          if (event === 'battleEnd' && ctx.attackerId && ctx.attackerId !== id) continue;
          if (['boost', 'boostEnd'].includes(event) && (ctx.slot !== slot || ctx.boostId !== id)) continue;
          const enterFrom = event === 'guardianEnter' ? state.guarding?.cards[sourceIndex]?.source : ctx.enterFrom;
          if (program.enterFrom && program.enterFrom !== enterFrom) continue;
          if (program.boostTarget && (!ctx.attackerSlot || who.field[ctx.attackerSlot] !== ctx.attackerId ||
            grade(who, ctx.attackerSlot) < program.boostTarget.minGrade || !hasRace(ctx.attackerId, program.boostTarget.race))) continue;
          if (program.attackTarget && (!ctx.attackerId || !(ctx.attackerGrade >= program.attackTarget.minGrade) ||
            !hasRace(ctx.attackerId, program.attackTarget.race))) continue;
          if (program.triggerZone && !compiler.matchesZone([program.triggerZone], scope)) continue;
          if (program.targetV && ctx.targetSlot !== 'vanguard') continue;
          if (program.rideFrom && name(ctx.rideFrom) !== norm(program.rideFrom)) continue;
          if (program.rideTo) {
            const target = state.ridden?.toId || who.field.vanguard;
            if (!compiler.matchesRideTarget(program.rideTo, names(target), card(target).grade)) continue;
          }
          if (order?.lostSkills?.has(program.text)) continue;
          if (program.steps.some(step => step.op === 'restOrder') && !canRestOrder(who, orderIndex)) continue;
          const c = program.condition;
          if (c?.kind === 'gauge' && (who.gauge || []).length < c.min) continue;
          if (c?.kind === 'enemyGrade' && grade(state[other(side)], 'vanguard') < c.min) continue;
          if (c?.kind === 'ownVanguard' && (grade(who, 'vanguard') < c.min || !names(who.field.vanguard).some(n => n.includes(norm(c.name))))) continue;
          if (c?.kind === 'ownVanguardRace' && !hasRace(who.field.vanguard, c.race)) continue;
          if (c?.kind === 'wentSecond' && (!state.firstPlayer || side === state.firstPlayer)) continue;
          if (c?.kind === 'noOrder' && who.order.some(order => name(order.cardId) === norm(c.name))) continue;
          if (program.steps.some(step => step.op === 'placeOrderToken' && ![...cards.values()].some(c => c.cardType === 'トークンセットオーダー' && norm(c.name) === norm(step.name)))) continue;
          if (program.steps.some(step => step.op === 'replaceSelfDamage') && !who.deck.length) continue;
          if (c?.kind === 'gradedAttackEnd' && (ctx.slot !== slot || ctx.attackerId !== id ||
            !(ctx.targetGrade >= c.grade && enemy.damage.length >= c.damage && (who.attackCounts?.[slot] || 0) >= c.attacks))) continue;
          if (!runtime.canPayOpeningCosts(program.steps, who, cards)) continue;
          const optional = !program.forced && (event === 'main' || runtime.needsConfirmation(program.steps, { own: who, enemy, rule: ctx, grade }));
          add({
            id, slot, orderIndex, sourceZone, sourceIndex, suppressCalledAuto, rideFrom: ctx.rideFrom, enterFrom, kind: 'program',
            text: program.text, title: program.text, program, once: program.once, divine: program.divine, optional
          });
        }
      }
      if (event === 'ridden') {
        const ridden = state.ridden;
        if (side === state.turn && ridden?.side === side && (!ctx.slot || ctx.slot === 'vanguard')) {
          addPrograms('vanguard', ridden.id);
          return result.map(rule => ({ ...rule, ridden }));
        }
        return [];
      }
      if (event === 'rideDiscard') {
        const discard = state.rideDiscard;
        if (discard?.side === side && !discard.resolved) {
          addPrograms('rideDiscard', discard.id, null, 'drop', discard.index);
          return result.map(rule => ({ ...rule, rideDiscard: discard }));
        }
        return [];
      }
      if (event === 'handDiscard') {
        const discard = ctx.discard;
        if (discard && who.drop[discard.index] === discard.id) addPrograms('drop:' + discard.index, discard.id, null, 'drop', discard.index);
        return result.map(rule => ({ ...rule, discard }));
      }
      if (event === 'guardianEnter') {
        const guarding = state.guarding;
        if (guarding?.side !== side) return [];
        for (const [index, entry] of guarding.cards.entries()) {
          const slot = 'guardian:' + index;
          if (entry.resolved || (ctx.slot && ctx.slot !== slot) || (ctx.guardianIndices && !ctx.guardianIndices.includes(index))) continue;
          addPrograms(slot, entry.id, null, 'guardian', index);
        }
        return result.map(rule => ({ ...rule, guardianEntry: guarding.cards[rule.sourceIndex] }));
      }
      for (const [slot, id] of Object.entries(who.field)) {
        if (!id || who.locked.has(slot) || (ctx.slot && ctx.slot !== slot)) continue; const text = card(id).effect || '', n = name(id);
        const abilityText = fragment => programs(text).find(program => program.text?.includes(fragment))?.text;
        if (slot === 'vanguard' && event === 'attack' && ctx.targetSlot === 'vanguard') {
          if (n === vita) add({ id, slot, kind: 'rez-call', title: 'アタック時：ドロップからコール', effectText: abilityText('それぞれ異なるグレードを2枚まで選び'), vita: n === vita, optional: true });
          if (n === ras && who.release?.vanguard) add({ id, slot, kind: 'ras-attack', title: '邪竜解放：前列を退却・パワー+10000', effectText: abilityText('前列のリアガードすべてを退却')?.split('そのバトル終了時、')[0], once: true });
        }
        if (slot === 'vanguard' && event === 'battleEnd' && n === ras) {
          if (who.damage.length > who.damageDown.size) {
            if (who.rasPending) add({ id, slot, kind: 'ras-end', title: 'CB①：後列を退却・スタンド・ドライブ-2', effectText: abilityText('前列のリアガードすべてを退却')?.match(/そのバトル終了時、[\s\S]+/)?.[0], optional: true });
            if (who.rasStood === state.turnNumber) add({ id, slot, kind: 'ras-divine', title: 'ディヴァインスキル：CB①でスタンド・ドライブ+2', effectText: abilityText('そのターン中、ドライブ+2'), divine: true, optional: true });
          }
        }
        if (slot === 'vanguard' && event === 'main' && state.turn === side && state.phase === 'main' && who.soul.length && (n === rez || granted(who, slot).length)) add({ id, slot, kind: 'rez-divine', title: 'ディヴァインスキル：SB①・クリティカルを山札へ戻す・ドライブ+1', effectText: n === rez ? abilityText('あなたのドロップから【クリティカル】すべてを山札に戻してシャッフル') : granted(who, slot)[0], divine: true });
        if (event === 'turnEnd' && modifiers(who, slot).some(m => m.soelEnd)) add({ id, slot, kind: 'program', title: 'ターン終了時：ソウルに置く', text: '救護の翼 ソエル：ターン終了時', effectText: 'そのターン終了時、このユニットをソウルに置く。', program: { steps: [{ op: 'moveSelfSoul' }] }, optional: false });
        addPrograms(slot, id);
        // 単純な起／自能力のみ全体を照合。残りの文章を読み飛ばして一部分だけ実行しない。
        for (const program of programs(text)) {
          if (program.ok) continue;
          const line = program.text;
          const header = compiler.readHeader(line.normalize('NFKC'));
          if (!header?.zones?.length || header.kind === '永' || header.zones.some(zone => zone.circle === 'G') || !compiler.matchesZone(header.zones, slot)) continue;
          let body = header.body, ev = header.kind === '起' ? 'main' : null;
          for (const [phrase, timing] of [['このユニットがアタックした時、', 'attack'], ['あなたのバトルフェイズ開始時、', 'battleStart'], ['バトルフェイズ開始時、', 'battleStart'], ['このユニットが登場した時、', 'enter'], ['このユニットがアタックしたバトル終了時、', 'battleEnd']]) if (body.startsWith(phrase)) { ev = timing; body = body.slice(phrase.length); break; }
          if (ev !== event || (ev === 'main' && (state.turn !== side || state.phase !== 'main'))) continue;
          const cost = /^【コスト】\[【(カウンターブラスト|ソウルブラスト)】\((\d+)\)\]することで、/.exec(body); if (cost) body = body.slice(cost[0].length);
          let effect;
          let a; if ((a = /^そのターン中、このユニットのパワー([+-]\d+)。$/.exec(body))) effect = { op: 'power', count: Number(a[1]) };
          else if ((a = /^(?:あなたは)?(?:山札から)?(\d+)枚引く。$/.exec(body))) effect = { op: 'draw', count: Number(a[1]) };
          else if ((a = /^【(ソウルチャージ|カウンターチャージ)】\((\d+)\)。$/.exec(body))) effect = { op: a[1] === 'ソウルチャージ' ? 'sc' : 'cc', count: Number(a[2]) };
          else if ((a = /^相手のリアガードを(\d+)枚選び、(退却させる|バインドする|除外する)。$/.exec(body))) effect = { op: ({ 退却させる: 'retire', バインドする: 'bind', 除外する: 'remove' })[a[2]], count: Number(a[1]) };
          if (!effect) continue;
          const payment = cost && { op: cost[1] === 'カウンターブラスト' ? 'cb' : 'sb', count: Number(cost[2]) };
          if (payment && !runtime.canPayOpeningCosts([{ op: 'cost', zone: payment.op === 'cb' ? 'damage' : 'soul', count: payment.count }], who, cards)) continue;
          const optional = event === 'main' || !!payment || !['power', 'draw', 'sc'].includes(effect.op);
          add({ id, slot, kind: 'simple', text: line, title: line, effect, cost: payment, once: header.once, divine: header.divine, optional });
        }
      }
      if (event === 'attacked') for (const [index, id] of who.soul.entries()) {
        const slot = 'soul:' + index;
        if (!ctx.slot || ctx.slot === slot) addPrograms(slot, id, null, 'soul', index);
      }
      if (event === 'main' && who.generator && who.generatorActive && (!ctx.slot || ctx.slot === 'crest')) addPrograms('crest', who.generator);
      for (const [index, order] of who.order.entries()) {
        const slot = 'order:' + index;
        if (!ctx.slot || ctx.slot === slot) addPrograms(slot, order.cardId, index);
      }
      if (event === 'main') for (const zone of ['drop', 'damage']) {
        for (const [index, id] of who[zone].entries()) {
          if (zone === 'damage' && who.damageDown.has(index)) continue;
          const slot = zone + ':' + index;
          if (ctx.slot && ctx.slot !== slot) continue;
          addPrograms(slot, id, null, zone, index);
          if (zone === 'drop') {
            const play = normalOrderRule(index, zone);
            if (play) result.push(play);
          }
        }
      }
      return result;
    }
    function canPlayOrder(who, id) {
      const limit = who.orderPlayLimit;
      if (!limit) return !who.setOrderPlayed && !who.normalOrderPlayed;
      const playedNames = who.playedOrderNames || [];
      return playedNames.length < limit.count && (!limit.distinctNames || !playedNames.includes(name(id)));
    }
    function recordOrderPlay(who, id) {
      const type = metadata.normalizeOrderSubtype(card(id)).cardType;
      if (type === 'セットオーダー') who.setOrderPlayed = true;
      else who.normalOrderPlayed = true;
      (who.playedOrderNames ??= []).push(name(id));
    }
    function normalOrderRule(index, sourceZone = 'hand') {
      if (!['hand', 'drop'].includes(sourceZone)) return null;
      const side = state.turn, who = state[side], id = who[sourceZone][index];
      const order = metadata.normalizeOrderSubtype(card(id));
      if (state.phase !== 'main' || state.result || order.cardType !== 'ノーマルオーダー' || !canPlayOrder(who, id) ||
        !(Number(order.grade) <= grade(who, 'vanguard'))) return null;
      const program = enabled() ? compiler.compileNormalOrder(order.effect) : { steps: [] };
      if (!program || (sourceZone === 'drop' && !program.fromDrop) || (program.vanguardName && name(who.field.vanguard) !== norm(program.vanguardName)) ||
        !runtime.canPayOpeningCosts(program.steps, { ...who, [sourceZone]: who[sourceZone].filter((_, i) => i !== index) }, cards)) return null;
      return { id, side, event: 'normalOrder', slot: sourceZone === 'drop' ? 'drop:' + index : 'normalOrder', kind: 'program', title: sourceZone === 'drop' ? 'ドロップからオーダーをプレイ' : 'オーダーをプレイ', normalIndex: index, sourceZone, program, optional: sourceZone === 'drop' };
    }
    async function run(rule, choose) {
      state.skillMotions = [];
      const side = rule.side, original = state[side];
      const current = rule.event === 'normalOrder' ? normalOrderRule(rule.normalIndex, rule.sourceZone) : available(rule.event, {
        side, slot: rule.slot, targetSlot: rule.targetSlot, rideFrom: rule.rideFrom,
        battleEndEffects: rule.battleEndEffects, attackerId: rule.attackerId, attackerSlot: rule.attackerSlot, attackerSide: rule.attackerSide, attackerGrade: rule.attackerGrade, targetGrade: rule.targetGrade, boostId: rule.boostId, enterFrom: rule.enterFrom, discard: rule.discard
      })
        .find(candidate => candidate.id === rule.id && candidate.kind === rule.kind && candidate.text === rule.text &&
          candidate.ridden === rule.ridden && candidate.pendingEffect === rule.pendingEffect &&
          candidate.rideDiscard === rule.rideDiscard && candidate.guardianEntry === rule.guardianEntry);
      if (!current || current.id !== rule.id || current.side !== side) return false;
      rule = current;
      const own = structuredClone(original), enemy = structuredClone(state[other(side)]), entries = [], motions = [];
      const ridden = state.ridden?.side === side ? state.ridden : null;
      let riddenSoulIndex = ridden?.soulIndex;
      if (rule.event === 'normalOrder') own[rule.sourceZone].splice(rule.normalIndex, 1);
      let pendingTurns = [], battleEndSteps = [], guardianBonus = 0;
      const option = (id, index, zone, extra = {}) => ({ id, index, zone, side, label: card(id).name || id, ...extra });
      async function pick(title, options, optional = false, finishLabel) { if (!options.length) return null; const choice = await choose(title, options, optional, finishLabel); return options.includes(choice) && !choice.disabled ? choice : null; }
      async function spend(op, n) { for (let k = 0; k < n; k++) { const zone = op === 'sb' ? 'soul' : 'damage'; const opts = own[zone].map((id, index) => option(id, index, zone)).filter(o => op === 'sb' || !own.damageDown.has(o.index)); const x = await pick((op === 'sb' ? 'ソウルブラスト' : 'カウンターブラスト') + '：' + (k + 1) + '/' + n, opts); if (!x) return false; if (op === 'sb') { if (Number.isInteger(riddenSoulIndex)) { if (x.index === riddenSoulIndex) riddenSoulIndex = null; else if (x.index < riddenSoulIndex) riddenSoulIndex--; } motions.push({ side, id: x.id, from: 'soul', to: 'drop' }); own.drop.push(...own.soul.splice(x.index, 1)); } else own.damageDown.add(x.index); } return true; }
      function retire(who, slots, to = 'drop', batch) {
        for (const slot of slots) {
          const id = who.field[slot];
          if (!id || who.locked.has(slot) || (who === enemy && protectedRear(who, slot)) || (to === 'bind' && !canBind(id))) continue;
          motions.push({ side: who === own ? side : other(side), id, from: slot, to, pileIndex: who[to].length, batch });
          resetSlot(who, slot);
          who[to].push(id);
          delete who.field[slot];
          delete who.turnPower[slot];
          delete who.critical[slot];
          who.rested.delete(slot);
          if (who.usedAbilities) delete who.usedAbilities[slot];
          if (who.release) delete who.release[slot];
        }
      }
      function stand(slot) {
        if (own.rested.delete(slot)) { motions.push({ side, id: own.field[slot], slot, stand: true }); if (slot === 'vanguard' && state.phase === 'battle') own.vanguardStoodTurn = state.turnNumber; }
      }
      async function calls(max, filter, bonus) {
        let total = 0;
        const grades = new Set();
        for (let n = 0; n < max; n++) {
          const opts = own.drop.map((id, index) => option(id, index, 'drop'))
            .filter(o => /ユニット/.test(card(o.id).cardType || '') && filter(card(o.id), total, grades));
          const finishLabel = n ? n + '枚でコールを確定' : 'コールせずに終了';
          const x = await pick('ドロップからコール（最大' + max + '枚）', opts, true, finishLabel);
          if (!x) break;
          const slot = await pick('コールするサークル', rear.filter(s => !own.locked.has(s)).map(s => ({ slot: s, side, label: s })));
          if (!slot) return false;
          own.drop.splice(x.index, 1);
          retire(own, [slot.slot]);
          resetSlot(own, slot.slot);
          motions.push({ side, id: x.id, from: 'drop', to: slot.slot, summon: true });
          own.field[slot.slot] = x.id;
          entries.push({ side, slot: slot.slot, id: x.id });
          own.rested.delete(slot.slot);
          own.turnPower[slot.slot] = bonus;
          total += Number(card(x.id).grade);
          grades.add(Number(card(x.id).grade));
        }
        return true;
      }
      if (rule.kind === 'program') {
        const result = await runtime.execute(rule, {
          own, enemy, side, state, cards, pick, option, retire, stand, entries, resetSlot, grade, names, hasRace, motions, canRestOrder, protectedRear, canBind,
          power: slot => getPower?.(original, slot) ?? Number(card(original.field[slot]).power || 0), calledByVanguard, rezVanguard, hasMoon, isSentinel
        });
        if (!result) return false;
        ({ pendingTurns, battleEndSteps, riddenSoulIndex, guardianBonus } = result);
      } else if (rule.kind === 'ras-attack') {
        const batch = {};
        retire(own, ['frontLeft', 'frontRight'], 'drop', batch);
        retire(enemy, ['frontLeft', 'frontRight'], 'drop', batch);
        own.turnPower[rule.slot] = (own.turnPower[rule.slot] || 0) + 10000;
        own.rasPending = true;
      }
      else if (rule.kind === 'ras-end' || rule.kind === 'ras-divine') {
        if (!await spend('cb', 1)) return false;
        if (rule.kind === 'ras-end') { retire(own, ['backLeft', 'backCenter', 'backRight']); retire(enemy, ['backLeft', 'backCenter', 'backRight']); own.rasPending = false; own.rasStood = state.turnNumber; }
        stand(rule.slot); own.driveDelta = (own.driveDelta || 0) + (rule.kind === 'ras-end' ? -2 : 2);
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
        if (['retire', 'bind', 'remove'].includes(e.op)) for (let i = 0; i < e.count; i++) { const choices = rear.filter(s => enemy.field[s] && !enemy.locked.has(s) && !protectedRear(enemy, s) && (e.op !== 'bind' || canBind(enemy.field[s]))).map(s => option(enemy.field[s], null, 'field', { side: other(side), slot: s })); if (!choices.length) break; const x = await pick('対象のリアガード', choices); if (!x) return false; retire(enemy, [x.slot], { retire: 'drop', bind: 'bind', remove: 'removed' }[e.op]); }
      } else return false;
      if (rule.divine) own.divineUsed = true;
      if (rule.event === 'normalOrder') {
        recordOrderPlay(own, rule.id);
        if (!rule.program.bindPlayed) {
          own.drop.push(rule.id);
          motions.unshift({ side, id: rule.id, from: rule.sourceZone, index: rule.normalIndex, to: 'drop' });
        }
      }
      if (rule.once) {
        const source = rule.orderIndex == null ? own : own.order[rule.orderIndex];
        const key = rule.orderIndex == null ? markKey(rule) : rule.text;
        (source.skillUsed ??= {})[key] = state.turnNumber;
      }
      if (pendingTurns.length) state.extraTurns = [...pendingTurns, ...(state.extraTurns || [])];
      if (battleEndSteps.length) rule.battleEndEffects.push({ side, id: rule.id, slot: rule.slot, text: rule.text, steps: battleEndSteps, event: rule.event === 'boost' ? 'boostEnd' : 'battleEnd' });
      if (rule.pendingEffect) rule.battleEndEffects.splice(rule.battleEndEffects.indexOf(rule.pendingEffect), 1);
      if (rule.rideDiscard) rule.rideDiscard.resolved = true;
      if (rule.guardianEntry) {
        rule.guardianEntry.shieldBonus = (rule.guardianEntry.shieldBonus || 0) + guardianBonus;
        rule.guardianEntry.resolved = true;
        if (state.guarding) state.guarding.handGains = (state.guarding.handGains || 0) + motions.filter(motion => motion.to === 'hand').length;
      }
      for (const entry of entries) {
        recordAbilityCall(own, entry.slot, rule.id, rule.slot === 'vanguard' && rule.event !== 'ridden');
      }
      state.skillDiscards = motions.filter(m => m.from === 'hand' && m.to === 'drop' && !m.guardian).map(m => ({ id: m.id, index: m.pileIndex ?? own.drop.lastIndexOf(m.id) }));
      state.skillMotions = motions;
      state.skillEntries = [...new Map(entries.map(entry => [entry.side + '|' + entry.slot, entry])).values()];
      Object.assign(original, own);
      Object.assign(state[other(side)], enemy);
      if (ridden && state.ridden === ridden) ridden.soulIndex = riddenSoulIndex;
      state.log.push(card(rule.id).name + '：' + rule.title);
      if (!original.deck.length) state.result = side === 'player' ? '山札切れで敗北' : '相手の山札切れ';
      return true;
    }
    function modifiers(who, slot) { return enabled() ? (who.skillModifiers?.[slot] || []) : []; }
    const isHitPrevented = (who, slot) => modifiers(who, slot).some(modifier => modifier.preventHit);
    const hasPerfectGuard = (id, source) => enabled() && programs(card(id).effect).some(program => program.ok && program.event === 'guardianEnter' && !program.condition &&
      (!program.enterFrom || program.enterFrom === source) && program.steps.some(step => step.op === 'preventHit') &&
      !program.steps.some(step => ['cost', 'chooseCost'].includes(step.op)));
    function grade(who, slot) { return Number(card(who.field[slot]).grade || 0) + modifiers(who, slot).reduce((n, m) => n + (m.grade || 0), 0); }
    function bonus(who, slot, stat) {
      let value = modifiers(who, slot).reduce((n, m) => n + (m[stat] || 0), 0);
      if (enabled() && stat === 'power' && state[state.turn] === who) {
        if (hasOp(who.field.vanguard, 'veritasAura')) value += 5000;
        if (slot !== 'vanguard' && called(who, slot) && name(who.field[slot]).includes('幻真獣') && orderEffects(who, 'moonAura').length) value += 5000;
      }
      if (stat === 'power') value += markedRearEffects(who, slot).reduce((sum, step) => sum + step.power, 0);
      if (enabled() && stat === 'power' && slot.startsWith('front') && state[state.turn] === who) {
        for (const [source, id] of Object.entries(who.field)) {
          if (who.locked.has(source)) continue;
          for (const p of programs(card(id).effect)) if (p.ok && p.event === 'continuous' && compiler.matchesZone(p.zones, source)) for (const e of p.steps) if (e.op === 'gaugeAura') value += (who.gauge || []).filter(id => card(id).name === e.name).length * e.amount;
        }
      } return value;
    }
    function drive(who, slot) { const base = modifiers(who, slot).findLast(m => m.driveBase != null)?.driveBase ?? (name(who.field[slot]) === veritas ? 3 : grade(who, slot) >= 3 ? 2 : 1); return Math.max(0, base + bonus(who, slot, 'drive') + (slot === 'vanguard' ? (who.driveDelta || 0) : 0)); }
    function canAttackRear(who, slot) { return modifiers(who, slot).some(m => m.rearAttack); }
    function endBattle() {
      for (const who of [state.player, state.opponent]) for (const slot of Object.keys(who.skillModifiers || {})) {
        who.skillModifiers[slot] = who.skillModifiers[slot].filter(modifier => modifier.duration !== 'battle');
      }
    }
    function endTurn(ended) {
      endBattle();
      for (const who of [state.player, state.opponent]) for (const slot of Object.keys(who.skillModifiers || {})) who.skillModifiers[slot] = who.skillModifiers[slot].filter(m => m.duration !== 'turn' && !(m.duration === 'enemyEnd' && m.owner !== ended));
      const next = (state.extraTurns || []).shift(); state.activeExtra = next || null;
      if (next && state[next.side].field[next.slot] === next.sourceId) { const who = state[next.side]; who.skillModifiers ??= {}; (who.skillModifiers[next.slot] ??= []).push({ drive: next.drive, duration: 'turn', owner: next.side }); }
      return next?.side || (ended === 'player' ? 'opponent' : 'player');
    }
    function diagnostics(id) { return programs(card(id).effect).filter(p => !p.ok).map(p => ({ text: p.text, reason: p.reason, rest: p.rest, message: compiler.failureMessage(p) })); }
    return {
      names, persona, onRide, granted, available, canPlayOrder, recordOrderPlay, normalOrderRule, run, resetSlot, grade, bonus, drive, canAttackRear, endBattle, endTurn, diagnostics, programs, suppressesCalledAuto, allowsRide, gainsBoostIntercept, gainsBoost, gainsIntercept, orderShield, protectedRear, canBind, isHitPrevented, hasPerfectGuard, isSentinel, recordAbilityCall,
      cannotAttack: (who, slot) => modifiers(who, slot).some(m => m.cannotAttack), blocksSentinels: (who, slot) => modifiers(who, slot).some(m => m.blockSentinels)
    };
  }
  return { create };
})();
if (typeof module !== 'undefined') module.exports = MissionSkillEngine;
