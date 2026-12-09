/* 一覧・詳細表示はVG-listと同じsearch.css / openCardModalを使います。 */
(() => {
  function showSaveComplete() {
    document.querySelectorAll("dialog[open]").forEach(dialog => dialog.close());
    document.querySelectorAll(":popover-open").forEach(popover => popover.hidePopover());
    const screen = document.createElement("div");
    screen.className = "deck-save-complete";
    screen.setAttribute("role", "region");
    screen.setAttribute("aria-label", "デッキ登録完了");
    const back = document.createElement("button");
    back.type = "button";
    back.textContent = "デッキ作成ホームに戻る";
    back.addEventListener("click", () => location.assign("VG-Deck-top.html"));
    screen.append(back);
    Array.from(document.body.children).forEach(element => { element.inert = true; });
    document.body.append(screen);
    document.body.style.overflow = "hidden";
    back.focus();
  }

  const $ = id => document.getElementById(id);
  const registration = window.VGRecipeRegistration;
  const deckStore = registration?.store || VGDeckStore;
  const params = new URLSearchParams(location.search);
  const supportedNations = VGDeckRules.supportedNations;
  let deck = { regulation: params.get("regulation") || "Dスタンダード", clan: params.get("clan") || "", nation: params.get("nation") || registration?.defaultNation || "", name: "", ride: {}, main: {}, g: {} };
  let byId = new Map(), zone = "ride", slotKey = "3", catalog = [];
  const matchesProduct = registration?.matchesProduct;
  let cardTiles = [];
  let reviewSeen = { ride: new Map(), main: new Map(), g: new Map() };
  const mainFilters = { grade: new Set(), cardType: new Set(), triggerType: new Set() };
  let selectedAffiliation = "";
  let modalCard = null;
  function updateModalControls() {
    if (!modalCard) return;
    let controls = $("modalDeckQuantity");
    if (!controls) {
      controls = document.createElement("div"); controls.id = "modalDeckQuantity";
      controls.className = "card-quantity";
      $("modalRarity").closest("p").after(controls);
    }
    const id = modalCard.cardId, count = quantity(id);
    const minus = button("−", () => change(id, -1));
    const plus = button("＋", () => change(id, 1));
    const out = document.createElement("output"); out.textContent = count + "枚";
    out.setAttribute("aria-live", "polite");
    minus.disabled = count === 0;
    const slot = zone === "ride" ? VGDeckRules.slots(deck, byId).find(s => s.key === slotKey) : undefined;
    plus.disabled = !eligibleCard(modalCard, zone, slot)
      || (zone === "ride" && count > 0);
    minus.setAttribute("aria-label", modalCard.name + "を1枚外す");
    plus.setAttribute("aria-label", modalCard.name + "を1枚追加");
    controls.replaceChildren(minus, out, plus);
  }
  document.addEventListener("vg-card-open", event => { modalCard = event.detail; updateModalControls(); });
  let noticeTimer;
  function showLimitNotice(text) {
    const notice = $("deckLimitNotice");
    clearTimeout(noticeTimer);
    notice.textContent = text;
    if (!notice.matches(":popover-open")) notice.showPopover();
    noticeTimer = setTimeout(() => notice.hidePopover(), 1000);
  }
  const message = text => { $("deckStatus").textContent = text; $("reviewStatus").textContent = text; };
  let errorTimer;
  function showErrors(errors, temporary = true) {
    clearTimeout(errorTimer);
    if (temporary && errors.length) errorTimer = setTimeout(() => showErrors([]), 2000);
    $("deckErrors").replaceChildren(...errors.map(text => { const li = document.createElement("li"); li.textContent = text; return li; }));
    $("reviewErrors").replaceChildren(...Array.from($("deckErrors").children, li => li.cloneNode(true)));
  }
  function quantity(id) { return zone === "ride" ? Number(deck.ride[slotKey] === id) : deck[zone][id] || 0; }
  let savedContents = null;
  const deckZonesForCount = ["main","g","ride"];
  function contents() {
    return JSON.stringify([$("deckName").value, registration?.mediaContents?.(), registration?.extraContents?.(), ...deckZonesForCount.map(key =>
      Object.entries(deck[key] || {}).sort(([a],[b]) => a.localeCompare(b)))]);
  }
  window.addEventListener("beforeunload", event => {
    if (savedContents !== null && contents() !== savedContents) {
      event.preventDefault();
      event.returnValue = "";
    }
  });
  function updateHeaderCount() {
    const rideCount = Object.values(deck.ride).filter(Boolean).length;
    const count = zone === "ride" ? rideCount : VGDeckRules.total(deck[zone]);
    let target = 16;
    if (zone === "ride" || zone === "main") {
      const slots = VGDeckRules.slots(deck, byId);
      const oldRecipe = historic();
      if (zone === "ride") {
        target = slots.filter(slot => !oldRecipe || !slot.crest || deck.ride[slot.key]).length;
      } else {
        // 未選択の必須ライド枠も確保して、編集中から完成時の目安を表示する。
        const missingRide = oldRecipe ? slots.filter(slot => !slot.crest && !slot.optional && !deck.ride[slot.key]).length : 0;
        target = VGDeckRules.mainTarget(deck, oldRecipe) - missingRide;
      }
    }
    const label = {ride:"ライドライン", main:"メインデッキ", g:"Gデッキ"}[zone];
    $("headerDeckCount").textContent = label + " " + count + "/" + target + "枚";
  }
  const historic = () => !!registration?.animeRecipe && VGDeckRules.historicRecipe(deck.name);
  const validateDeck = (target, complete) => VGDeckRules.validate(target, byId, complete, registration?.animeRecipe, historic(), matchesProduct);
  function eligibleCard(card, targetZone, slot) {
    return (!registration?.filterCard || registration.filterCard(card, slot, deck))
      && VGDeckRules.availableInZone(card, targetZone, slot)
      && VGDeckRules.allowedInDeck(card, deck, byId, matchesProduct);
  }
  function change(id, delta, targetZone = zone, targetSlot = slotKey) {
    if (delta > 0 && registration?.filterCard) {
      const card = byId.get(id);
      const slot = targetZone === "ride" ? VGDeckRules.slots(deck, byId).find(s => s.key === targetSlot) : undefined;
      if (!card || !registration.filterCard(card, slot, deck)) {
        showErrors(["選択した商品・国家の組み合わせで登録できるカードを選んでください。"]);
        return;
      }
    }
    const next = structuredClone(deck);
    if (targetZone === "ride") {
      if (delta > 0) next.ride[targetSlot] = id;
      else delete next.ride[targetSlot];
      if (targetSlot === '0') {
        for (const slot of VGDeckRules.slots(next,byId)) {
          const previous = byId.get(next.ride[slot.key]);
          if (previous && !VGDeckRules.fitsSlot(previous, slot)) delete next.ride[slot.key];
        }
      }
      const active = VGDeckRules.slots(next, byId).map(s => s.key);
      for (const key of Object.keys(next.ride)) if (!active.includes(key)) delete next.ride[key];
    } else {
      const q = Math.max(0, (next[targetZone][id] || 0) + delta);
      if (q) next[targetZone][id] = q; else delete next[targetZone][id];
    }
    // 不正なレシピを読み込んだ場合も、減らす操作で修正できるようにする。
    const errors = delta > 0 ? validateDeck(next, false) : [];
    if (errors.length) {
      const limitNotice = errors.find(error => /は合計\d+枚までです。$/.test(error));
      if (limitNotice) showLimitNotice(limitNotice);
      showErrors(errors, true); return;
    }
    deck = next;
    showErrors([]);
    message("編集中です。登録するボタンで保存できます。");
    render();
  }
  function button(text, action) {
    const b = document.createElement("button"); b.type = "button"; b.textContent = text; b.addEventListener("click", action); return b;
  }
  function compareDeckCards(cardA, cardB) {
    return VGDeckRules.compareDisplayCards(cardA, cardB, compareCards, true);
  }
  function compareReviewCards(a, b) {
    return compareDeckCards(byId.get(a[0]) || { cardId: a[0] }, byId.get(b[0]) || { cardId: b[0] });
  }
  function renderSummary() {
    const focused = document.activeElement?.dataset.reviewControl;
    $("deckSummary").replaceChildren();
    for (const [key, label, max] of [["ride", "ライドライン", VGDeckRules.slots(deck, byId).length], ["main", "メインデッキ", VGDeckRules.mainTarget(deck, historic())], ["g", "Gデッキ", 16]]) {
      if (!VGDeckRules.isD(deck) && key === "ride") continue;
      if (deck.regulation === "Vスタンダード" && key === "g") continue;
      const section = document.createElement("section"), heading = document.createElement("h2"), list = document.createElement("ul");
      heading.textContent = `${label} ${key === "ride" ? Object.values(deck.ride).filter(Boolean).length : VGDeckRules.total(deck[key])}/${max}枚`;
      const selected = key === "ride" ? VGDeckRules.slots(deck, byId).filter(slot => deck.ride[slot.key]).map(slot => [deck.ride[slot.key], 1, slot.key]) : Object.entries(deck[key]);
      for (const [id, q, slot] of selected) reviewSeen[key].set(slot || id, id);
      const seenEntries = key === "ride" ? VGDeckRules.slots(deck, byId).filter(slot => reviewSeen.ride.has(slot.key)).map(slot => [slot.key, reviewSeen.ride.get(slot.key)]) : [...reviewSeen[key]];
      const displayed = seenEntries.map(([slotOrId, id]) => key === "ride" ? [id, Number(deck.ride[slotOrId] === id), slotOrId] : [id, deck[key][id] || 0]);
      if (key !== "ride") displayed.sort(compareReviewCards);
      for (const [id, q, slot] of displayed) {
        if (key === "ride" && !VGDeckRules.slots(deck, byId).some(s => s.key === slot)) continue;
        const li = document.createElement("li"), name = document.createElement("span");
        li.dataset.cardId = id;
        name.textContent = `${byId.get(id)?.name || id} ×${q}`;
        const image = document.createElement("img");
        image.src = byId.get(id)?.image || ""; image.alt = byId.get(id)?.name || id; image.loading = "lazy";
        const controls = document.createElement("div"), count = document.createElement("output");
        controls.className = "card-quantity"; count.textContent = `${q}枚`;
        const remove = button("−", () => change(id, -1, key, slot));
        const add = button("＋", () => change(id, 1, key, slot));
        remove.disabled = q === 0; add.disabled = key === "ride" && q === 1;
        remove.dataset.reviewControl = `${key}:${slot || id}:minus`;
        add.dataset.reviewControl = `${key}:${slot || id}:plus`;
        remove.setAttribute("aria-label", `${name.textContent}を${label}から1枚外す`);
        add.setAttribute("aria-label", `${byId.get(id)?.name || id}を${label}に1枚追加`);
        controls.append(remove, count, add);
        li.append(image, name, controls); list.append(li);
      }
      section.append(heading);
      if (key === "main") {
        const grades = document.createElement("p");
        grades.className = "deck-grade-summary";
        grades.textContent = VGDeckRecipes.gradeSummary(Object.entries(deck.main), id => byId.get(id));
        section.append(grades);
        const triggers = VGDeckRules.triggerCounts(deck, byId, historic());
        const detail = document.createElement("p");
        detail.textContent = `トリガー ${Object.values(triggers).reduce((n,q) => n+q,0)}/16枚（クリティカル ${triggers.クリティカル || 0}${VGDeckRules.isD(deck) ? "/8" : ""}・ヒール ${triggers.ヒール || 0}/4・オーバー ${triggers.オーバー || 0}/${deck.regulation === "Vスタンダード" ? 0 : 1}）`;
        section.append(detail);
      }
      section.append(list); $("deckSummary").append(section);
    }
    if (focused) Array.from($("deckSummary").querySelectorAll("button")).find(b => b.dataset.reviewControl === focused)?.focus({preventScroll:true});
  }
  function renderAffiliationFilters() {
    const area = $("affiliationFilters");
    area.hidden = deck.regulation !== "Pスタンダード";
    if (area.hidden) return;
    area.replaceChildren();
    const choices = [{ value: "", label: "すべて" }, { value: "clan:" + deck.clan, label: deck.clan },
      ...VGDeckRules.nationsForClan(deck.clan).map(nation => ({ value: "nation:" + nation,
        label: nation === "ドラゴンエンパイア" ? "ドラゴンエンパイア（D）"
          : nation === "ドラゴンエンパイア（Pスタンダード）" ? "ドラゴンエンパイア（P）" : nation }))];
    for (const choice of choices) {
      const b = button(choice.label, () => { selectedAffiliation = choice.value; render(); });
      b.setAttribute("aria-pressed", String(selectedAffiliation === choice.value));
      area.append(b);
    }
  }
  function matchesAffiliation(card) {
    if (deck.regulation !== "Pスタンダード" || !selectedAffiliation) return true;
    const [field, value] = selectedAffiliation.split(":");
    const values = Array.isArray(card[field]) ? card[field] : [card[field]];
    return values.includes(value);
  }
  function updateDeckFilterAvailability() {
    for (const [id, key] of [["deckTypeFilters", "cardType"], ["deckTriggerFilters", "triggerType"]]) {
      $(id).querySelectorAll("button[data-value]").forEach(b => {
        if (key === "triggerType") b.hidden = VGCardMetadata.hidesTrigger(deck.regulation?.[0], b.dataset.value);
        b.disabled = b.hidden || !vgGradeAllowsFilter(mainFilters.grade, key, b.dataset.value)
          || (key === "triggerType" && mainFilters.cardType.size > 0 && !mainFilters.cardType.has("トリガーユニット"));
        b.title = b.disabled ? "選択中のグレード・カードの種類では選べません" : "";
        if (b.disabled) mainFilters[key].delete(b.dataset.value);
        b.setAttribute("aria-pressed", String(mainFilters[key].has(b.dataset.value)));
      });
    }
  }
  function render() {

    updateDeckFilterAvailability();
    updateModalControls();
    renderAffiliationFilters();
    const slots = VGDeckRules.slots(deck, byId);
    const isD = VGDeckRules.isD(deck);
    if (!isD && zone === "ride") zone = "main";
    if (deck.regulation === "Vスタンダード" && zone === "g") zone = "main";
    updateHeaderCount();
    document.querySelector('[data-zone="ride"]').hidden = !isD;
    document.querySelector('[data-zone="g"]').hidden = deck.regulation === "Vスタンダード";
    if (!slots.some(s => s.key === slotKey)) slotKey = "3";
    document.querySelectorAll("[data-zone]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.zone === zone)));
    $("rideButtons").hidden = zone !== "ride";
    $("mainDeckFilters").hidden = zone !== "main";
    $("rideButtons").replaceChildren(...slots.map(slot => {
      const b = button(slot.label, () => { slotKey = slot.key; render(); });
      b.dataset.slot = slot.key; b.setAttribute("aria-pressed", String(slot.key === slotKey)); return b;
    }));
    const keyword = $("deckSearch").value.trim().toLocaleLowerCase();
    const pack = packFilter.value;
    const selectedSlot = zone === "ride" ? slots.find(slot => slot.key === slotKey) : undefined;
    const includedOnly = $("includedOnly").checked;
    const activeFilters = Object.entries(mainFilters).filter(([, values]) => values.size);
    const shown = catalog.filter(card => eligibleCard(card, zone, selectedSlot) && matchesAffiliation(card)
      && (zone !== "main" || activeFilters.every(([key, values]) => values.has(String(card[key]))))
      && (!includedOnly || quantity(card.cardId) > 0)
      && (!pack || getCardSet(card.cardId) === pack)
      && (!keyword || (deckNameOnly.checked ? [card.name, card.furigana] : [card.name, card.furigana, VGCardMetadata.number(card), card.effect]).some(v => String(v || "").toLocaleLowerCase().includes(keyword))));
    $("resultCount").textContent = `${shown.length}件`;
    const cardList = $("cardList");
    if (shown.length !== cardList.childElementCount || shown.length !== cardTiles.length
        || shown.some((card, index) => cardTiles[index].card !== card)) {
      const fragment = document.createDocumentFragment();
      cardTiles = shown.map(card => {
        const container = document.createElement("div"), image = document.createElement("img"), controls = document.createElement("div"), count = document.createElement("output");
        container.className = "card"; container.dataset.cardId = card.cardId;
        image.loading = "lazy"; image.decoding = "async"; image.src = card.image || ""; image.alt = card.name; image.tabIndex = 0; image.setAttribute("role", "button");
        image.addEventListener("click", () => openCardModal(card));
        image.addEventListener("keydown", e => { if (["Enter", " "].includes(e.key)) { e.preventDefault(); openCardModal(card); } });
        controls.className = "card-quantity";
        const minus = button("−", () => change(card.cardId, -1)), plus = button("＋", () => change(card.cardId, 1));
        minus.setAttribute("aria-label", `${card.name}を1枚外す`); plus.setAttribute("aria-label", `${card.name}を1枚追加`);
        controls.append(minus, count, plus); container.append(image, controls); fragment.append(container);
        return { card, minus, count, plus };
      });
      cardList.replaceChildren(fragment);
    }
    for (const { card, minus, count, plus } of cardTiles) {
      const current = quantity(card.cardId);
      const label = `${current}枚`;
      if (count.textContent !== label) count.textContent = label;
      if (minus.disabled !== !current) minus.disabled = !current;
      const atRideLimit = zone === "ride" && current === 1;
      if (plus.disabled !== atRideLimit) plus.disabled = atRideLimit;
    }
    renderSummary();
  }
  document.querySelectorAll("[data-zone]").forEach(b => b.addEventListener("click", () => { zone = b.dataset.zone; render(); }));
  for (const [container, key, options] of [
    ["deckGradeFilters", "grade", ["0", "1", "2", "3", "4", "5", "10", "11"]],
    ["deckTypeFilters", "cardType", ["ノーマルユニット", "トリガーユニット", "ノーマルオーダー", "ブリッツオーダー", "セットオーダー"]],
    ["deckTriggerFilters", "triggerType", ["クリティカル", "ドロー", "フロント", "ヒール", "オーバー", "スタンド"]]
  ]) {
    for (const value of options) {
      const b = button(value, () => {
        if (mainFilters[key].has(value)) mainFilters[key].delete(value); else mainFilters[key].add(value);
        b.setAttribute("aria-pressed", String(mainFilters[key].has(value))); render();
      });
      b.dataset.value = value; b.setAttribute("aria-pressed", "false"); $(container).append(b);
    }
  }
  $("resetMainFilters").addEventListener("click", () => {
    selectedAffiliation = "";
    Object.values(mainFilters).forEach(values => values.clear());
    $("mainDeckFilters").querySelectorAll("[aria-pressed]").forEach(b => b.setAttribute("aria-pressed", "false"));
    $("deckSearch").value = ""; $("includedOnly").checked = false; render();
  });
  $("loadTriggerSet").addEventListener("click", () => {
    const preset = VGDeckTriggerSets.config[Number($("triggerSetSelect").value)];
    const result = VGDeckTriggerSets.apply(deck, preset, byId, VGDeckRules);
    showErrors(result.errors, true);
    if (result.errors.length) { message("セットを読み込めませんでした。デッキ内容は変更していません。"); return; }
    const dialog=document.createElement("dialog");
    dialog.style.cssText="max-width:850px;width:90vw;max-height:85vh;overflow:auto;color:#172b4d;background:white";
    const heading=document.createElement("h2");heading.textContent=preset.name+"の内容確認";
    const grid=document.createElement("div");grid.style.cssText="display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:12px";
    for(const entry of preset.cardsByNation[deck.nation]){const c=byId.get(entry.cardNumber),item=document.createElement("div"),img=new Image(),label=document.createElement("p");img.src=c.image;img.alt=c.name;img.style.cssText="width:100%;height:160px;object-fit:contain";label.textContent=c.name+" ×"+entry.quantity+"枚";item.append(img,label);grid.append(item);}
    const notice=document.createElement("p");notice.textContent="現在のメインデッキのトリガーを、この内容に置き換えます。";
    const cancel=document.createElement("button"),confirm=document.createElement("button");cancel.textContent="キャンセル";confirm.textContent="このセットを読み込む";
    cancel.onclick=()=>dialog.close();confirm.onclick=()=>{const checked=VGDeckTriggerSets.apply(deck,preset,byId,VGDeckRules);if(checked.errors.length){showErrors(checked.errors,true);dialog.close();return;}deck=checked.deck;reviewSeen.main=new Map();render();message(`「${preset.name}」を読み込みました。登録するボタンで保存できます。`);dialog.close();};
    dialog.append(heading,grid,notice,cancel,confirm);dialog.addEventListener("close",()=>dialog.remove());document.body.append(dialog);dialog.showModal();
  });
  const packLabel = document.createElement("label"), packFilter = document.createElement("select");
  packFilter.id = "packFilter";
  packLabel.append("収録弾・商品 ", packFilter);
  const nameLabel = document.createElement("label"), deckNameOnly = document.createElement("input");
  deckNameOnly.type = "checkbox";
  nameLabel.append(deckNameOnly, "カード名のみ参照");
  $("resetDeckKeyword").after(nameLabel, packLabel);
  packFilter.addEventListener("change", render);
  deckNameOnly.addEventListener("change", render);
  $("resetDeckKeyword").addEventListener("click", () => {
    $("deckSearch").value = "";
    render();
    $("deckSearch").focus();
  });
  $("deckSearch").addEventListener("input", render);
  $("deckSearch").addEventListener("keydown", event => {
    if (event.key !== "Enter" || event.isComposing || event.keyCode === 229 || event.repeat) return;
    event.preventDefault();
    render();
  });
  $("includedOnly").addEventListener("change", render);
  $("openDeckReview").addEventListener("click", () => {
    reviewSeen = { ride: new Map(), main: new Map(), g: new Map() };
    renderSummary(); $("reviewDeckName").value = $("deckName").value;
    $("deckReview").showModal();
  });
  $("closeDeckReview").addEventListener("click", () => $("deckReview").close());
  const reviewDialog = $("deckReview");
  const outsideReview = event => {
    const rect = reviewDialog.getBoundingClientRect();
    return event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom;
  };
  let pressedBackdrop = false;
  reviewDialog.addEventListener("pointerdown", event => { pressedBackdrop = event.target === reviewDialog && outsideReview(event); });
  reviewDialog.addEventListener("pointercancel", () => { pressedBackdrop = false; });
  reviewDialog.addEventListener("click", event => {
    if (pressedBackdrop && event.target === reviewDialog && outsideReview(event)) reviewDialog.close();
    pressedBackdrop = false;
  });
  $("reviewDeckName").addEventListener("input", () => { $("deckName").value = $("reviewDeckName").value; });
  const saveButtons = ["saveDeck", "reviewSaveDeck", "saveDeckDraft", "reviewSaveDeckDraft"].map($).filter(Boolean);
  function disableSaveButtons(disabled) {
    for (const button of saveButtons) button.disabled = disabled;
  }
  $("saveDeck").addEventListener("click", () => saveDeck());
  $("reviewSaveDeck").addEventListener("click", () => saveDeck());
  $("saveDeckDraft")?.addEventListener("click", () => saveDeck({draft: true}));
  $("reviewSaveDeckDraft")?.addEventListener("click", () => saveDeck({draft: true}));
  async function saveDeck({draft = false} = {}) {
    if ($("saveDeck").disabled) return;
    deck.name = $("deckName").value.trim();
    const draftError = registration?.draftError?.();
    const errors = draftError ? [draftError] : validateDeck(deck, false);
    const warnings = VGDeckRules.completionWarnings(deck, byId, historic());
    if (!deck.name && !draftError) errors.unshift("デッキ名を入力してください。");
    showErrors([...errors, ...warnings.map(text => `警告：${text}。未完成のまま保存できます。`)], !draftError);
    if (errors.length) { message("登録できません。デッキ内容を確認してください。"); return; }
    try {
      disableSaveButtons(true);
      const saved = await deckStore.save(deck, byId, {draft});
      deck = saved.deck;
      savedContents = contents();
      const savedParams = new URLSearchParams(params);
      savedParams.set("deck", deck.id);
      const savedURL = new URL(location.href);
      savedURL.search = registration?.allowedRegulation ? savedParams.toString() : new URLSearchParams({deck: deck.id}).toString();
      history.replaceState(null, "", savedURL);
      message(saved.message + (warnings.length && saved.browserSaved !== false ? ` 未完成デッキとして保存しました。${warnings.join("／")}` : ""));
      if (!registration) showSaveComplete();
      else if (registration.afterSaved && saved.browserSaved !== false) {
        registration.afterSaved(saved);
        deck = {ride:{}, main:{}, g:{}, name:''};
        savedContents = null; updateHeaderCount(); $('openDeckReview').disabled = true;
      }
    } catch (error) { message(error.name === "AbortError" ? "保存をキャンセルしました。編集中の内容は残っています。" : `保存できませんでした：${error.message}`); }
    finally { disableSaveButtons($("openDeckReview").disabled); }
  }
  function displayEditor() {
    const isD = VGDeckRules.isD(deck);
    $("deckName").value = deck.name;
    $("deckNation").textContent = `${deck.regulation} ｜ ${isD ? `国家：${deck.nation}` : `クラン：${deck.clan}`}`;
    let note = $("deckRegulationNote");
    if (!note && !isD) {
      note = document.createElement("p");
      note.id = "deckRegulationNote";
      note.textContent = "V・Pスタンダードの候補は登録済みのクラン・カード番号から表示します。個別の使用可能アイコン、禁止・制限、特殊構築の確認は別途必要です。";
      $("deckNation").after(note);
    }
    if (note) note.hidden = isD;
    $("triggerSetSelect").closest(".deck-toolbar").hidden = !isD || !!registration?.filterCard;
    $("triggerSetHelp").hidden = !isD || !!registration?.filterCard;
    disableSaveButtons(false);
    $("openDeckReview").disabled = false;
    $("triggerSetSelect").replaceChildren(...VGDeckTriggerSets.config.map((preset, index) => {
      const option = document.createElement("option");
      option.value = String(index);
      option.textContent = preset.name + (preset.cardsByNation?.[deck.nation]?.length ? "" : "（未設定）");
      return option;
    }));
    $("loadTriggerSet").disabled = VGDeckTriggerSets.config.length === 0;
    render();
  }
  function selectDraftDeck(next) {
    if (deck.id && deckZonesForCount.some(key => Object.keys(deck[key]).length) &&
        !window.confirm("国家・クランまたはレギュレーションを変更すると、選んだカードがリセットされます。変更しますか？")) {
      return false;
    }
    deck = next || {ride:{}, main:{}, g:{}, name:""};
    registration.showDeckEditor(!!next);
    showErrors([]);
    if (next) {
      zone = "main";
      slotKey = "3";
      packFilter.value = "";
      deckNameOnly.checked = false;
      $("deckSearch").value = "";
      $("includedOnly").checked = false;
      selectedAffiliation = "";
      Object.values(mainFilters).forEach(values => values.clear());
      displayEditor();
      message("カード下の＋で追加、−で削除できます。");
    } else {
      $("openDeckReview").disabled = true;
      disableSaveButtons(true);
      $("headerDeckCount").textContent = "現在 0枚";
    }
    return true;
  }
  function setDraftTitle(title) {
    deck.name = title;
    $("deckName").value = title;
    if (deck.id) updateHeaderCount();
  }
  async function initDeck() {
    try {
      const selectionOnly = registration?.requiresExisting && !params.has("deck") && !registration.openDraftEditor;
      const publishedCatalog = !selectionOnly && !registration?.cardCatalog
        ? CardCatalog.fetch("../VGカードリスト/cards_data.json").then(response => {
            if (!response.ok) throw new Error("カードデータを読み込めませんでした。");
            return response.json();
          })
        : undefined;
      const [, , published] = await Promise.all([
        deckStore.load(),
        selectionOnly || registration?.filterCard ? undefined : VGDeckTriggerSets.load(),
        publishedCatalog
      ]);
      if (selectionOnly) {
        message("レシピ選択から登録する話数を選択してください。");
        return;
      }
      catalog = registration?.cardCatalog ? registration.cardCatalog() : published;
      if (!Array.isArray(catalog)) throw new Error("カードデータの形式が不正です。");
      if (!registration?.catalogIncludesLocal) catalog = await CardCatalog.withLocal(catalog, "VanguardCardDB");
      cards = catalog; // 既存の詳細ポップアップ内の関連カード検索にも使用する。
      populatePackFilter();
      byId = new Map(catalog.map(c => [c.cardId, c]));
      catalog = [...catalog].sort(compareCards);
      if (registration?.openDraftEditor) {
        registration.openDraftEditor(selectDraftDeck, setDraftTitle);
        savedContents = contents();
        return;
      }
      if (params.has("deck")) {
        const saved = deckStore.read(byId).find(d => d.id === params.get("deck"));
        if (!saved) throw new Error("保存済みデッキが見つかりません。");
        deck = structuredClone(saved);
      } else if (params.has("trial")) {
        const template=(await VGTemplateStore.load('trial')).find(d=>d.id===params.get('trial')&&VGTemplateStore.isListedTrial(d));
        if(!template)throw Error('公開済みのトライアルデッキが見つかりません。');
        deck={regulation:template.regulation,nation:template.nation,clan:template.clan,name:template.name,ride:structuredClone(template.ride),main:structuredClone(template.main),g:structuredClone(template.g)};
        for(const id of [...Object.values(deck.ride),...Object.keys(deck.main),...Object.keys(deck.g)])if(!byId.has(id))throw Error('トライアルデッキのカードが未登録です：'+id);
      } else if (params.has("recipeId") || params.has("recipe")) {
        const recipe = params.has("recipeId")
          ? (await VGDeckRecipes.load()).find(r => r.recipeId === params.get("recipeId"))
          : JSON.parse(localStorage.getItem(`vanguard.recipe.${params.get("recipe")}`) || "null");
        if (!recipe) throw new Error("読み込むレシピが見つかりません。");
        deck.regulation = recipe.regulation || "Dスタンダード"; deck.clan = recipe.clan || "";
        deck.nation = recipe.nation; deck.name = recipe.title || recipe.name || `${recipe.character || ""}の再現デッキ`;
        deck.recipeId = recipe.recipeId;
        // グレード0のカードから、オーダーや追加オーバートリガーの枠を確定する。
        for (const entry of VGDeckRules.orderedRideEntries(recipe.rideDeck || [],byId)) {
          const card = byId.get(entry.cardNumber);
          if (!card) throw new Error(`レシピのカード情報が見つかりません：${entry.cardNumber}`);
          const slot = VGDeckRules.slots(deck, byId).find(s => !deck.ride[s.key] && VGDeckRules.fitsSlot(card, s));
          if (!slot || deck.ride[slot.key] || (entry.quantity ?? 1) !== 1) throw new Error("このレシピのライドラインには例外設定が必要です。");
          deck.ride[slot.key] = card.cardId;
        }
        for (const entry of recipe.mainDeck || []) deck.main[entry.cardNumber] = (deck.main[entry.cardNumber] || 0) + (entry.quantity ?? 1);
        for (const entry of recipe.gDeck || recipe.gZone || []) deck.g[entry.cardNumber] = (deck.g[entry.cardNumber] || 0) + (entry.quantity ?? 1);
      }
      deck.regulation ||= "Dスタンダード";
      delete deck.productNumbers;
      if (registration?.allowedRegulation && !registration.allowedRegulation(deck.regulation)) throw new Error("練習用デッキ登録からV・Pスタンダードを選んでください。");
      if (!VGDeckRules.regulations.includes(deck.regulation)) throw new Error("デッキトップからレギュレーションを選んでください。");
      if (VGDeckRules.isD(deck) ? !supportedNations.includes(deck.nation) : !VGDeckRules.clans.includes(deck.clan)) throw new Error("デッキトップから国家・クランを選んでください。");
      $("deckName").value = deck.name;
      registration?.loaded?.(deck);
      savedContents = contents();
      displayEditor();
      const fromRecipe = params.has("recipeId") || params.has("recipe");
      showErrors(validateDeck(deck, fromRecipe));
      message(fromRecipe ? "再現デッキの国家・カード・枚数を読み込みました。内容を編集して登録できます。" : "カード下の＋で追加、−で削除できます。");
    } catch (error) { message(error.message); }
  }
  initDeck();
})();
