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
    if (format.useRideDeck) {
      const starter = ride.find(e => isStarter(cards.get(e.cardId)));
      if (!starter || main.reduce((n, e) => n + e.count, 0) < 7 || [...main, ...ride].some(e => !cards.has(e.cardId))) return null;
      return { field: { vanguard: starter.cardId }, remainingMain: main, remainingRide: ride.filter(e => e !== starter), ride };
    }
    const starter = main.find(e => isStarter(cards.get(e.cardId)));
    if (!starter || main.reduce((n, e) => n + e.count, 0) < 8 || main.some(e => !cards.has(e.cardId))) return null;
    starter.count--;
    return { field: { vanguard: starter.cardId }, remainingMain: main.filter(e => e.count > 0), remainingRide: [] };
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
  async function choose(decks, cards, format = LearnFormats.get('D')) {
    const setup = document.querySelector('#learn-setup'), player = document.querySelector('#learn-player'),
      enemy = document.querySelector('#learn-enemy'), character = document.querySelector('#learn-character');
    const customDecks = format.registeredDecks;
    const characters = customDecks ? new Map(LearnDeckStore.characters().map(item => [item.id, item])) : null;
    const recipes = customDecks ? decks.map(deck => asRecipe(deck, characters)) : decks;
    const prepared = recipes.filter(r => LearnFormats.forRecipe(r) === format.label)
      .map(recipe => ({ recipe, board: prepare(recipe, cards, format) }))
      .filter(deck => deck.board);
    const opponents = customDecks ? prepared : prepared.filter(({ recipe }) => !/(?:overDress|will\s*\+\s*Dress)/i.test(recipe.title));
    if (customDecks) {
      document.querySelector('#learn-player-label').textContent = '自分のデッキ';
      document.querySelector('#learn-enemy-label').textContent = '相手のデッキ';
      document.querySelector('#learn-character-field').hidden = true;
      character.disabled = true;
    }
    player.replaceChildren(...prepared.map(({ recipe: r }) => new Option(customDecks ? r.title : r.character + ' ／ ' + r.title, r.recipeId)));
    character.replaceChildren(...[...new Set(opponents.map(({ recipe }) => recipe.character))].map(name => new Option(name, name)));
    function update() {
      enemy.replaceChildren(...opponents.filter(({ recipe }) => customDecks || recipe.character === character.value)
        .map(({ recipe: r }) => new Option(customDecks ? r.character + ' ／ ' + r.title : r.title, r.recipeId)));
      document.querySelector('#learn-start').disabled = !player.value || !enemy.value;
      document.querySelector('#learn-status').textContent = enemy.value ? '' : customDecks
        ? `${format.label}で使える練習用デッキがありません。グレード0のノーマルユニットを含むデッキを登録してください。`
        : `${format.label}で対戦できるカード構成の再現デッキがありません。`;
    }
    character.onchange = update;
    update();
    await new Promise(resolve => setup.addEventListener('close', resolve, { once: true }));
    const own = prepared.find(({ recipe }) => recipe.recipeId === player.value);
    const foe = opponents.find(({ recipe }) => recipe.recipeId === enemy.value);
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
      abilities: document.querySelector('#learn-mode').value === 'on', player: own.board, opponent: foe.board
    };
  }
  return { choose, coach, prepare };
})();
