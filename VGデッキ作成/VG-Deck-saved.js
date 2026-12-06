(() => {
  let cardById = new Map();
  let selectedRegulation = "Dスタンダード";
  const selection = document.getElementById("nation-selection");
  const nationGrid = selection.querySelector(".nation-grid");
  const clanGrid = document.createElement("div");
  clanGrid.className = "nation-grid clan-selection-grid";
  clanGrid.hidden = true;
  for (const clan of VGDeckRules.clans) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "clan-selection-card";
    button.dataset.clan = clan;
    button.textContent = clan;
    clanGrid.append(button);
  }
  selection.append(clanGrid);
  clanGrid.addEventListener("click", event => {
    const button = event.target.closest("[data-clan]");
    if (!button) return;
    const params = { regulation: selectedRegulation, clan: button.dataset.clan };
    const link = document.createElement("a");
    link.href = `VG-Deck-menu.html?${new URLSearchParams(params)}`;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    document.body.append(link);
    link.click();
    link.remove();
  });
  document.querySelectorAll("[data-regulation]").forEach(button => button.addEventListener("click", () => {
    selectedRegulation = button.dataset.regulation;
    const isD = selectedRegulation === "Dスタンダード";
    document.querySelectorAll("[data-regulation]").forEach(item => item.setAttribute("aria-pressed", String(item === button)));
    nationGrid.hidden = !isD;
    clanGrid.hidden = isD;
    selection.querySelector(".selection-title").textContent = isD ? "国家を選択" : "クランを選択";
    selection.querySelector(".selection-description").textContent = isD ? "デッキを作成する国家を選択してください。" : "デッキを作成するクランを選択してください。";
    document.getElementById("selected-regulation").textContent = `${selectedRegulation}：${isD ? "国家" : "クラン"}を選択してください。`;
  }));
  document.querySelectorAll(".nation-card").forEach(button => button.addEventListener("click", () => {
    const link = document.createElement("a");
    link.href = `VG-Deck-menu.html?regulation=${encodeURIComponent(selectedRegulation)}&nation=${encodeURIComponent(button.dataset.nation)}`;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    document.body.append(link);
    link.click();
    link.remove();
  }));
  const savedRegulation = document.getElementById("savedRegulationFilter");
  const savedAffiliation = document.getElementById("savedAffiliationFilter");
  function matchesSavedFilters(deck) {
    const regulation = VGDeckRules.regulation(deck);
    if (savedRegulation.value && regulation !== savedRegulation.value) return false;
    const affiliation = regulation === "Dスタンダード" ? deck.nation : deck.clan;
    return !savedAffiliation.value || affiliation === savedAffiliation.value;
  }
  savedRegulation.addEventListener("change", () => {
    const isD = savedRegulation.value === "Dスタンダード";
    document.getElementById("savedAffiliationLabel").hidden = !savedRegulation.value;
    document.getElementById("savedAffiliationTitle").textContent = isD ? "国家" : "クラン";
    const choices = isD ? ["ドラゴンエンパイア", "ケテルサンクチュアリ", "ダークステイツ", "ブラントゲート", "ストイケイア", "リリカルモナステリオ"] : VGDeckRules.clans;
    savedAffiliation.replaceChildren(new Option("すべて", ""), ...choices.map(value => new Option(value, value)));
    renderSaved();
  });
  savedAffiliation.addEventListener("change", renderSaved);
  function renderSaved() {
    const list = document.getElementById("savedDeckList");
    list.replaceChildren();
    try {
      const allDecks = VGDeckStore.read();
      const decks = allDecks.filter(matchesSavedFilters).sort((a,b) => String(a.updatedAt || a.createdAt || "").localeCompare(String(b.updatedAt || b.createdAt || "")));
      if (!decks.length) list.textContent = allDecks.length ? "条件に合うデッキはありません。" : "保存済みのデッキはまだありません。";
      for (const deck of decks) {
        const link = document.createElement("a"), title = document.createElement("strong"), detail = document.createElement("span");
        link.className = "saved-deck"; link.dataset.nation = deck.nation; link.href = `VG-Deck-menu.html?deck=${encodeURIComponent(deck.id)}`;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.setAttribute("aria-haspopup", "dialog");
        link.addEventListener("click", async event => {
          event.preventDefault();
          if (!cardById.size) {
            try {
              const response = await CardCatalog.fetch("../VGカードリスト/cards_data.json");
              if (!response.ok) throw new Error("カードデータを読み込めませんでした。");
              cardById = new Map((await CardCatalog.withLocal(await response.json(), 'VanguardCardDB')).map(card => [card.cardId, card]));
            } catch (error) {
              document.getElementById("deckJsonStatus").textContent = error.message;
              return;
            }
          }
          const entries = items => items.map(([cardNumber, quantity]) => ({ cardNumber, quantity, cardData: cardById.get(cardNumber) }));
          const mainEntries = Object.entries(deck.main).sort(([a], [b]) => {
            const left = cardById.get(a), right = cardById.get(b);
            const orders = card => Number(String(card?.cardType || "").includes("オーダー"));
            return orders(left) - orders(right) || Number(right?.grade ?? -1) - Number(left?.grade ?? -1)
              || compareCards(left || {cardId:a}, right || {cardId:b});
          });
          openDeckRecipePopup({
            title: deck.name,
            nation: deck.nation,
            rideDeck: entries(VGDeckRules.slots(deck, cardById).filter(slot => deck.ride[slot.key]).map(slot => [deck.ride[slot.key], 1])),
            mainDeck: entries(mainEntries),
            gDeck: entries(Object.entries(deck.g)),
          }, { editUrl: link.href, warnings: VGDeckRules.completionWarnings(deck, cardById) });
        });
        title.textContent = deck.name;
        const created = Date.parse(deck.updatedAt || deck.createdAt);
        detail.textContent = VGDeckRules.isD(deck) ? deck.nation : deck.clan;
        const date = document.createElement("span");
        date.textContent = "作成日：" + (Number.isFinite(created) ? new Date(created).toLocaleDateString("ja-JP") : "不明");
        link.append(title, detail, date);
        list.append(link);
      }
    } catch (error) { list.textContent = `保存済みデッキを読み込めませんでした：${error.message}`; }
  }
  window.addEventListener("storage", renderSaved);
  const status = document.getElementById("deckJsonStatus");
  let loading = false;
  async function refreshDecks() {
    if (loading) return;
    loading = true;
    status.textContent = "保存したデッキを読み込んでいます…";
    try {
      await VGDeckStore.load();
      if (!cardById.size) {
        try {
          const response = await CardCatalog.fetch("../VGカードリスト/cards_data.json");
          if (response.ok) cardById = new Map((await CardCatalog.withLocal(await response.json(), 'VanguardCardDB')).map(card => [card.cardId, card]));
        } catch { /* 枚数・ライド枠の不足はカードデータなしでも表示する。 */ }
      }
      renderSaved();
      status.textContent = "";
    } catch (error) {
      status.textContent = error.message + " デッキ作成フォルダ内のVG-decks_data.jsonを確認してください。";
      renderSaved();
    } finally { loading = false; }
  }
  // ブラウザの「戻る」や別タブでの保存後にもJSONを取得し直す。
  window.addEventListener("pageshow", refreshDecks);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refreshDecks(); });
  document.getElementById("importDeckJson").addEventListener("change", async event => {
    const input = event.target, file = input.files[0];
    if (!file) return;
    input.disabled = true;
    try {
      await VGDeckStore.importFile(file); renderSaved();
      status.textContent = "JSONを読み込みました。同じIDは更新日時が新しい内容を使用します。";
    } catch (error) { status.textContent = `読み込みに失敗しました：${error.message}`; }
    finally { input.disabled = false; input.value = ""; }
  });
  refreshDecks();
})();
