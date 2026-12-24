(() => {
  const $ = id => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const normalizeCode = value => value.normalize('NFKC').toUpperCase().replace(/[\s-]+/g, '');
  const initialCode = normalizeCode(params.get('room') || '');
  const hosted = document.body.hasAttribute('data-hosted-online');
  const online = hosted || params.get('mode') === 'online' || Boolean(initialCode);
  const validCode = code => /^[A-HJ-NP-Z2-9]{8}$/.test(code);
  const service = document.querySelector('meta[name="free-fight-service"]')?.content;
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  const apiBase = new URL(!local && location.protocol === 'https:' && service ? service : '../free-fight-api/', location.href);
  const form = $('setup-form'), status = $('setup-status'), format = $('format');
  const start = $('start'), name = $('player-name'), codeInput = $('room-code');
  const entry = $('online-entry'), passcodeForm = $('passcode-form');
  const roomStatus = $('room-status'), chatStatus = $('chat-status');
  const chatInput = $('chat-message'), chatForm = $('chat-form');
  const roomTokenKey = code => 'vg.freeFight.room.' + code;
  let cards, decks = [], table, code, token, state, watcher;
  let working = false, available = !online, unavailable = [], deckError = '';
  let failed = false, reconnecting = false, intent = '', requestedCode = '';

  $('mode-' + (online ? 'online' : 'npc')).setAttribute('aria-current', 'page');
  $('setup-title').textContent = online ? 'オンライン対戦の準備' : 'NPC対戦の準備';
  $('npc-options').hidden = online;
  $('online-options').hidden = !online;
  $('npc-deck').disabled = online;
  name.required = online;
  $('npc-note').hidden = online;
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
    category.onchange = update;
    $(side + '-deck').onchange = check;
  }
  format.onchange = update;

  function choices(side) {
    const category = $(side + '-category').value;
    return decks.filter(deck => deck.category === category && deck.format === format.value && (online || !deck.g.length));
  }

  function selected(side) {
    return choices(side).find(deck => deck.id === $(side + '-deck').value);
  }

  function check() {
    if (form.hidden) return;
    const own = selected('own');
    const ready = available && !working && !!own && (online || !!selected('npc'));
    start.disabled = !ready;
    if (deckError) return;
    if (!available) status.textContent = 'オンライン対戦サーバーに接続できません。この機能に対応したサイトから開いてください。';
    else if (!own || !online && !selected('npc')) status.textContent = 'この種類・レギュレーションで使えるデッキがありません。';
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
    update();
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
    $('npc-note').hidden = online || format.value !== 'P';
    check();
  }

  async function request(path, {payload, auth, signal} = {}) {
    const headers = {};
    if (auth) headers.Authorization = 'Bearer ' + auth;
    if (payload) headers['Content-Type'] = 'application/json';
    const response = await fetch(new URL(path, apiBase), {
      method:payload ? 'POST' : 'GET', headers, body:payload ? JSON.stringify(payload) : undefined, signal, cache:'no-store'
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result) {
      const error = new Error(result?.message || 'オンライン対戦サーバーに接続できません。');
      error.status = response.status;
      throw error;
    }
    return result;
  }

  function watchStatus() {
    if (failed) return;
    roomStatus.textContent = reconnecting ? '接続が切れました。再接続中…' : state.note;
  }

  function accept(next) {
    if (state && next.revision < state.revision) return;
    state = next;
    watchStatus();
    $('invite').hidden = state.stage !== 'waiting';
    $('table').hidden = state.players.length < 2;
    table.update(state);
    FreeFightChat.render($('chat-log'), state.chat);
    if (state.stage === 'ended' && state.players.length === 1) $('table').hidden = true;
  }

  async function observe(signal) {
    while (!signal.aborted) {
      try {
        const latest = await request(code + '?since=' + state.revision, {auth:token, signal});
        if (signal.aborted) return;
        reconnecting = false;
        accept(latest);
      } catch (error) {
        if (signal.aborted) return;
        if ([401, 404].includes(error.status)) {
          sessionStorage.removeItem(roomTokenKey(code));
          failed = true;
          roomStatus.textContent = error.message;
          chatInput.disabled = chatForm.querySelector('button').disabled = true;
          $('table').inert = true;
          return;
        }
        reconnecting = true;
        watchStatus();
        await new Promise(resolve => setTimeout(resolve, 1600));
      }
    }
  }

  function handleRoom(connection) {
    code = connection.code;
    token = connection.token;
    sessionStorage.setItem(roomTokenKey(code), token);
    const roomPage = new URL(location.href);
    roomPage.search = new URLSearchParams({mode:'online', room:code}).toString();
    history.replaceState(null, '', roomPage);
    $('invite-code').value = code;
    $('setup').hidden = true;
    $('room').hidden = false;
    $('room-title').textContent = 'オンライン対戦 ・ ' + LearnFormats.get(connection.state.format).label;
    table = FreeFightTable.create($('board'), cards, send);
    accept(connection.state);
    watcher = new AbortController();
    void observe(watcher.signal);
  }

  async function send(action) {
    if (failed || working) return;
    working = true;
    try {
      accept(await request(code + '/action', {auth:token, payload:{...action, version:state.version}}));
    } catch (error) {
      roomStatus.textContent = error.message;
    } finally {
      working = false;
    }
  }

  async function enter() {
    if (working || !form.reportValidity() || !selected('own')) return;
    working = true;
    check();
    status.textContent = 'ルームに接続中…';
    try {
      const path = intent === 'join' ? requestedCode + '/join' : 'create';
      const connection = await request(path, {payload:{name:name.value, deck:FreeFightDecks.onlineDeck(selected('own'))}});
      handleRoom(connection);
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
      character:opponent.character || 'NPC'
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
      ({cards, decks, unavailable} = await FreeFightDecks.load());
      update();
      status.textContent = 'デッキをこのブラウザに取り込みました。';
    } catch (error) {
      status.textContent = error.message;
    } finally {
      input.value = '';
    }
  };

  $('copy-invite').onclick = async () => {
    try {
      await navigator.clipboard.writeText(code);
      roomStatus.textContent = 'パスコードをコピーしました。';
    } catch {
      $('invite-code').select();
      roomStatus.textContent = '選択したパスコードをコピーして相手に伝えてください。';
    }
  };
  chatForm.onsubmit = async event => {
    event.preventDefault();
    const message = chatInput.value.trim();
    if (!message || failed) return;
    const sendButton = chatForm.querySelector('button');
    if (sendButton.disabled) return;
    sendButton.disabled = true;
    try {
      accept(await request(code + '/action', {auth:token, payload:{type:'chat', message}}));
      if (chatInput.value.trim() === message) chatInput.value = '';
      chatStatus.textContent = '';
    } catch (error) {
      chatStatus.textContent = error.message;
    } finally {
      sendButton.disabled = failed;
    }
  };
  $('leave-room').onclick = async event => {
    const leave = event.currentTarget;
    if (!failed && ['opening', 'playing'].includes(state.stage) && !confirm('対戦中のルームから退出しますか？')) return;
    leave.disabled = true;
    try {
      if (!failed && state.stage !== 'ended') await request(code + '/action', {auth:token, payload:{type:'leave'}});
    } catch (error) {
      if (![401, 404].includes(error.status)) {
        roomStatus.textContent = error.message;
        leave.disabled = false;
        return;
      }
    }
    watcher?.abort();
    sessionStorage.removeItem(roomTokenKey(code));
    location.assign('?mode=online');
  };

  (async () => {
    const [data, service] = await Promise.allSettled([
      FreeFightDecks.load(),
      online ? request('health', {signal:AbortSignal.timeout(5000)}) : null
    ]);
    available = !online || service.status === 'fulfilled' && service.value.online === true;
    if (data.status === 'fulfilled') ({cards, decks, unavailable} = data.value);
    else {
      deckError = data.reason.message;
      status.textContent = 'デッキを読み込めませんでした。' + deckError;
      return;
    }
    if (!online) {
      form.hidden = false;
      update();
      return;
    }
    if (!available || !initialCode) { showEntry(); return; }
    try {
      const saved = sessionStorage.getItem(roomTokenKey(initialCode));
      if (saved) {
        try {
          const state = await request(initialCode, {auth:saved, signal:AbortSignal.timeout(8000)});
          handleRoom({code:initialCode, token:saved, state});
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
