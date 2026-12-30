const LearnFight = (() => {
  const portraits = {
    "明導アキナ": [
      "../VGデッキ作成/キャラクター画像/明導アキナ/明導アキナ.webp",
      "../VGデッキ作成/キャラクター画像/明導アキナ/場面写/アキナ&レザエル.webp"
    ],
    "員弁ナオ": [
      "../VGデッキ作成/キャラクター画像/員弁ナオ/員弁ナオ.webp",
      "../VGデッキ作成/キャラクター画像/員弁ナオ/場面写/ナオ.webp"
    ],
    "清蔵タイゾウ": [
      "../VGデッキ作成/キャラクター画像/清蔵タイゾウ/清蔵タイゾウ.webp",
      "../VGデッキ作成/キャラクター画像/清蔵タイゾウ/場面写/タイゾウ.webp"
    ],
    "西塔ミコト": [
      "../VGデッキ作成/キャラクター画像/西塔ミコト/西塔ミコト.webp",
      "../VGデッキ作成/キャラクター画像/西塔ミコト/場面写/ミコト.webp"
    ],
    "伊勢木マサノリ": [
      "../VGデッキ作成/キャラクター画像/伊勢木マサノリ/伊勢木マサノリ.webp",
      "../VGデッキ作成/キャラクター画像/伊勢木マサノリ/場面写/マサノリ.webp"
    ],
    "呼続スオウ": [
      "../VGデッキ作成/キャラクター画像/呼続スオウ/場面写/呼続スオウ.webp",
      "../VGデッキ作成/キャラクター画像/呼続スオウ/場面写/スオウ.webp"
    ],
    "明導ヒカリ(未来)": [
      "../VGデッキ作成/キャラクター画像/明星エリカ/明導ヒカリ(未来).webp",
      "../VGデッキ作成/キャラクター画像/明星エリカ/場面写/ヒカリ(未来).webp"
    ],
    "藍川クオン": [
      "../VGデッキ作成/キャラクター画像/藍川クオン/藍川クオン.webp",
      "../VGデッキ作成/キャラクター画像/藍川クオン/場面写/クオン.webp"
    ],
    "黒崎キョウマ": [
      "../VGデッキ作成/キャラクター画像/黒崎キョウマ/黒崎キョウマ.webp",
      "../VGデッキ作成/キャラクター画像/黒崎キョウマ/場面写/キョウマ.webp"
    ],
    "向江ジンキ": [
      "../VGデッキ作成/キャラクター画像/向江ジンキ/向江ジンキ.webp",
      "../VGデッキ作成/キャラクター画像/向江ジンキ/場面写/ジンキ.webp"
    ],
    "西園寺ユナ": [
      "../VGデッキ作成/キャラクター画像/西園寺ユナ/西園寺ユナ.webp",
      "../VGデッキ作成/キャラクター画像/西園寺ユナ/場面写/ユナ.webp"
    ],
    "鼎センカ": [
      "../VGデッキ作成/キャラクター画像/鼎センカ/鼎センカ.webp",
      "../VGデッキ作成/キャラクター画像/鼎センカ/場面写/センカ.webp"
    ],
    "明導ヒカリ": [
      "../VGデッキ作成/キャラクター画像/明導ヒカリ/明導ヒカリ.webp",
      "../VGデッキ作成/キャラクター画像/明導ヒカリ/場面写/ヒカリ.webp"
    ],
    "シヴィルト(ナオ)": [
      "../VGデッキ作成/キャラクター画像/シヴィルト/シヴィルト(ナオ).webp",
      "../VGデッキ作成/キャラクター画像/シヴィルト/場面写/シヴィルト(ナオ).webp"
    ],
    "御薬袋ミレイ": [
      "../VGデッキ作成/キャラクター画像/御薬袋ミレイ/御薬袋ミレイ.webp",
      "../VGデッキ作成/キャラクター画像/御薬袋ミレイ/場面写/ミレイ.webp"
    ],
    "狐芝ライカ": [
      "../VGデッキ作成/キャラクター画像/狐芝ライカ/狐芝ライカ(Divinez).webp",
      "../VGデッキ作成/キャラクター画像/狐芝ライカ/場面写/ライカ(Divinez).webp"
    ],
    "大倉メグミ": [
      "../VGデッキ作成/キャラクター画像/大倉メグミ/大倉メグミ(デラックス編).webp",
      "../VGデッキ作成/キャラクター画像/大倉メグミ/場面写/メグミ.webp"
    ],
    "ギィ": [
      "../VGデッキ作成/キャラクター画像/ギィ/ギィ.webp",
      "../VGデッキ作成/キャラクター画像/ギィ/場面写/ギィ.webp"
    ],
    "八雲カゲツ": [
      "../VGデッキ作成/キャラクター画像/八雲カゲツ/八雲カゲツ.webp",
      "../VGデッキ作成/キャラクター画像/八雲カゲツ/場面写/カゲツ.webp"
    ],
    "六王院スズネ": [
      "../VGデッキ作成/キャラクター画像/六王院スズネ/六王院スズネ.webp",
      "../VGデッキ作成/キャラクター画像/六王院スズネ/場面写/スズネ.webp"
    ],
    "明星エリカ": [
      "../VGデッキ作成/キャラクター画像/明星エリカ/明星エリカ.webp",
      "../VGデッキ作成/キャラクター画像/明星エリカ/場面写/エリカ.webp"
    ],
    "廻間ミチル": [
      "../VGデッキ作成/キャラクター画像/廻間ミチル/廻間ミチル(Divinez).webp",
      "../VGデッキ作成/キャラクター画像/廻間ミチル/場面写/ミチル.webp"
    ],
    "近導ユウユ": [
      "../VGデッキ作成/キャラクター画像/近導ユウユ/近導ユウユ(Divinez).webp",
      "../VGデッキ作成/キャラクター画像/近導ユウユ/場面写/ユウユ.webp"
    ],
    "美夜呼ルカ": [
      "../VGデッキ作成/キャラクター画像/美夜呼ルカ/美夜呼ルカ.webp",
      "../VGデッキ作成/キャラクター画像/美夜呼ルカ/場面写/ルカ.webp"
    ],
    "羽根山ウララ": [
      "../VGデッキ作成/キャラクター画像/羽根山ウララ/羽根山ウララ.webp",
      "../VGデッキ作成/キャラクター画像/羽根山ウララ/場面写/ウララ.webp"
    ],
    "瀬戸トマリ": [
      "../VGデッキ作成/キャラクター画像/瀬戸トマリ/場面写/トマリ.webp",
      "../VGデッキ作成/キャラクター画像/瀬戸トマリ/場面写/トマリ.webp"
    ],
    "石川カナミ": [
      "../VGデッキ作成/キャラクター画像/石川カナミ/石川カナミ.webp",
      "../VGデッキ作成/キャラクター画像/石川カナミ/場面写/カナミ.webp"
    ],
    "石川クルミ": [
      "../VGデッキ作成/キャラクター画像/石川クルミ/石川クルミ.webp",
      "../VGデッキ作成/キャラクター画像/石川クルミ/場面写/クルミ.webp"
    ],
    "明導ヒカリ(幻世界)": [
      "../VGデッキ作成/キャラクター画像/明導ヒカリ/明導ヒカリ(幻世界).webp",
      "../VGデッキ作成/キャラクター画像/明導ヒカリ/場面写/ヒカリ(幻世界).webp"
    ],
    "呼続スオウ(幻影)": [
      "../VGデッキ作成/キャラクター画像/呼続スオウ/呼続スオウ(幻影).webp",
      "../VGデッキ作成/キャラクター画像/呼続スオウ/場面写/スオウ(幻影).webp"
    ],
    "伏見リュウガ": [
      "../VGデッキ作成/キャラクター画像/伏見リュウガ/伏見リュウガ.webp",
      "../VGデッキ作成/キャラクター画像/伏見リュウガ/場面写/リュウガ.webp"
    ],
    "大倉メグミ(幻影)": [
      "../VGデッキ作成/キャラクター画像/大倉メグミ/大倉メグミ(幻影).webp",
      "../VGデッキ作成/キャラクター画像/大倉メグミ/場面写/メグミ(幻影).webp"
    ],
    "伊勢木マサノリ(幻影)": [
      "../VGデッキ作成/キャラクター画像/伊勢木マサノリ/伊勢木マサノリ(幻影).webp",
      "../VGデッキ作成/キャラクター画像/伊勢木マサノリ/場面写/マサノリ(幻影).webp"
    ],
    "狐芝ライカ(幻影)": [
      "../VGデッキ作成/キャラクター画像/狐芝ライカ/狐芝ライカ(幻影).webp",
      "../VGデッキ作成/キャラクター画像/狐芝ライカ/場面写/ライカ(幻影).webp"
    ],
    "ガブエリウス(幻影)": [
      "../VGデッキ作成/キャラクター画像/ガブエリウス/ガブエリウス(幻影).webp",
      "../VGデッキ作成/キャラクター画像/ガブエリウス/場面写/ガブエリウス(幻影).webp"
    ]
  };
  function intro() {
    const {speaker, lines} = learnSetupDialogue;
    return {
      actors: [{name:speaker, image:portraits[speaker][0]}],
      lines: lines.map(text => ({speaker, text}))
    };
  }
  const tipFields = { start: 'ターン開始', ride: 'ライド', main: 'メイン', battle: 'バトル', end: 'エンド', first: '先攻初ターン' };
  async function coach(m, key) {
    const field=tipFields[key] || key;
    const custom = m.dialogue?.[field];
    const personalized = Array.isArray(custom) && !custom.length ? undefined : custom;
    const defaultTip = m.learnRules?.tips?.[field] || learnDialogueDefaults[field];
    if (m.seen.has(key) || (!personalized && !defaultTip)) return;
    m.seen.add(key);
    await speak(m, personalized, defaultTip);
  }
  async function speak(m, value, fallback) {
    const lines = (Array.isArray(value) ? value : [value]).filter(line => typeof line === 'string' && line.trim());
    if (!lines.length && fallback) lines.push(...(Array.isArray(fallback) ? fallback : [fallback]));
    if (!lines.length) return;
    const dialog = document.querySelector('#learn-coach');
    dialog.querySelector('strong').textContent = m.character;
    const image = dialog.querySelector('img');
    image.hidden = !m.face;
    if (m.face) image.src = m.face;
    dialog.querySelector('button').onclick = () => dialog.close();
    for (const line of lines) {
      dialog.querySelector('p').textContent = line;
      dialog.showModal();
      await new Promise(resolve => dialog.addEventListener('close', resolve, { once: true }));
    }
  }
  const entries = list => (list || []).map(e => ({ cardId: e.cardNumber, count: e.quantity ?? 1 }));
  function prepare(recipe, cards, format = LearnFormats.get('D')) {
    const ride = entries(recipe.rideDeck), main = entries(recipe.mainDeck);
    const gDeck = entries(recipe.gDeck);
    const mainCount = main.reduce((total, entry) => total + entry.count, 0);
    if (format.useRideDeck) {
      const starter = ride.find(e => isStarter(cards.get(e.cardId)));
      if (!starter || mainCount < 7 || [...main, ...ride].some(e => !cards.has(e.cardId))) return null;
      if (VGDeckRules.historicRecipe(recipe.title)) {
        const rideCount = ride.reduce((total, entry) => total + entry.count, 0);
        const slots = VGDeckRules.rideLineSlots(cards.get(starter.cardId), recipe.nation);
        if (mainCount !== VGDeckRules.mainTarget(null, false) || rideCount !== slots.length) return null;
      }
      return { field: { vanguard: starter.cardId }, remainingMain: main, remainingRide: ride.filter(e => e !== starter), ride, gDeck };
    }
    const starter = main.find(e => isStarter(cards.get(e.cardId)));
    if (!starter || mainCount < 8 || main.some(e => !cards.has(e.cardId))) return null;
    starter.count--;
    return { field: { vanguard: starter.cardId }, remainingMain: main.filter(e => e.count > 0), remainingRide: [], gDeck };
  }
  function isStarter(card) {
    return String(card?.grade) === '0' && card.cardType === 'ノーマルユニット';
  }
  function asRecipe(deck, characters) {
    const opponentCharacter = characters.get(deck.characterId);
    return {
      recipeId: deck.id, regulation: deck.regulation, character: opponentCharacter?.name || deck.clan,
      title: deck.name, opponentCharacter,
      mainDeck: Object.entries(deck.main).map(([cardNumber, quantity]) => ({ cardNumber, quantity }))
    };
  }
  function opponentGroups(opponents, format) {
    const groups = new Map();
    for (const deck of opponents) {
      const { character: name, opponentCharacter } = deck.recipe;
      const key = opponentCharacter ? 'character:' + opponentCharacter.id : 'name:' + name;
      if (!groups.has(key)) {
        const image = format.registeredDecks
          ? opponentCharacter?.profiles[format.label]?.image
          : portraits[name]?.[0];
        groups.set(key, { name, image, decks: [] });
      }
      groups.get(key).decks.push(deck);
    }
    return [...groups.values()];
  }
  function showOpponents(setup, opponents, onSelect) {
    const field = setup.querySelector('#learn-character-field');
    const rail = field.querySelector('#learn-character-rail');
    const navigation = field.querySelector('.learn-character-navigation');
    const previous = field.querySelector('#learn-character-prev');
    const next = field.querySelector('#learn-character-next');

    field.hidden = opponents.length === 0;
    rail.replaceChildren(...opponents.map(({name, image, decks}, index) => {
      const card = document.createElement('label');
      card.className = 'learn-character-card';
      const input = document.createElement('input');
      input.type = 'radio';
      input.name = 'learn-character';
      input.value = String(index);
      input.checked = index === 0;
      input.onchange = () => {
        onSelect(decks);
        card.scrollIntoView({block: 'nearest', inline: 'nearest'});
      };

      const art = document.createElement('span');
      art.className = 'learn-character-art';
      if (image) {
        const portrait = document.createElement('img');
        portrait.alt = '';
        portrait.decoding = 'async';
        if (index > 3) portrait.loading = 'lazy';
        portrait.onerror = () => portrait.remove();
        portrait.src = image;
        art.append(portrait);
      }
      const caption = document.createElement('span');
      caption.className = 'learn-character-name';
      caption.textContent = name;
      card.append(input, art, caption);
      return card;
    }));
    onSelect(opponents[0]?.decks || []);
    if (field.hidden) return;

    function updateNavigation() {
      const end = rail.scrollWidth - rail.clientWidth;
      navigation.hidden = end <= 1;
      previous.disabled = rail.scrollLeft <= 1;
      next.disabled = rail.scrollLeft >= end - 1;
    }
    function scroll(direction) {
      const [first, second] = rail.children;
      if (!second) return;
      const step = second.getBoundingClientRect().left - first.getBoundingClientRect().left;
      const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
      rail.scrollBy({left: direction * step, behavior});
    }
    previous.onclick = () => scroll(-1);
    next.onclick = () => scroll(1);
    rail.addEventListener('scroll', updateNavigation, {passive: true});
    const resize = new ResizeObserver(updateNavigation);
    resize.observe(rail);
    setup.addEventListener('close', () => resize.disconnect(), {once: true});
    updateNavigation();
  }
  function showDeckChoices(list, decks, displayName) {
    list.closest('fieldset').hidden = decks.length === 0;
    list.replaceChildren(...decks.map(({recipe}, index) => {
      const choice = document.createElement('label');
      choice.className = 'learn-deck-choice';
      const input = document.createElement('input');
      input.type = 'radio';
      input.name = list.id;
      input.value = recipe.recipeId;
      input.checked = index === 0;
      choice.append(input, displayName(recipe));
      return choice;
    }));
    list.scrollTop = 0;
  }
  async function choose(decks, cards, format = LearnFormats.get('D'), trials = []) {
    const setup = document.querySelector('#learn-setup'), player = document.querySelector('#learn-player'),
      enemy = document.querySelector('#learn-enemy');
    const ownStep = setup.querySelector('#learn-player-step'), opponentStep = setup.querySelector('#learn-opponent-step');
    const next = setup.querySelector('#learn-next'), start = setup.querySelector('#learn-start'),
      back = setup.querySelector('#learn-back'), status = setup.querySelector('#learn-status');
    const customDecks = format.registeredDecks;
    const characters = customDecks ? new Map(LearnDeckStore.characters().map(item => [item.id, item])) : null;
    const recipes = customDecks ? decks.map(deck => asRecipe(deck, characters)) : decks;
    const prepared = recipes.filter(r => LearnFormats.forRecipe(r) === format.label)
      .map(recipe => ({ recipe, board: prepare(recipe, cards, format) }))
      .filter(deck => deck.board);
    for (const trial of trials.filter(deck=>LearnFormats.get(deck.format).label===format.label)) {
      prepared.push({recipe:{recipeId:trial.id,title:trial.name,character:trial.character || '構築済みデッキ',trial:true},board:trial.board});
    }
    const opponents = prepared;
    document.querySelector('#learn-player-label').textContent = '自分のデッキ';
    document.querySelector('#learn-enemy-label').textContent = '相手のデッキ';
    const checkedDeck = list => list.querySelector('input:checked')?.value;
    function updateStep() {
      const pickingOpponent = !opponentStep.hidden;
      next.hidden = pickingOpponent;
      back.hidden = start.hidden = !pickingOpponent;
      next.disabled = !checkedDeck(player);
      start.disabled = !pickingOpponent || next.disabled || !checkedDeck(enemy);
      if (pickingOpponent ? checkedDeck(enemy) : checkedDeck(player)) status.textContent = '';
      else if (customDecks) status.textContent = `${format.label}で使える練習用デッキがありません。グレード0のノーマルユニットを含むデッキを登録してください。`;
      else status.textContent = pickingOpponent
        ? '対戦相手に設定できるデッキがありません。'
        : `${format.label}で使えるデッキがありません。`;
    }
    function showStep(pickingOpponent) {
      ownStep.hidden = pickingOpponent;
      opponentStep.hidden = !pickingOpponent;
      updateStep();
      const heading = setup.querySelector(pickingOpponent ? '#learn-character-heading' : '#learn-player-label');
      const fallback = pickingOpponent ? back : setup.querySelector('#learn-return');
      (heading.closest('[hidden]') ? fallback : heading).focus({preventScroll:true});
      setup.scrollTop = 0;
    }
    next.onclick = () => showStep(true);
    back.onclick = () => showStep(false);
    const trialLabel = recipe => '構築済み ／ ' + recipe.title;
    showDeckChoices(player, prepared, recipe => recipe.trial ? trialLabel(recipe) : customDecks ? recipe.title : recipe.character + ' ／ ' + recipe.title);
    showOpponents(setup, opponentGroups(opponents, format), decks => {
      showDeckChoices(enemy, decks, recipe => recipe.trial ? trialLabel(recipe) : customDecks ? recipe.character + ' ／ ' + recipe.title : recipe.title);
    });
    showStep(false);
    await new Promise(resolve => setup.addEventListener('close', resolve, { once: true }));
    const ownId = checkedDeck(player);
    const foeId = checkedDeck(enemy);
    const own = prepared.find(({ recipe }) => recipe.recipeId === ownId);
    const foe = opponents.find(({ recipe }) => recipe.recipeId === foeId);
    const name = foe.recipe.character;
    const opponentCharacter = foe.recipe.opponentCharacter;
    const profile = opponentCharacter?.profiles[format.label];
    const [image, face] = customDecks ? [profile?.image, profile?.image] : portraits[name] || [];
    const aceCards = format.useRideDeck ? foe.board.ride : foe.board.remainingMain;
    const ace = aceCards.map(e => cards.get(e.cardId)).find(c => String(c.grade) === '3')?.name;
    const actors = image ? [{ name, image }] : [];
    const dialogue = (customDecks ? profile?.dialogue : learnDialogue[name]) || {};
    function lines(value, fallback) {
      const entries = (Array.isArray(value) ? value : [value]).filter(text => text?.trim());
      return (entries.length ? entries : [fallback]).map(text => ({ speaker: name, text }));
    }
    return {
      id: 'learn', learn: true, learnRules: format,
      title: (customDecks && !opponentCharacter ? foe.recipe.title : name) + 'とのファイト',
      character: name, face: face || image || '', dialogue, seen: new Set(),
      story: {
        actors, lines: lines(dialogue.対戦前, (ace ? '私の' + ace + 'と' : '') + 'ファイトしよう。'),
        win: { lines: lines(dialogue.プレイヤー勝利, '私の布陣を突破したね。') },
        lose: { lines: lines(dialogue.プレイヤー敗北, '次は私のアタックにどう備える？') }
      },
      choiceDialogue: opponentCharacter ? {
        question: dialogue.再挑戦の確認, retry: dialogue.再挑戦する時, leave: dialogue.ルール紹介へ戻る時
      } : undefined,
      abilities: setup.querySelector('#learn-mode').value === 'on',
      player: own.board, opponent: foe.board
    };
  }
  return { intro, choose, coach, prepare, portrait:name => portraits[name]?.[1] || portraits[name]?.[0] };
})();
