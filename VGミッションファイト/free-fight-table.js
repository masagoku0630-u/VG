const FreeFightTable = (() => {
  const labels = {
    deck:'山札', hand:'手札', ride:'ライドデッキ', g:'Gゾーン', crest:'クレスト',
    frontLeft:'左前列', vanguard:'ヴァンガード', frontRight:'右前列',
    backLeft:'左後列', backCenter:'中央後列', backRight:'右後列',
    guardian:'ガーディアン', damage:'ダメージ', drop:'ドロップ', bind:'バインド',
    soul:'ソウル', order:'オーダー', gauge:'ゲージ', reveal:'チェック', removed:'除外'
  };
  const phaseNames = {ride:'ライドフェイズ', main:'メインフェイズ', battle:'バトルフェイズ', end:'エンドフェイズ'};
  const circles = ['frontLeft', 'vanguard', 'frontRight', 'backLeft', 'backCenter', 'backRight'];
  const front = circles.slice(0, 3);
  const piles = ['deck', 'ride', 'g', 'crest', 'guardian', 'damage', 'drop', 'bind', 'soul', 'order', 'gauge', 'reveal', 'removed'];
  const backImage = 'mission-card-back.webp';

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function button(text, action, {disabled = false, key, className} = {}) {
    const node = element('button', text, className);
    node.type = 'button';
    node.disabled = disabled;
    if (key) node.dataset.focusKey = key;
    node.onclick = action;
    return node;
  }

  function field(text, node, className) {
    const label = element('label', text, className);
    label.append(node);
    return label;
  }

  function select(options, selected) {
    const node = element('select');
    for (const zone of options) node.add(new Option(labels[zone], zone));
    if (options.includes(selected)) node.value = selected;
    return node;
  }

  function number(value, min, max, step = 1) {
    const node = element('input');
    node.type = 'number';
    Object.assign(node, {value, min, max, step, required:true});
    return node;
  }

  function checkbox() {
    const node = element('input');
    node.type = 'checkbox';
    return node;
  }

  function create(mount, catalog, send) {
    let state, selection, actionFocus;
    const openPiles = new Set();
    const mulligan = new Set();
    const cardName = id => catalog.get(id)?.name || id || '裏向きのカード';

    function detail(card) {
      const data = catalog.get(card.id);
      if (!card.id) return;
      const heading = element('h3', cardName(card.id));
      const dialog = element('dialog', '', 'free-panel table-sheet');
      dialog.setAttribute('aria-label', heading.textContent);
      dialog.append(heading);
      if (data?.image) {
        const image = new Image();
        image.src = data.image;
        image.alt = heading.textContent;
        dialog.append(image);
      }
      if (data) {
        const text = [data.ability, data.skill, data.effect, data.effectText, data.text].find(value => typeof value === 'string' && value.trim());
        if (text) {
          const ability = element('p', text);
          ability.style.whiteSpace = 'pre-line';
          dialog.append(ability);
        }
      }
      dialog.append(button('閉じる', () => dialog.close()));
      dialog.addEventListener('close', () => dialog.remove(), {once:true});
      document.body.append(dialog);
      dialog.showModal();
    }

    function useCard(card, index, zone) {
      if (index !== state.you || state.stage === 'ended') { detail(card); return; }
      if (state.abilities && state.stage === 'playing' && state.waitingFor !== null) { detail(card); return; }
      if (state.stage === 'opening') {
        if (zone === 'hand' && !state.players[index].ready) {
          if (mulligan.has(card.key)) mulligan.delete(card.key);
          else mulligan.add(card.key);
          draw();
        } else detail(card);
        return;
      }
      selection = selection?.key === card.key ? null : {zone, key:card.key, id:card.id};
      draw();
    }

    function cardButton(card, index, zone) {
      const name = cardName(card.id);
      const own = index === state.you;
      const pick = button('', () => useCard(card, index, zone), {
        disabled: !card.id && (!own || state.stage !== 'playing'),
        key:'card-' + index + '-' + card.key,
        className:'table-card' + (card.rest ? ' is-rest' : '')
      });
      if (own && (state.stage === 'playing' || zone === 'hand' && state.stage === 'opening')) {
        pick.setAttribute('aria-pressed', String(selection?.key === card.key || mulligan.has(card.key)));
      }
      const data = catalog.get(card.id);
      if (card.down || data?.image) {
        const image = new Image();
        image.src = card.id && data?.image ? data.image : backImage;
        image.alt = '';
        pick.append(image);
      }
      pick.append(element('span', name + (card.down && card.id ? '（裏）' : '') + (card.rest ? '（レスト）' : '')));
      if (Number.isFinite(card.attackPower)) {
        pick.append(element('small', 'P ' + card.attackPower.toLocaleString() + '　☆ ' + card.criticalValue));
      }
      if (card.power || card.critical) pick.append(element('small', [
        card.power ? 'P ' + (card.power > 0 ? '+' : '') + card.power : '',
        card.critical ? '☆ ' + (card.critical > 0 ? '+' : '') + card.critical : ''
      ].filter(Boolean).join('　')));
      return pick;
    }

    function side(index) {
      const player = state.players[index];
      const own = index === state.you;
      const wrapper = element('section', '', 'table-side');
      const heading = element('h3', player.name + ' ');
      const hand = player.piles.hand;
      heading.append(element('small', (own ? '自分' : '相手') + ' ・ 手札 ' +
        (Array.isArray(hand) ? hand.length : hand) + ' ・ ダメージ ' + player.piles.damage.length + ' / 6' +
        (state.format === 'D' ? ' ・ エネルギー ' + player.energy : '')));
      wrapper.append(heading);
      const slots = element('div', '', 'table-circles');
      const attackSlot = state.attack && (index === state.attack.index ? state.attack.from : state.attack.to);
      for (const zone of own ? circles : [...circles].reverse()) {
        const slot = element('div', '', 'table-circle' + (zone === attackSlot ? ' is-attack' : ''));
        slot.append(element('span', labels[zone]));
        const card = player.piles[zone][0];
        if (card) slot.append(cardButton(card, index, zone));
        slots.append(slot);
      }
      wrapper.append(slots);
      const toolbar = element('div', '', 'table-piles');
      for (const zone of piles) {
        if ((state.format !== 'D' && zone === 'ride') || (state.format !== 'P' && zone === 'g' && !player.piles.g.length)) continue;
        const pile = player.piles[zone];
        if (pile == null) continue;
        const key = index + '-' + zone;
        const trigger = button(labels[zone] + ' ' + (Array.isArray(pile) ? pile.length : pile), () => {
          if (zone === 'deck') selection = selection?.zone === zone ? null : {zone};
          else if (openPiles.has(key)) openPiles.delete(key);
          else openPiles.add(key);
          draw();
        }, {
          key, disabled:zone === 'deck' ? state.abilities || !own || !pile || state.stage !== 'playing' : !pile.length
        });
        trigger.setAttribute(zone === 'deck' ? 'aria-pressed' : 'aria-expanded',
          String(zone === 'deck' ? selection?.zone === zone && own : openPiles.has(key)));
        toolbar.append(trigger);
      }
      wrapper.append(toolbar);
      for (const zone of piles) {
        if (!openPiles.has(index + '-' + zone) || !player.piles[zone]?.length) continue;
        const list = element('div', '', 'table-pile-cards');
        list.append(element('span', labels[zone]));
        list.append(...player.piles[zone].map(card => cardButton(card, index, zone)));
        wrapper.append(list);
      }
      if (own) {
        const row = element('div', '', 'table-hand');
        row.setAttribute('aria-label', '自分の手札');
        row.append(...hand.map(card => cardButton(card, index, 'hand')));
        wrapper.append(row);
      }
      return wrapper;
    }

    function sendMove(from, to, key, down = false, bottom = false) {
      return send({type:'move', from, to, key, down, bottom});
    }

    function selectionControls(player) {
      const bar = element('div', '', 'table-status');
      const {zone, key} = selection;
      const card = zone === 'deck' ? null : player.piles[zone].find(card => card.key === key);
      bar.append(element('strong', card ? labels[zone] + ' ・ ' + cardName(card.id) : '山札の一番上'));
      const move = element('div', '', 'table-control');
      const options = Object.keys(labels).filter(to => to !== zone &&
        Object.hasOwn(player.piles, to) && (state.format === 'D' || to !== 'ride') &&
        (state.format === 'P' || to !== 'g' || player.piles.g.length));
      const to = select(options, zone === 'deck' ? 'hand' : zone === 'hand' ? 'drop' : 'hand');
      const down = checkbox(), bottom = checkbox();
      const bottomLabel = field('山札の一番下へ', bottom, 'table-check');
      const downLabel = field('裏向きで置く', down, 'table-check');
      function destination() {
        bottomLabel.hidden = to.value !== 'deck';
        downLabel.hidden = ['deck', 'hand', 'ride', 'reveal'].includes(to.value);
        down.checked = to.value === 'g';
      }
      to.onchange = destination;
      destination();
      move.append(field('移動先', to), downLabel, bottomLabel,
        button('移動', () => sendMove(zone, to.value, key, !downLabel.hidden && down.checked, !bottomLabel.hidden && bottom.checked), {key:'move'}));
      if (card?.id) move.append(button('カード詳細', () => detail(card)));
      bar.append(move);
      if (card && zone !== 'hand') {
        const controls = element('div', '', 'table-control');
        const update = (change, value) => send({type:'card', zone, key, change, value});
        controls.append(button(card.down ? '表にする' : '裏にする', () => update('flip'), {key:'flip'}));
        if (circles.includes(zone) || zone === 'order') {
          controls.append(button(card.rest ? 'スタンド' : 'レスト', () => update('rest'), {key:'rest'}));
        }
        if (circles.includes(zone)) {
          const power = number(card.power, -100_000_000, 100_000_000);
          const critical = number(card.critical, -99, 99);
          controls.append(field('パワー補正', power),
            button('パワー反映', () => { if (power.reportValidity()) update('power', power.valueAsNumber); }),
            field('クリティカル補正', critical),
            button('クリティカル反映', () => { if (critical.reportValidity()) update('critical', critical.valueAsNumber); }));
        }
        bar.append(controls);
      }
      return bar;
    }

    function battlePrompt(prompt) {
      const panel = element('fieldset', '', 'table-prompt');
      panel.append(element('legend', prompt.title));
      if (!prompt.multiple) {
        for (const [index, option] of prompt.options.entries()) {
          panel.append(button(option.label + (option.context ? '（' + option.context + '）' : ''),
            () => send({type:'choose', values:[index]}), {key:'answer-' + index}));
        }
        if (prompt.optional) panel.append(button(prompt.skipLabel || '使わない', () => send({type:'choose', values:[]}), {key:'skip'}));
        return panel;
      }
      const choices = prompt.options.map((option, index) => {
        const check = checkbox();
        const caption = option.label + (option.context ? '（' + option.context + '）' : '') +
          (Number.isFinite(option.shield) ? ' シールド ' + option.shield.toLocaleString() : '');
        panel.append(field(caption, check, 'table-check'));
        return {check, index};
      });
      const confirm = button('ガードを確定', () => send({type:'choose', values:choices.filter(item => item.check.checked).map(item => item.index)}), {
        key:'guard-confirm', className:'primary', disabled:true
      });
      for (const {check} of choices) check.onchange = () => {
        confirm.disabled = !choices.some(item => item.check.checked);
      };
      panel.append(confirm, button(prompt.skipLabel || '選ばない', () => send({type:'choose', values:[]}), {key:'skip'}));
      return panel;
    }

    function abilityControls(bar) {
      if (state.notices.length) {
        const log = element('ul', '', 'table-events');
        for (const notice of state.notices) log.append(element('li', notice));
        bar.append(log);
      }
      if (state.prompt) bar.append(battlePrompt(state.prompt));
      else if (state.waitingFor !== null) {
        bar.append(element('strong', state.players[state.waitingFor].name + 'の選択を待っています。'));
      }

      const controls = element('div', '', 'table-control');
      const menu = state.menu;
      if (menu) {
        controls.append(button(state.phase === 'end' ? 'ターンを渡す' : '次のフェイズへ',
          () => send({type:'advance'}), {className:'primary', key:'advance'}));
      }
      controls.append(button('投了', () => { if (confirm('このファイトを投了しますか？')) send({type:'concede'}); }));
      bar.append(controls);
      if (!menu) return;

      if (menu.attackers.length && menu.targets.length) {
        const attacker = select(menu.attackers.map(row => row.slot), selection?.zone || 'vanguard');
        const defender = select(menu.targets, 'vanguard');
        const boost = checkbox();
        const updateBoost = () => {
          boost.disabled = !menu.attackers.find(row => row.slot === attacker.value)?.boost;
          if (boost.disabled) boost.checked = false;
        };
        attacker.onchange = updateBoost;
        updateBoost();
        const attack = element('div', '', 'table-control');
        attack.append(field('アタックするユニット', attacker), field('相手のサークル', defender), field('ブースト', boost, 'table-check'),
          button('アタック宣言', () => send({type:'attack', from:attacker.value, to:defender.value, boost:boost.checked}), {key:'attack'}));
        bar.append(attack);
      }

      if (menu.skills.length) {
        const skills = document.createElement('select');
        for (const rule of menu.skills) skills.add(new Option(cardName(rule.id) + ' ・ ' + rule.label, rule.index));
        const group = element('div', '', 'table-control');
        group.append(field('発動できる能力', skills), button('能力を使う', () => send({type:'ability', index:Number(skills.value)}), {key:'ability'}));
        bar.append(group);
      }

      if (!selection) return;
      const own = state.players[state.you];
      const {zone, key} = selection;
      const card = own.piles[zone]?.find(item => item.key === key);
      if (!card) return;
      const cardControls = element('div', '', 'table-control');
      cardControls.append(element('strong', cardName(card.id)), button('カード詳細', () => detail(card)));
      for (const action of menu.cards.filter(item => item.zone === zone && item.index === card.index)) {
        const {type, index} = action;
        if (type === 'call') {
          const to = select(action.destinations);
          cardControls.append(field('コール先', to),
            button('コール', () => send({type, index, slot:to.value}), {key:'call'}));
        } else {
          const label = {ride:'ライド', order:'オーダーをプレイ', swap:'前後のリアガードを入れ替える'}[type];
          cardControls.append(button(label, () => send({type, index, zone, slot:zone}), {key:type}));
        }
      }
      bar.append(cardControls);
    }

    function turnControls() {
      const bar = element('div', '', 'table-status');
      if (state.stage === 'opening') {
        const ready = state.players[state.you].ready;
        bar.append(element('strong', ready ? '相手の手札確定を待っています。' : '手札から引き直すカードを選んでください。'));
        if (!ready) bar.append(button('手札を確定（引き直し ' + mulligan.size + '枚）',
          () => send({type:'mulligan', keys:[...mulligan]}), {key:'mulligan', className:'primary'}));
        return bar;
      }
      if (state.stage === 'ended') {
        bar.append(element('strong', state.winner === state.you ? '勝利' : '敗北'));
        return bar;
      }
      if (state.abilities) {
        bar.append(element('strong', 'ターン ' + state.turnNumber + ' ・ ' + state.players[state.turn].name + ' ・ ' + phaseNames[state.phase]));
        abilityControls(bar);
        return bar;
      }
      const active = state.turn === state.you;
      const other = state.players[1 - state.you];
      const player = state.players[state.you];
      bar.append(element('strong', 'ターン ' + state.turnNumber + ' ・ ' + state.players[state.turn].name + ' ・ ' + phaseNames[state.phase]));
      const controls = element('div', '', 'table-control');
      if (active) controls.append(button(state.phase === 'end' ? 'ターンを渡す' : '次のフェイズへ',
        () => send({type:'advance'}), {disabled:!!state.attack, key:'advance', className:'primary'}));
      controls.append(button('1枚引く', () => sendMove('deck', 'hand'), {key:'draw'}),
        button('山札の上をチェック', () => sendMove('deck', 'reveal'), {key:'check'}),
        button('山札をシャッフル', () => send({type:'shuffle'}), {key:'shuffle'}),
        button('投了', () => { if (confirm('このファイトを投了しますか？')) send({type:'concede'}); }));
      if (state.format === 'D') {
        const energy = number(player.energy, 0, 10);
        controls.append(field('エネルギー', energy),
          button('エネルギー反映', () => { if (energy.reportValidity()) send({type:'energy', value:energy.valueAsNumber}); }));
      }
      bar.append(controls);
      if (state.attack) {
        const {attacker, defender, boost} = state.attack;
        const line = element('div', '', 'table-control');
        line.append(element('strong', cardName(attacker) + ' → ' + cardName(defender) + (boost ? '（ブースト）' : '')));
        if (state.attack.index === state.you) line.append(button('アタックを終了', () => send({type:'attackEnd'}), {key:'attack-end'}));
        bar.append(line);
      } else if (active && state.phase === 'battle') {
        const available = front.filter(zone => player.piles[zone].some(card => !card.down && !card.rest));
        const targets = front.filter(zone => other.piles[zone].some(card => !card.down));
        const attacker = select(available, selection?.zone || 'vanguard'), defender = select(targets, 'vanguard');
        const boost = checkbox(), boostLabel = field('ブースト', boost, 'table-check');
        function booster() {
          const zone = circles[front.indexOf(attacker.value) + 3];
          boost.disabled = !player.piles[zone]?.some(card => !card.down && !card.rest);
          if (boost.disabled) boost.checked = false;
        }
        attacker.onchange = booster;
        booster();
        const attack = element('div', '', 'table-control');
        attack.append(field('アタックするユニット', attacker), field('相手のサークル', defender), boostLabel,
          button('アタック宣言', () => send({type:'attack', from:attacker.value, to:defender.value, boost:boost.checked}),
            {disabled:!available.length || !targets.length, key:'attack'}));
        bar.append(attack);
      }
      if (selection) bar.append(selectionControls(player));
      return bar;
    }

    function draw() {
      if (!state || state.players.length < 2) return;
      const active = document.activeElement;
      if (mount.contains(active)) actionFocus = active.dataset.focusKey;
      mount.replaceChildren(side(1 - state.you), turnControls(), side(state.you));
      if (actionFocus) {
        mount.querySelector('[data-focus-key="' + actionFocus + '"]')?.focus({preventScroll:true});
        actionFocus = null;
      }
    }

    function update(next) {
      if (state?.version === next.version) return;
      state = next;
      if (state.stage !== 'opening' || state.players[state.you].ready) mulligan.clear();
      if (selection?.key && !state.players[state.you].piles[selection.zone]?.some(card =>
        card.key === selection.key && card.id === selection.id)) selection = null;
      draw();
    }

    return {update};
  }

  return {create};
})();
