const FreeFightArena = (() => {
  const sides = ['player', 'opponent'];
  const slots = ['frontLeft', 'vanguard', 'frontRight', 'backLeft', 'backCenter', 'backRight'];
  const oppositeRow = {frontLeft:'backLeft', backLeft:'frontLeft', frontRight:'backRight', backRight:'frontRight'};
  const boosterSlots = {frontLeft:'backLeft', vanguard:'backCenter', frontRight:'backRight'};
  const hidden = '__online_face_down__';

  function cardIds(pile) {
    return Array.isArray(pile) ? pile.map(card => card.id || hidden) : Array(pile || 0).fill(hidden);
  }

  function boardSide(player = {}) {
    const {piles = {}, energy = 0} = player;
    const field = {}, power = {}, critical = {}, rested = new Set(), locked = new Set(), friends = new Set();
    for (const slot of slots) {
      const card = piles[slot]?.[0];
      if (!card) continue;
      field[slot] = card.id || hidden;
      power[slot] = Number(card.attackPower) || 0;
      critical[slot] = card.criticalValue ?? 1;
      if (card.rest) rested.add(slot);
      if (card.down) locked.add(slot);
      if (card.friend) friends.add(slot);
    }
    const zones = {};
    for (const zone of ['deck', 'hand', 'damage', 'soul', 'drop', 'bind', 'removed', 'gauge', 'guardian', 'reveal']) {
      zones[zone] = cardIds(piles[zone]);
    }
    const down = zone => new Set((piles[zone] || []).flatMap((card, index) => card.down ? [index] : []));
    return {
      ...zones, field, power, critical, rested, locked, friends, energy,prison:player.prison||[],arms:player.arms||{},scout:player.scout||[],
      generator:player.generator || piles.crest?.[0]?.id, crest:piles.crest?.[0]?.id,
      rideDeck:cardIds(piles.ride), gDeck:cardIds(piles.g), damageDown:down('damage'), bindDown:down('bind'),
      gFaceUp:new Set((piles.g||[]).flatMap((card,index)=>card.down?[]:[index])),heart:player.heart,ahshaCrest:player.ahshaCrest,
      rideDeckFaceUp:new Set((piles.ride||[]).flatMap((card,index)=>card.down?[]:[index])),
      gaugeDown:down('gauge'),
      order:(piles.order || []).map(card => ({cardId:card.id || hidden, rested:card.rest, faceDown:card.down})),
      markers:player.markers, infiniteMarkers:player.infiniteMarkers, gifts:player.gifts || [],
      ryujuMarkers:new Set(player.ryujuMarkers || []), ryujuMarkerArt:player.ryujuMarkerArt,
      fusedUnits:player.fusedUnits, dressUnits:player.dressUnits
    };
  }

  function connect(code, {controls, update, status}) {
    const {validCode, tokenKey, request, watch} = FreeFightConnection;
    const token = validCode(code) && sessionStorage.getItem(tokenKey(code));
    if (!token) throw Error('フリーファイトのルームに入り直してください。');
    const observer = new AbortController();
    let current, busy = false, failed = false, chat;
    const ownOption = (type, zone, index) => current?.menu?.cards.find(item => item.type === type &&
      (zone === undefined || item.zone === zone) && (index === undefined || item.index === index));
    const board = {
      state:null,
      power:(who, slot) => who.power[slot] || 0,
      hasRideOption:() => !!ownOption('ride'),
      hasStrideOption:() => !!current?.menu?.canStride,
      canRide:(id, fromDeck) => current?.menu?.cards.some(item => item.type === 'ride' &&
        item.zone === (fromDeck ? 'ride' : 'hand') && (fromDeck ? board.state.player.rideDeck : board.state.player.hand)[item.index] === id),
      canCall:index => !!ownOption('call', 'hand', index),
      dressOptions:(index, slot) => ownOption('call', 'hand', index)?.dress?.[slot] || [],
      canSetOrder:index => !!ownOption('order', 'hand', index)?.setOrder,
      rearMoveTarget:slot => ownOption('swap', slot) ? oppositeRow[slot] : null,
      attackers:() => current?.menu?.attackers.map(item => item.slot) || [],
      booster:slot => current?.menu?.attackers.find(item => item.slot === slot)?.boost ? boosterSlots[slot] : null,
      skills:{
        critical:(who, slot) => who.critical[slot] ?? 1,
        isFriend:(who, slot) => who.friends.has(slot),
        normalOrderRule(index) {
          const option = ownOption('order', 'hand', index);
          return option?.setOrder ? null : option;
        }
      },
      validGuardSelection(options, indices) {
        const selected = options.filter(option => indices.includes(option.index) && option.source === 'hand');
        const grades = Math.max(0, ...selected.map(option => option.gradeGroup || 0));
        const minimum = Math.max(0, ...selected.map(option => option.handGroup || 0));
        return new Set(selected.map(option => option.grade)).size >= grades && selected.length >= minimum;
      }
    };

    function accept(next) {
      if (current && next.revision < current.revision) return;
      const previous = current;
      current = next;
      chat?.update(next.chat);
      if (previous?.version === next.version) {
        status(next.note);
        return;
      }
      const result = next.winner == null ? 'ルーム終了' : next.winner === next.you ? '勝利' : '敗北';
      board.state = {
        player:boardSide(next.players[next.you]), opponent:boardSide(next.players[1 - next.you]),
        turn:next.turn === next.you ? 'player' : 'opponent',
        turnNumber:next.turnNumber,
        phase:next.phase || 'setup',
        result:next.stage === 'ended' ? result : ''
      };
      update(next, previous);
    }

    return {
      board, hidden,
      side:index => index === current.you ? sides[0] : sides[1],
      get state() { return current; },
      get disconnected() { return failed; },
      get canAct() { return !failed && current?.stage === 'playing' && !!current.menu; },
      rides:() => (current?.menu?.cards || []).filter(item => item.type === 'ride'),
      abilities:slot => (current?.menu?.skills || []).filter(rule => slot === undefined || rule.slot === slot)
        .map(rule => ({...rule, title:rule.label, onlineIndex:rule.index, event:rule.event || 'main'})),
      async load() {
        const initial = await request(code, {auth:token, signal:AbortSignal.timeout(8000)});
        if (!initial.abilities) throw Error('このルームは現在の盤面に対応していません。ルームを作り直してください。');
        return initial;
      },
      start(initial) {
        chat = FreeFightChat.create(controls, async message => {
          accept(await request(code + '/action', {auth:token, payload:{type:'chat', message}}));
        });
        accept(initial);
        void watch(code, token, observer.signal, {
          revision:() => current.revision,
          update:accept,
          reconnect:() => status('接続が切れました。再接続中…'),
          lost(error) { failed = true; chat.disable(); status(error.message); }
        });
      },
      async send(action) {
        if (busy || failed) return false;
        busy = true;
        try {
          const result = await request(code + '/action', {auth:token, payload:{...action, version:current.version}});
          accept(result);
          return true;
        } catch (error) {
          status(error.message);
          return false;
        } finally { busy = false; }
      },
      async leave() {
        if (!failed && current?.stage !== 'ended') {
          try { await request(code + '/action', {auth:token, payload:{type:'leave'}}); }
          catch (error) {
            if (![401, 404].includes(error.status)) { status(error.message); return false; }
          }
        }
        observer.abort();
        sessionStorage.removeItem(tokenKey(code));
        return true;
      }
    };
  }

  return {connect};
})();
