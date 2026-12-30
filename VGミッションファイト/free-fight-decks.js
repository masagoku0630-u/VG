const FreeFightDecks = (() => {
  const formats = ['D', 'V', 'P'];
  const categories = {recipe:'再現デッキ', trial:'構築済みデッキ', own:'自分で作成したデッキ'};
  const sessionKey = 'vg.freeFight.npc.v2';
  const counted = cards => Object.entries(cards || {}).map(([cardNumber, quantity]) => ({cardNumber, quantity}));
  const entries = cards => Object.values(cards || {}).filter(Boolean).map(cardNumber => ({cardNumber, quantity:1}));

  function normalize(row, category, cards) {
    const editor = row.editorDeck || row;
    const regulation = LearnFormats.forRecipe(row);
    const format = formats.find(key => LearnFormats.get(key).label === regulation);
    if (!format || row.draft) return null;
    const recipe = {
      title: category === 'recipe' ? row.title : '',
      nation: row.nation || editor.nation,
      rideDeck: row.rideDeck?.length ? row.rideDeck : entries(editor.ride),
      mainDeck: row.mainDeck?.length ? row.mainDeck : counted(editor.main),
      gDeck: row.gDeck?.length ? row.gDeck : row.gZone?.length ? row.gZone : counted(editor.g)
    };
    if ([recipe.rideDeck, recipe.mainDeck, recipe.gDeck].some(list => list.some(e => !cards.has(e.cardNumber) ||
      !Number.isInteger(e.quantity ?? 1) || (e.quantity ?? 1) < 1 || (e.quantity ?? 1) > 100) ||
      list.reduce((sum, e) => sum + (e.quantity ?? 1), 0) > 100)) return null;
    const board = LearnFight.prepare(recipe, cards, LearnFormats.get(format));
    if (!board) return null;
    return {
      id: category + ':' + (row.recipeId || row.id), category, format, board,
      name: row.title || row.name, character: row.character
    };
  }

  async function loadTrials(cards) {
    const rows = await VGTemplateStore.load('trial');
    return rows.filter(VGTemplateStore.isListedTrial).map(row=>normalize(row,'trial',cards)).filter(Boolean);
  }

  async function load() {
    const catalog = MissionData.cards().then(rows=>new Map(rows.map(card=>[card.cardId,card])));
    const sources = Promise.allSettled([
      VGRecipeStore.load(),
      catalog.then(loadTrials),
      VGDeckStore.load()
    ]);
    const [cards, results] = await Promise.all([catalog, sources]);
    const decks = [], unavailable = [];
    Object.keys(categories).forEach((category, index) => {
      const result = results[index];
      if (result.status === 'rejected') unavailable.push(categories[category]);
      else for (const row of result.value) {
        const deck = category==='trial' ? row : normalize(row, category, cards);
        if (deck) decks.push(deck);
      }
    });
    return {cards, decks, unavailable};
  }

  function onlineDeck(deck) {
    const expandBoard = rows => rows.flatMap(row => Array(row.count).fill(row.cardId));
    return {
      name: deck.name, format: deck.format, starter: deck.board.field.vanguard,
      main: expandBoard(deck.board.remainingMain), ride: expandBoard(deck.board.remainingRide), g: expandBoard(deck.board.gDeck || [])
    };
  }

  return {formats, categories, sessionKey, load, loadTrials, onlineDeck};
})();
