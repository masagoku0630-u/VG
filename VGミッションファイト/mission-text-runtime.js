/* コンパイル済み命令の実行。渡されたドラフトだけを変更し、成功時に呼び出し元が確定する。 */
const MissionTextRuntime = (() => {
  const rear = ['frontLeft', 'frontRight', 'backLeft', 'backCenter', 'backRight'];
  const compiler = typeof MissionTextCompiler !== 'undefined' ? MissionTextCompiler : require('./mission-text-compiler.js');
  const metadata = typeof VGCardMetadata !== 'undefined' ? VGCardMetadata : require('../VGカードリスト/card-metadata.js');
  const placementZones = { deck: '山札', hand: '手札', drop: 'ドロップ', soul: 'ソウル' };
  const sentinel = card => /(?:^|\n)[ \t]*【永】[ \t]*[:：]?[ \t]*守護者(?:[（(。\s]|$)/u.test(card.effect || '');
  const normalizedName = value => String(value || '').normalize('NFKC').replace(/[\s“”"「」]/g, '');
  const hasKakugetsuMarker = (who, slot, cards) => (who.markers?.[slot] || []).some(id => metadata.isKakugetsuOrder(cards.get(id)));
  const markerDestinations = (who, cards) => rear.filter(slot => !who.locked.has(slot) && !hasKakugetsuMarker(who, slot, cards));
  const automaticSteps = new Set(['draw', 'sc', 'stats', 'rowPower', 'extraTurn', 'extraOptions', 'restrictMagicRest',
    'loseOrderSkill', 'retireBothRows', 'atBattleEnd', 'standSelf', 'standMarkedRear', 'retireSelf', 'orderPlayLimit', 'searchDeckOrderToDrop', 'preventHit', 'discardIfHand', 'moveSelfSoul']);
  function meets(condition, { own, enemy, rule, grade }) {
    if (!condition) return true;
    if (condition.kind === 'gauge') return (own.gauge || []).length >= condition.min;
    if (condition.kind === 'enemyGrade') return grade(enemy, 'vanguard') >= condition.min;
    return condition.kind === 'targetV' && rule.targetSlot === 'vanguard';
  }
  function needsConfirmation(steps, context) {
    return steps.some(step => {
      if (step.op === 'if') return meets(step.condition, context) && needsConfirmation(step.steps, context);
      if (step.op === 'ifMoved') return needsConfirmation(step.steps, context);
      return !automaticSteps.has(step.op);
    });
  }
  function canPayOpeningCosts(steps, who, cards) {
    const available = {
      energy: who.energy || 0, damage: (who.damage?.length || 0) - (who.damageDown?.size || 0),
      hand: who.hand?.length || 0, soul: who.soul?.length || 0
    };
    function payable(list, balance) {
      for (const [index, step] of list.entries()) {
        if (step.op === 'restOrder') continue;
        if (step.op === 'chooseCost') return step.options.some(choice => payable([choice, ...list.slice(index + 1)], { ...balance }));
        // 後続の処理で手札やソウルが増える場合は、解決時の枚数で判定する。
        if (step.op !== 'cost') break;
        if (step.name && (who[step.zone] || []).filter(id => normalizedName(cards.get(id)?.name) === normalizedName(step.name)).length < step.count) return false;
        if (step.placeKakugetsuMarker && (!(who.bind || []).some(id => metadata.isKakugetsuOrder(cards.get(id))) || !markerDestinations(who, cards).length)) return false;
        balance[step.zone] -= step.count;
        if (balance[step.zone] < 0) return false;
      }
      return true;
    }
    return payable(steps, available);
  }
  async function execute(rule, ctx) {
    const { own, enemy, side, state, cards, pick, option, retire, stand, entries, motions } = ctx;
    const conditionContext = { own, enemy, rule, grade: ctx.grade };
    const card = id => cards.get(id) || {}, pendingTurns = [], battleEndSteps = [];
    const ridden = state.ridden?.side === side ? state.ridden : null;
    let riddenSoulIndex = ridden?.soulIndex;
    let moved = 0, guardianBonus = 0;
    function takeFrom(zone, index) {
      if (zone === 'soul' && Number.isInteger(riddenSoulIndex)) {
        if (index === riddenSoulIndex) riddenSoulIndex = null;
        else if (index < riddenSoulIndex) riddenSoulIndex--;
      }
      return own[zone].splice(index, 1);
    }
    const add = (slot, values) => { own.skillModifiers ??= {}; (own.skillModifiers[slot] ??= []).push({ ...values, owner: side }); };
    function shuffleDeck() {
      for (let i = own.deck.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [own.deck[i], own.deck[j]] = [own.deck[j], own.deck[i]];
      }
      motions.push({ side, shuffle: true });
    }
    function draw(count, to = 'hand') {
      if (own.deck.length < count) return false;
      const drawn = own.deck.splice(0, count);
      own[to].push(...drawn);
      for (const id of drawn) motions.push({ side, id, from: 'deck', to });
      return true;
    }
    const name = id => normalizedName(card(id).name);
    const unit = id => /ユニット/.test(card(id).cardType || '');
    const zoneOptions = (zone, filter = () => true, limit = Infinity) => own[zone].slice(0, limit).flatMap((id, index) => filter(id) ? [option(id, index, zone)] : []);
    const circles = () => rear.filter(slot => !own.locked.has(slot)).map(slot => ({ slot, side, label: slot }));
    async function callCard(zone, index, optional = false) {
      const id = own[zone][index]; if (!id || !unit(id)) return false;
      const dest = await pick('コール先のサークル', circles(), optional);
      if (!dest) return false;
      takeFrom(zone, index); retire(own, [dest.slot]); ctx.resetSlot(own, dest.slot);
      own.field[dest.slot] = id; own.rested.delete(dest.slot); delete own.turnPower[dest.slot]; delete own.critical[dest.slot];
      motions.push({ side, id, from: zone, index, to: dest.slot, summon: true }); entries.push({ side, slot: dest.slot, id, enterFrom: zone }); return true;
    }
    function moveCard(zone, chosen, to, reveal = false) {
      own[to].push(...takeFrom(zone, chosen.index));
      motions.push({ side, id: chosen.id, from: zone, index: chosen.index, to, pileIndex: own[to].length - 1, reveal });
    }
    async function revealRide() {
      const chosen = await pick('ライドデッキのレザエルを公開する（任意）', zoneOptions('rideDeck', id => name(id).includes('レザエル') && Number(card(id).grade) === 3), true);
      if (chosen) motions.push({ side, id: chosen.id, from: 'rideDeck', index: chosen.index, to: 'rideDeck', reveal: true });
      return !!chosen || ctx.rezVanguard(own);
    }
    async function topSearch(filter, look = 7) {
      const choices = zoneOptions('deck', () => true, look).map(o => ({ ...o, disabled: !filter(o.id) }));
      const chosen = await pick('山札上' + look + '枚から手札に加える（1枚まで）', choices, true);
      if (chosen) moveCard('deck', chosen, 'hand', true);
      shuffleDeck(); return !!chosen;
    }
    async function recipeStep(op) {
      switch (op) {
        case 'moonToken': return steps([{ op: 'placeOrderToken', name: '月の門' }]);
        case 'ventesta': {
          const found = await topSearch(id => name(id).includes('レザエル') || name(id).includes('幻真獣'));
          if (!found && Number.isInteger(riddenSoulIndex) && own.soul[riddenSoulIndex] === rule.id && circles().length) {
            if (await callCard('soul', riddenSoulIndex, true)) return draw(1, 'soul');
          } return true;
        }
        case 'veritasCall': {
          if (!await steps([{ op: 'call', source: 'ドロップ', minGrade: 2, count: 2, distinctNames: true, optional: true }])) return false;
          const chosen = await pick('追加コスト：自身と同名か幻真獣を捨てる（任意）', zoneOptions('hand', id => name(id) === name(rule.id) || name(id).includes('幻真獣')), true);
          if (!chosen) return true;
          moveCard('hand', chosen, 'drop');
          const choices = circles().length ? zoneOptions('drop', id => unit(id) && Number(card(id).grade) <= 3) : [];
          const target = await pick('ドロップからグレード3以下をコール', choices);
          if (choices.length && !target) return false;
          if (target && !await callCard('drop', target.index)) return false;
          for (const [slot, id] of new Map(entries.map(entry => [entry.slot, entry.id]))) if (own.field[slot] === id) add(slot, { power: 5000, duration: 'turn' });
          return true;
        }
        case 'flavAttack': add(rule.slot, { power: 5000, duration: 'battle' }); return true;
        case 'flavStand': {
          if (own.rested.has(rule.slot) || !own.rested.has('vanguard')) return false;
          const chosenPower = ctx.power(rule.slot);
          const selected = [];
          for (let i = 0; i < 2; i++) {
            const choice = await pick('山札の下に置く幻真獣 ' + (i + 1) + '/2', zoneOptions('drop', id => name(id).includes('幻真獣')).filter(o => !selected.some(s => s.index === o.index)));
            if (!choice) return false; selected.push(choice);
          }
          for (const choice of [...selected].sort((a, b) => b.index - a.index)) own.drop.splice(choice.index, 1);
          for (const choice of selected) { own.deck.push(choice.id); motions.push({ side, id: choice.id, from: 'drop', to: 'deck', index: choice.index }); }
          own.rested.add(rule.slot); stand('vanguard'); add('vanguard', { drive: -3, power: chosenPower, duration: 'turn' }); return true;
        }
        case 'orcadesEnter': {
          if (!await revealRide()) return true;
          const chosen = await pick('山札から守護者以外のノーマルユニットをドロップへ', zoneOptions('deck', id => card(id).cardType === 'ノーマルユニット' && !sentinel(card(id)) && Number(card(id).grade) <= ctx.grade(own, 'vanguard')), true);
          if (chosen) moveCard('deck', chosen, 'drop'); shuffleDeck(); return true;
        }
        case 'orcadesAttack': add(rule.slot, { power: own.divineUsed ? 10000 : 5000, duration: 'battle' }); battleEndSteps.push({ op: 'moveSelfSoul' }, { op: 'draw', count: 1 }); return true;
        case 'imperviousRear': if (await revealRide()) add(rule.slot, { power: ctx.calledByVanguard(own, rule.slot, true) ? 10000 : 5000, duration: 'turn' }); return true;
        case 'imperviousGuard': if (await revealRide()) guardianBonus += rule.enterFrom === 'field' ? 10000 : 5000; return true;
        case 'refistolSearch': {
          const found = await topSearch(id => name(id).includes('レザエル') && Number(card(id).grade) >= 3);
          if (!found && own.damageDown.size) return steps([{ op: 'cc', count: 1 }]); return true;
        }
        case 'refistolAttack': {
          const enhanced = ctx.calledByVanguard(own, rule.slot, true) && own.damage.length >= 4;
          add(rule.slot, { power: enhanced ? 10000 : 5000, duration: 'battle', blockSentinels: enhanced && own.battleCount === 5 }); return true;
        }
        case 'exaltedCall':
          if (own.drop[rule.sourceIndex] !== rule.id) return false;
          if (!await callCard('drop', rule.sourceIndex)) return false;
          if (state.phase === 'battle') add(entries.at(-1).slot, { cannotAttack: true, duration: 'turn' }); return true;
        case 'nilberisEnter': add(rule.slot, { power: 10000, duration: 'turn' }); return true;
        case 'nilberisEnd': {
          if (!await recipeStep('moveSelfSoul') || !draw(1)) return false;
          if (!own.deck.length) return true;
          const choice = await pick('山札の上のカードを置く場所', [option(own.deck[0], 0, 'deck', { label: '山札の上に置く', bottom: false, required: true }), { label: '山札の下に置く', bottom: true, required: true }]);
          if (!choice) return false; if (choice.bottom) own.deck.push(own.deck.shift()); return true;
        }
        case 'noviaEnter': {
          const top = own.deck.slice(0, 3).map((id, index) => option(id, index, 'deck'));
          const battlePhase = state.phase === 'battle';
          const chosen = await pick('山札上3枚から選ぶ（1枚まで）', top.map(o => ({ ...o, disabled: !(Number(card(o.id).grade) <= 3 && (battlePhase || unit(o.id))) })), true);
          if (chosen) { if (battlePhase) moveCard('deck', chosen, 'hand', true); else if (!await callCard('deck', chosen.index)) return false; }
          const remaining = own.deck.splice(0, top.length - (chosen ? 1 : 0));
          while (remaining.length) { const choices = remaining.map((id, index) => option(id, index, 'deck')); const next = await pick('山札の下に置く順番', choices); if (!next) return false; own.deck.push(...remaining.splice(next.index, 1)); } return true;
        }
        case 'noviaAttack': add(rule.slot, { power: 10000, duration: 'battle' }); return true;
        case 'soelBoost': if (!await steps([{ op: 'cc', count: 1 }])) return false; add(rule.slot, { soelEnd: true, duration: 'turn' }); return true;
        case 'soelProtect': {
          if (rule.sourceZone === 'soul') {
            if (own.soul[rule.sourceIndex] !== rule.id) return false;
            moveCard('soul', { id: rule.id, index: rule.sourceIndex }, 'bind');
          } else { if (own.field[rule.slot] !== rule.id) return false; retire(own, [rule.slot], 'bind'); }
          add(rule.targetSlot, { power: own.bind.filter(id => name(id) === name(rule.id)).length >= 3 ? 10000 : 5000, duration: 'battle' }); return true;
        }
        case 'savelusEnter': for (const slot of ['vanguard', 'frontLeft', 'frontRight']) if (own.field[slot] && !own.locked.has(slot)) add(slot, { power: 5000, duration: 'turn' }); return true;
        case 'savelusEnd': if (own.field[rule.slot] !== rule.id) return false; retire(own, [rule.slot], 'bind'); return draw(1);
        case 'featherBoost': if (!await recipeStep('moveSelfSoul')) return false; return steps([{ op: 'unitPower', amount: 2000 }]);
        case 'moveSelfSoul': if (own.field[rule.slot] === rule.id) retire(own, [rule.slot], 'soul'); return true;
        case 'moonCall': return steps([{ op: 'call', source: '山札', nameIncludes: '幻真獣', count: 1, optional: true }]);
        default: return null;
      }
    }
    async function placeOrder(step) {
      const pool = step.sources.flatMap(zone => own[zone].flatMap((id, index) => {
        const found = card(id);
        const eligible = step.magicOnly ? metadata.isMagicOrder(found) : metadata.normalizeOrderSubtype(found).cardType === 'セットオーダー';
        return eligible ? [option(id, index, zone, { label: found.name + '（' + placementZones[zone] + '）', context: placementZones[zone] })] : [];
      }));
      const selected = [];
      for (let i = 0; i < step.count; i++) {
        const choices = pool.filter(value => !selected.includes(value) &&
          (!step.distinctNames || !selected.some(previous => normalizedName(card(previous.id).name) === normalizedName(card(value.id).name))));
        const choice = await pick('オーダーゾーンに置くカード ' + (i + 1) + '/' + step.count, choices, step.optional);
        if (!choice) {
          if (!step.optional) return false;
          break;
        }
        selected.push(choice);
      }
      for (const choice of [...selected].sort((a, b) => b.index - a.index)) takeFrom(choice.zone, choice.index);
      for (const choice of selected) {
        own.order.push({ cardId: choice.id, rested: false });
        motions.push({ side, id: choice.id, from: choice.zone, index: choice.index, to: 'order', orderIndex: own.order.length - 1 });
      }
      const deckOnly = step.sources.length === 1 && step.sources[0] === 'deck';
      if (deckOnly || selected.some(choice => choice.zone === 'deck')) shuffleDeck();
      return !step.drawIfHand || !selected.some(choice => choice.zone === 'hand') || draw(step.drawIfHand);
    }
    async function steps(list) {
      for (const s of list) {
        if (s.op === 'if') {
          if (meets(s.condition, conditionContext)) {
            if (s.steps[0]?.op === 'cost') { const yes = await pick('条件を満たしています。追加コストを支払いますか？', [{ label: '支払う', action: true }, { label: '支払わない', action: false }], true); if (!yes?.action) continue; }
            if (!await steps(s.steps)) return false;
          } continue;
        }
        if (s.op === 'ifMoved') { if (moved && !await steps(s.steps)) return false; continue; }
        if (s.op === 'restOrder') {
          if (!ctx.canRestOrder(own, rule.orderIndex)) return false;
          own.order[rule.orderIndex].rested = true;
          continue;
        }
        if (s.op === 'bindPlayedOrder') {
          own.bind.push(rule.id);
          motions.push({ side, id: rule.id, from: rule.sourceZone, index: rule.normalIndex, to: 'bind' });
          continue;
        }
        if (s.op === 'bindSelf') {
          if (rule.sourceZone !== 'drop' || own.drop[rule.sourceIndex] !== rule.id) return false;
          own.bind.push(...own.drop.splice(rule.sourceIndex, 1));
          motions.push({ side, id: rule.id, from: 'drop', index: rule.sourceIndex, to: 'bind' });
          continue;
        }
        if (s.op === 'placeOrderToken') {
          const choices = [...cards].filter(([, c]) => c.cardType === 'トークンセットオーダー' && normalizedName(c.name) === normalizedName(s.name));
          if (!choices.length) return false;
          const id = choices[0][0];
          own.order.push({ cardId: id, rested: false });
          motions.push({ side, id, from: 'external', to: 'order', orderIndex: own.order.length - 1 });
          continue;
        }
        if (s.op === 'replaceSelfDamage') {
          const index = rule.sourceIndex;
          if (rule.sourceZone !== 'damage' || own.damage[index] !== rule.id || own.damageDown.has(index) || !own.deck.length) return false;
          own.drop.push(...own.damage.splice(index, 1));
          own.damageDown = new Set([...own.damageDown].map(i => i > index ? i - 1 : i));
          motions.push({ side, id: rule.id, from: 'damage', index, to: 'drop', pileIndex: own.drop.length - 1 });
          if (!draw(1, 'damage')) return false;
          continue;
        }
        if (s.op === 'restrictMagicRest') { own.magicRestRestricted = true; continue; }
        if (s.op === 'loseOrderSkill') { (own.order[rule.orderIndex].lostSkills ??= new Set()).add(rule.text); continue; }
        if (s.op === 'placeOrder') { if (!await placeOrder(s)) return false; continue; }
        if (s.op === 'searchOrderToDrop') {
          const range = await pick('カードを探す場所', [
            { label: '山札', zone: 'deck' }, { label: '表のダメージゾーン', zone: 'damage' }, { label: '探さない', zone: null }
          ], true);
          if (!range?.zone) continue;
          const zone = range.zone;
          const choices = own[zone].flatMap((id, index) => {
            const subtype = metadata.normalizeOrderSubtype(card(id)).orderSubtype;
            if (zone === 'damage' && own.damageDown.has(index)) return [];
            return subtype?.split('/').some(value => s.subtypes.includes(value)) ? [option(id, index, zone)] : [];
          });
          const selected = await pick('ドロップに置くカード（1枚まで）', choices, true);
          if (selected) {
            own[zone].splice(selected.index, 1);
            motions.push({ side, id: selected.id, from: zone, index: selected.index, to: 'drop', pileIndex: own.drop.length });
            own.drop.push(selected.id);
            if (zone === 'damage') {
              own.damageDown = new Set([...own.damageDown].map(index => index > selected.index ? index - 1 : index));
              if (!draw(1, 'damage')) return false;
            }
          }
          if (zone === 'deck') shuffleDeck();
          continue;
        }
        if (s.op === 'orderPlayLimit') {
          own.orderPlayLimit = { count: s.count, distinctNames: s.distinctNames };
          continue;
        }
        if (s.op === 'searchOrder') {
          for (let i = 0; i < s.count; i++) {
            const choices = own.deck.map((id, index) => option(id, index, 'deck'))
              .filter(choice => { const order = metadata.normalizeOrderSubtype(card(choice.id)); return metadata.isOrderCardType(order.cardType) && order.orderSubtype?.split('/').includes(s.subtype); });
            const selected = await pick('山札から' + s.subtype + 'カードを探す', choices, s.optional);
            if (!selected) { if (!s.optional) return false; break; }
            own.hand.push(...own.deck.splice(selected.index, 1));
            motions.push({ side, id: selected.id, from: 'deck', to: 'hand', reveal: true });
          }
          shuffleDeck();
          continue;
        }
        if (s.op === 'searchDeckOrderToDrop') {
          for (let i = 0; i < s.count; i++) {
            const choices = own.deck.map((id, index) => option(id, index, 'deck')).filter(o => {
              const order = metadata.normalizeOrderSubtype(card(o.id));
              return metadata.isOrderCardType(order.cardType) && order.orderSubtype?.split('/').some(type => s.subtypes.includes(type));
            });
            const chosen = await pick('山札からドロップに置くカード', choices, s.optional);
            if (!chosen) { if (!s.optional) return false; break; }
            own.drop.push(...own.deck.splice(chosen.index, 1));
            motions.push({ side, id: chosen.id, from: 'deck', index: chosen.index, to: 'drop', pileIndex: own.drop.length - 1 });
          }
          shuffleDeck(); continue;
        }
        if (s.op === 'recoverDrop') {
          for (let i = 0; i < s.count; i++) {
            const vanguardNames = s.differentVanguard ? ctx.names(own.field.vanguard) : [];
            const choices = own.drop.map((id, index) => option(id, index, 'drop')).filter(o =>
              /ユニット/.test(card(o.id).cardType || '') && Number(card(o.id).grade) === s.grade &&
              normalizedName(card(o.id).name).includes(normalizedName(s.nameIncludes)) &&
              !vanguardNames.includes(normalizedName(card(o.id).name)));
            if (!choices.length) break;
            const chosen = await pick('ドロップから手札に加えるカード', choices);
            if (!chosen) return false;
            own.hand.push(...own.drop.splice(chosen.index, 1));
            motions.push({ side, id: chosen.id, from: 'drop', index: chosen.index, to: 'hand' });
          }
          continue;
        }
        if (s.op === 'lookTopDiscard') {
          const choices = own.deck.slice(0, s.look).map((id, index) => option(id, index, 'deck'));
          const selected = [];
          while (selected.length < s.count && selected.length < choices.length) {
            const opts = choices.filter(choice => !selected.includes(choice));
            if (s.optional) opts.push({ label: '選択を終える（' + selected.length + '枚）', done: true });
            const choice = await pick('山札の上から' + choices.length + '枚：ドロップに置くカード（' + selected.length + '/' + s.count + '枚）', opts, s.optional);
            if (!choice || choice.done) { if (!s.optional) return false; break; }
            selected.push(choice);
          }
          if (!s.optional && selected.length < s.count) return false;
          for (const choice of [...selected].sort((a, b) => b.index - a.index)) own.deck.splice(choice.index, 1);
          for (const choice of selected) { motions.push({ side, id: choice.id, from: 'deck', to: 'drop', pileIndex: own.drop.length }); own.drop.push(choice.id); }
          shuffleDeck();
          continue;
        }
        if (s.op === 'lookRaceHandAndDrop') {
          const count = Object.entries(own.field).filter(([slot, id]) => id && !own.locked.has(slot) && ctx.hasRace(id, s.countRace)).length;
          const seen = own.deck.slice(0, count).map((id, index) => option(id, index, 'deck'));
          if (seen.length) {
            const hand = await pick('山札の上から' + seen.length + '枚：手札に加えるカード1枚', seen);
            if (!hand) return false;
            const remaining = seen.filter(o => o !== hand && (ctx.hasRace(o.id, s.dropRace) || metadata.normalizeOrderSubtype(card(o.id)).cardType === 'ノーマルオーダー'));
            const drop = await pick('残りのカードからドロップに置くカード（1枚まで）', remaining, true);
            const selected = drop ? [hand, drop] : [hand];
            for (const choice of selected.sort((a, b) => b.index - a.index)) own.deck.splice(choice.index, 1);
            own.hand.push(hand.id);
            motions.push({ side, id: hand.id, from: 'deck', index: hand.index, to: 'hand' });
            if (drop) {
              own.drop.push(drop.id);
              motions.push({ side, id: drop.id, from: 'deck', index: drop.index, to: 'drop', pileIndex: own.drop.length - 1 });
            }
          }
          shuffleDeck(); continue;
        }
        if (s.op === 'unitPower') {
          const options = Object.entries(own.field).filter(([slot, id]) => id && !own.locked.has(slot) && /ユニット/.test(card(id).cardType || ''))
            .map(([slot, id]) => option(id, null, 'field', { slot }));
          const chosen = await pick('パワーを上げるユニット', options);
          if (!chosen) return false;
          add(chosen.slot, { power: s.amount, duration: 'turn' });
          continue;
        }
        if (s.op === 'preventHit') {
          const choices = Object.entries(own.field).filter(([slot, id]) => id && !own.locked.has(slot))
            .map(([slot, id]) => option(id, null, 'field', { slot, required: true, preferred: slot === rule.targetSlot })).sort((a, b) => Number(b.preferred) - Number(a.preferred));
          if (choices.length) {
            const chosen = await pick('そのバトル中、ヒットされないユニットを選ぶ', choices);
            if (!chosen) return false;
            add(chosen.slot, { preventHit: true, duration: 'battle' });
          }
          continue;
        }
        if (s.op === 'discardIfHand') {
          if (own.hand.length < s.min) continue;
          for (let i = 0; i < s.count && own.hand.length; i++) {
            const chosen = await pick('手札から捨てるカードを選ぶ', own.hand.map((id, index) => option(id, index, 'hand', { required: true })));
            if (!chosen) return false;
            own.drop.push(...own.hand.splice(chosen.index, 1));
            motions.push({ side, id: chosen.id, from: 'hand', index: chosen.index, to: 'drop', pileIndex: own.drop.length - 1 });
          }
          continue;
        }
        if (s.op === 'chooseCost') {
          const labels = { soul: 'ソウルブラスト', damage: 'カウンターブラスト', energy: 'エネルギーブラスト' };
          const options = s.options.filter(cost => canPayOpeningCosts([cost], own, cards));
          if (!options.length) return false;
          const choice = options.length === 1 ? options[0] : (await pick('支払うコストを選択', options.map(cost => ({ label: labels[cost.zone] + '(' + cost.count + ')', cost }))))?.cost;
          if (!choice || !await steps([choice])) return false;
          continue;
        }
        if (s.op === 'cost') {
          if (s.retireSelf && (!rear.includes(rule.slot) || own.field[rule.slot] !== rule.id || own.locked.has(rule.slot))) return false;
          if (s.zone === 'energy') {
            if ((own.energy || 0) < s.count) return false;
            if (s.placeKakugetsuMarker) {
              const choices = own.bind.map((id, index) => option(id, index, 'bind')).filter(o => metadata.isKakugetsuOrder(card(o.id)));
              const chosen = await pick('赫月マーカーにするカード', choices);
              if (!chosen) return false;
              const slots = markerDestinations(own, cards).map(slot => ({ slot, side, label: slot }));
              const destination = await pick('赫月マーカーを置くリアガードサークル', slots);
              if (!destination) return false;
              own.bind.splice(chosen.index, 1);
              own.markers ??= {};
              (own.markers[destination.slot] ??= []).push(chosen.id);
              motions.push({ side, id: chosen.id, index: chosen.index, from: 'bind', to: destination.slot, marker: true });
            }
            own.energy -= s.count;
          } else if (s.zone === 'damage') {
            if (own.damage.length - own.damageDown.size < s.count) return false;
            for (let i = 0; i < s.count; i++) { const x = await pick('裏向きにするダメージ ' + (i + 1) + '/' + s.count, own.damage.map((id, index) => option(id, index, 'damage')).filter(o => !own.damageDown.has(o.index))); if (!x) return false; own.damageDown.add(x.index); }
          } else {
            const choices = () => own[s.zone].map((id, index) => option(id, index, s.zone))
              .filter(o => !s.name || normalizedName(card(o.id).name) === normalizedName(s.name));
            if (choices().length < s.count) return false;
            for (let i = 0; i < s.count; i++) { const x = await pick('ドロップに置くカード ' + (i + 1) + '/' + s.count, choices()); if (!x) return false; motions.push({ side, id: x.id, from: s.zone, index: x.index, to: 'drop', pileIndex: own.drop.length }); own.drop.push(...takeFrom(s.zone, x.index)); }
          }
          if (s.retireSelf) retire(own, [rule.slot]);
          continue;
        }
        if (s.op === 'externalCall') {
          const norm = value => String(value || '').normalize('NFKC').replace(/\s/g, '');
          const ids = card(rule.id).relatedCards?.externalCards || [];
          const eligible = [...cards].filter(([id, c]) => norm(c.name) === norm(s.name) && c.cardType === 'トークン');
          const configured = eligible.filter(([id]) => ids.includes(id));
          const choices = (configured.length ? configured : eligible).map(([id]) => option(id, null, 'external'));
          if (!choices.length) return false;
          const selected = choices.length === 1 ? choices[0] : await pick('使用する外部カードのイラスト', choices);
          if (!selected) return false;
          const used = new Set();
          for (let i = 0; i < s.count; i++) {
            const dest = await pick('外部カードをコールするサークル ' + (i + 1) + '/' + s.count, rear.filter(slot => !own.locked.has(slot) && !used.has(slot) && compiler.matchesRow(s.row, slot)).map(slot => ({ slot, side, label: slot })), s.optional);
            if (!dest) { if (s.optional) break; return false; } used.add(dest.slot);
            retire(own, [dest.slot]); ctx.resetSlot(own, dest.slot); own.field[dest.slot] = selected.id; own.rested.delete(dest.slot); delete own.turnPower[dest.slot]; delete own.critical[dest.slot];
            motions.push({ side, id: selected.id, from: 'external', to: dest.slot, summon: true }); entries.push({ side, slot: dest.slot, id: selected.id, enterFrom: 'external' });
          } continue;
        }
        if (s.op === 'callRiddenSelf') {
          // ライド時にソウルに置かれた当該カードを使う。同名の別カードは候補にしない。
          if (rule.event !== 'ridden' || rule.ridden !== ridden || !Number.isInteger(riddenSoulIndex) || own.soul[riddenSoulIndex] !== rule.id) continue;
          const choices = rear.filter(slot => !own.locked.has(slot) && compiler.matchesRow(s.row, slot)).map(slot => ({ slot, side, label: slot }));
          if (!choices.length) continue;
          const dest = await pick('このカードをコールするサークル', choices);
          if (!dest) return false;
          const index = riddenSoulIndex;
          takeFrom('soul', index);
          retire(own, [dest.slot]);
          ctx.resetSlot(own, dest.slot);
          own.field[dest.slot] = rule.id;
          own.rested.delete(dest.slot);
          delete own.turnPower[dest.slot]; delete own.critical[dest.slot];
          motions.push({ side, id: rule.id, from: 'soul', index, to: dest.slot, summon: true });
          entries.push({ side, slot: dest.slot, id: rule.id, enterFrom: 'soul' });
          continue;
        }
        if (s.op === 'call') {
          const source = { ドロップ: 'drop', 手札: 'hand', 山札: 'deck' }[s.source], grades = new Set(), names = new Set(), selected = []; let total = 0;
          // 選択を先に完了する。コール先から退却したカードを同じ選択の候補に混ぜない。
          const pool = own[source].map((id, index) => option(id, index, source));
          const destinationCount = rear.filter(slot => !own.locked.has(slot) && compiler.matchesRow(s.row, slot)).length;
          const limit = s.optional ? Math.min(s.count, destinationCount) : s.count;
          for (let i = 0; i < limit; i++) {
            const opts = pool.filter(o => !selected.includes(o) && /ユニット/.test(card(o.id).cardType || '') && (!s.normalNonSentinel || (card(o.id).cardType === 'ノーマルユニット' && !sentinel(card(o.id)))) && (s.maxGrade == null || Number(card(o.id).grade) <= s.maxGrade) && (s.minGrade == null || Number(card(o.id).grade) >= s.minGrade) && (!s.nameIncludes || normalizedName(card(o.id).name).includes(normalizedName(s.nameIncludes))) && (!s.distinctNames || !names.has(normalizedName(card(o.id).name))) && (!s.distinctGrade || !grades.has(Number(card(o.id).grade))) && (!s.totalDamage || total + Number(card(o.id).grade) <= own.damage.length));
            const finishLabel = s.optional && s.count > 1 ? (i ? i + '枚でコールを確定' : 'コールせずに終了') : undefined;
            const x = await pick('コールするユニット ' + (i + 1) + '/' + s.count, opts, s.optional, finishLabel);
            if (!x) { if (s.optional) break; return false; }
            selected.push(x); grades.add(Number(card(x.id).grade)); names.add(normalizedName(card(x.id).name)); total += Number(card(x.id).grade);
          }
          const destinations = new Set();
          for (const x of selected) {
            const dest = await pick('コールするサークル', rear.filter(slot => !own.locked.has(slot) && !destinations.has(slot) && compiler.matchesRow(s.row, slot)).map(slot => ({ slot, side, label: slot }))); if (!dest) return false; destinations.add(dest.slot);
            retire(own, [dest.slot]); ctx.resetSlot(own, dest.slot); own.field[dest.slot] = x.id; own.rested.delete(dest.slot); delete own.turnPower[dest.slot]; delete own.critical[dest.slot];
            motions.push({ side, id: x.id, from: source, index: x.index, to: dest.slot, summon: true });
            if (!rule.suppressCalledAuto) entries.push({ side, slot: dest.slot, id: x.id, enterFrom: source });
          }
          for (const x of [...selected].sort((a, b) => b.index - a.index)) own[source].splice(x.index, 1);
          if (source === 'deck') shuffleDeck();
          continue;
        }
        if (s.op === 'rearAttack' || s.op === 'removeRear') {
          const who = s.op === 'rearAttack' ? own : enemy, chosen = new Set();
          for (let i = 0; i < s.count; i++) {
            const opts = rear.filter(slot => who.field[slot] && !who.locked.has(slot) && !chosen.has(slot) && compiler.matchesRow(s.backOnly ? 'back' : s.row, slot) &&
              (who === own || !ctx.protectedRear(who, slot)) && (s.to !== 'bind' || ctx.canBind(who.field[slot]))).map(slot => option(who.field[slot], null, 'field', { side: who === own ? side : (side === 'player' ? 'opponent' : 'player'), slot }));
            if (s.op === 'removeRear' && !opts.length) break;
            const x = await pick('対象のユニット ' + (i + 1) + '/' + s.count, opts, s.optional); if (!x) { if (s.optional) break; return false; } chosen.add(x.slot);
            if (s.op === 'rearAttack') add(x.slot, { rearAttack: true, duration: s.duration }); else retire(who, [x.slot], s.to);
          } continue;
        }
        if (s.op === 'rowPower') { for (const slot of rear.filter(slot => slot.startsWith(s.row) && own.field[slot] && !own.locked.has(slot))) add(slot, { power: s.amount, duration: s.duration }); continue; }
        if (s.op === 'retireBothRows') {
          const slots = rear.filter(slot => compiler.matchesRow(s.row, slot));
          const batch = {};
          retire(own, slots, 'drop', batch); retire(enemy, slots, 'drop', batch); continue;
        }
        if (s.op === 'atBattleEnd') {
          if (!rule.battleEndEffects) return false;
          battleEndSteps.push(...s.steps); continue;
        }
        if (s.op === 'standSelf') { stand(rule.slot); continue; }
        if (s.op === 'standMarkedRear') {
          for (const slot of rear) {
            const id = own.field[slot];
            if (id && !own.locked.has(slot) && hasKakugetsuMarker(own, slot, cards) && ctx.grade(own, slot) === s.grade &&
              normalizedName(card(id).name).includes(normalizedName(s.nameIncludes))) stand(slot);
          }
          continue;
        }
        if (s.op === 'retireSelf') {
          if (rear.includes(rule.slot) && own.field[rule.slot] === rule.id && !own.locked.has(rule.slot)) retire(own, [rule.slot]);
          continue;
        }
        if (s.op === 'retireSelfCost') {
          if (!rear.includes(rule.slot) || own.field[rule.slot] !== rule.id || own.locked.has(rule.slot)) return false;
          retire(own, [rule.slot]); continue;
        }
        if (s.op === 'stats') { add(rule.slot, { ...s }); continue; }
        if (s.op === 'gauge') {
          own.gauge ??= []; moved = 0;
          for (let i = 0; i < s.count; i++) {
            const opts = [...rear.filter(slot => own.field[slot] && !own.locked.has(slot)).map(slot => option(own.field[slot], null, 'field', { slot })), ...own.hand.map((id, index) => option(id, index, 'hand'))];
            const x = await pick('時刻印ゲージに置くカード', opts); if (!x) return false;
            if (x.zone === 'hand') own.hand.splice(x.index, 1); else { ctx.resetSlot(own, x.slot); delete own.field[x.slot]; delete own.turnPower[x.slot]; delete own.critical[x.slot]; own.rested.delete(x.slot); }
            motions.push({ side, id: x.id, from: x.slot || x.zone, index: x.index, to: 'gauge' }); own.gauge.push(x.id); moved++;
          } continue;
        }
        if (s.op === 'extraTurn') { for (let i = 0; i < s.count; i++)pendingTurns.push({ side, sourceId: rule.id, slot: rule.slot, drive: 0, skip: [] }); continue; }
        if (s.op === 'extraOptions') { if (!pendingTurns.length) return false; for (const t of pendingTurns) { t.drive = s.drive; t.skip = s.skip; } continue; }
        if (s.op === 'draw' || s.op === 'sc') { if (!draw(s.count, s.op === 'draw' ? 'hand' : 'soul')) return false; continue; }
        if (s.op === 'cc') {
          if (own.damageDown.size < s.count) return false;
          for (let i = 0; i < s.count; i++) { const x = await pick('表向きにするダメージ', own.damage.map((id, index) => option(id, index, 'damage')).filter(o => own.damageDown.has(o.index))); if (!x) return false; own.damageDown.delete(x.index); } continue;
        }
        const handled = await recipeStep(s.op);
        if (handled === null || !handled) return false;
      } return true;
    }
    return await steps(rule.program.steps) ? { pendingTurns, battleEndSteps, riddenSoulIndex, guardianBonus } : null;
  }
  return { execute, needsConfirmation, canPayOpeningCosts };
})();
if (typeof module !== 'undefined') module.exports = MissionTextRuntime;
