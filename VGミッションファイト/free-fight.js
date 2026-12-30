(() => {
  const $ = id => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const normalizeCode = value => value.normalize('NFKC').toUpperCase().replace(/[\s-]+/g, '');
  const initialCode = normalizeCode(params.get('room') || '');
  const hosted = document.body.hasAttribute('data-hosted-online');
  const online = hosted || params.get('mode') === 'online' || Boolean(initialCode);
  const {request, tokenKey:roomTokenKey, validCode} = FreeFightConnection;
  const form = $('setup-form'), status = $('setup-status'), format = $('format');
  const start = $('start'), name = $('player-name'), codeInput = $('room-code');
  const entry = $('online-entry'), passcodeForm = $('passcode-form');
  let decks = [];
  let working = false, available = !online, unavailable = [], deckError = '';
  let intent = '', requestedCode = '';
  void FreeFightConnection.syncNpcLearning();

  $('mode-' + (online ? 'online' : 'npc')).setAttribute('aria-current', 'page');
  $('setup-title').textContent = online ? 'オンライン対戦の準備' : 'NPC対戦の準備';
  $('npc-options').hidden = online;
  $('online-options').hidden = !online;
  $('npc-deck').disabled = online;
  name.required = online;
  $('online-note').hidden = !online;
  $('setup-back').hidden = !online;
  if (hosted) {
    $('mode-npc').hidden = true;
    document.querySelector('.free-header > div > a').hidden = true;
    $('local-decks').querySelector('a').hidden = true;
  }

  for (const key of FreeFightDecks.formats) format.add(new Option(LearnFormats.get(key).label, key));
  for (const side of ['own', 'npc']) {
    const category = $(side + '-category');
    for (const [key, label] of Object.entries(FreeFightDecks.categories)) category.add(new Option(label, key));
    category.value = 'trial';
    category.onchange = update;
    $(side + '-deck').onchange = check;
  }
  format.onchange = updateFormat;

  function choices(side) {
    const category = $(side + '-category').value;
    return decks.filter(deck => deck.category === category && deck.format === format.value);
  }

  function selected(side) {
    return choices(side).find(deck => deck.id === $(side + '-deck').value);
  }

  function check() {
    if (form.hidden) return;
    const own = selected('own');
    const npc = online ? null : selected('npc');
    const ready = available && !working && !!own && (online || !!npc);
    start.disabled = !ready;
    $('g-deck-note').hidden = ![own,npc].some(deck=>deck?.board.gDeck?.length);
    if (deckError) return;
    if (!available) status.textContent = 'オンライン対戦サーバーに接続できません。この機能に対応したサイトから開いてください。';
    else if (!own || !online && !npc) status.textContent = 'この種類・レギュレーションで使えるデッキがありません。';
    else status.textContent = '';
    if (unavailable.length) status.textContent += (status.textContent ? ' ' : '') + unavailable.join('・') + 'を読み込めませんでした。';
  }

  function showEntry() {
    intent = '';
    requestedCode = '';
    entry.hidden = !available;
    $('public-online').hidden = available || hosted;
    form.hidden = passcodeForm.hidden = true;
    status.textContent = available ? '' : 'オンライン対戦サーバーに接続できません。';
  }

  function showSetup(operation, target = '', regulation) {
    intent = operation;
    requestedCode = target;
    entry.hidden = passcodeForm.hidden = true;
    form.hidden = false;
    format.disabled = Boolean(regulation);
    if (regulation) format.value = regulation;
    start.textContent = operation === 'join' ? 'ルームに参加' : 'ルームを作る';
    $('online-note').textContent = operation === 'join' ? 'パスコード ' + target : 'ルームを作ると、相手に渡すパスコードが表示されます。';
    updateFormat();
    name.focus();
  }

  function showPasscode() {
    entry.hidden = form.hidden = true;
    passcodeForm.hidden = false;
    status.textContent = '相手から受け取ったパスコードを入力してください。';
    codeInput.focus();
  }

  function update() {
    for (const side of online ? ['own'] : ['own', 'npc']) {
      const input = $(side + '-deck');
      const previous = input.value;
      const list = choices(side);
      input.replaceChildren();
      if (!list.length) input.add(new Option('選べるデッキがありません', ''));
      for (const deck of list) input.add(new Option(deck.character ? deck.character + ' ／ ' + deck.name : deck.name, deck.id));
      if (list.some(deck => deck.id === previous)) input.value = previous;
    }
    $('local-decks').hidden = $('own-category').value !== 'own';
    check();
  }

  function updateFormat() {
    for (const side of online ? ['own'] : ['own','npc']) {
      if (choices(side).length) continue;
      const category = Object.keys(FreeFightDecks.categories).find(key=>decks.some(deck=>deck.category===key && deck.format===format.value));
      if (category) $(side+'-category').value=category;
    }
    update();
  }

  function openArena({code, token}) {
    sessionStorage.setItem(roomTokenKey(code), token);
    const arena = new URL('VG-mission.html', location.href);
    arena.search = new URLSearchParams({free:'online', room:code});
    location.replace(arena);
  }

  async function enter() {
    if (working || !form.reportValidity() || !selected('own')) return;
    working = true;
    check();
    status.textContent = 'ルームに接続中…';
    try {
      const path = intent === 'join' ? requestedCode + '/join' : 'create';
      const connection = await request(path, {payload:{name:name.value, deck:FreeFightDecks.onlineDeck(selected('own'))}});
      openArena(connection);
    } catch (error) {
      working = false;
      check();
      status.textContent = error.message;
    } finally {
      working = false;
    }
  }

  form.onsubmit = event => {
    event.preventDefault();
    if (online) { void enter(); return; }
    const player = selected('own'), opponent = selected('npc');
    if (!player || !opponent) return;
    sessionStorage.setItem(FreeFightDecks.sessionKey, JSON.stringify({
      format:format.value, player:player.board, opponent:opponent.board,
      character:opponent.character || 'NPC',
      learningDecks:{player:player.name, opponent:opponent.name}
    }));
    location.assign('VG-mission.html?free=npc');
  };
  $('choose-create').onclick = () => showSetup('create');
  $('choose-join').onclick = showPasscode;
  $('setup-back').onclick = showEntry;
  const passcodeBack = document.createElement('button');
  passcodeBack.type = 'button';
  passcodeBack.textContent = '戻る';
  passcodeBack.onclick = showEntry;
  passcodeForm.append(passcodeBack);

  async function checkPasscode(value) {
    if (!validCode(value)) throw new Error('パスコードは英数字8文字です。入力を確認してください。');
    const info = await request(value, {signal:AbortSignal.timeout(8000)});
    if (info.stage !== 'waiting') throw new Error('このルームは参加受付を終了しています。');
    return info.format;
  }

  passcodeForm.onsubmit = async event => {
    event.preventDefault();
    const value = normalizeCode(codeInput.value);
    const confirmCode = passcodeForm.querySelector('[type=submit]');
    if (confirmCode.disabled) return;
    confirmCode.disabled = passcodeBack.disabled = true;
    try {
      showSetup('join', value, await checkPasscode(value));
    } catch (error) {
      status.textContent = error.message;
    } finally {
      confirmCode.disabled = passcodeBack.disabled = false;
    }
  };

  $('import-deck').onchange = async event => {
    const input = event.currentTarget;
    if (!input.files[0]) return;
    try {
      await VGDeckStore.importFile(input.files[0]);
      ({decks, unavailable} = await FreeFightDecks.load());
      update();
      status.textContent = 'デッキをこのブラウザに取り込みました。';
    } catch (error) {
      status.textContent = error.message;
    } finally {
      input.value = '';
    }
  };

  (async () => {
    const [data, service] = await Promise.allSettled([
      FreeFightDecks.load(),
      online ? request('health', {signal:AbortSignal.timeout(5000)}) : null
    ]);
    available = !online || service.status === 'fulfilled' && service.value.online === true;
    if (data.status === 'fulfilled') ({decks, unavailable} = data.value);
    else {
      deckError = data.reason.message;
      status.textContent = 'デッキを読み込めませんでした。' + deckError;
      return;
    }
    if (!online) {
      form.hidden = false;
      updateFormat();
      return;
    }
    if (!available || !initialCode) { showEntry(); return; }
    try {
      const saved = sessionStorage.getItem(roomTokenKey(initialCode));
      if (saved) {
        try {
          await request(initialCode, {auth:saved, signal:AbortSignal.timeout(8000)});
          openArena({code:initialCode, token:saved});
          return;
        } catch (error) {
          if (error.status !== 401) throw error;
          sessionStorage.removeItem(roomTokenKey(initialCode));
        }
      }
      showSetup('join', initialCode, await checkPasscode(initialCode));
    } catch (error) {
      showEntry();
      status.textContent = error.message;
    }
  })();
})();
