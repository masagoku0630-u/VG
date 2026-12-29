/* プルダウンを残したまま手入力できるようにする登録画面専用UI。 */
(() => {
  const isVG = document.getElementById("rarity") !== null;
  const selects = isVG ? document.querySelectorAll("select:not([data-fixed-options])") : document.querySelectorAll("#rarityA");
  selects.forEach(select => {
    const input = document.createElement("input");
    input.type = "text"; input.className = "registration-manual-input";
    input.placeholder = "直接入力、または下の候補から選択";
    input.setAttribute("aria-label", select.id + " 手入力");
    select.before(input);
    let resetRarityFilter = () => {};
    let updateRarityLock = () => {};
    let fixedRarity = "";
    const nativeValue = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value");
    // 既存カードの読み込み・フォームのリセットにも手入力欄を連動。
    Object.defineProperty(select, "value", {
      configurable: true,
      get() { return nativeValue.get.call(this); },
      set(value) {
        value = String(value ?? "");
        if (!value) resetRarityFilter();
        value = fixedRarity || value;
        if (value && !Array.from(this.options).some(option => option.value === value)) this.add(new Option(value, value));
        nativeValue.set.call(this, value); input.value = value;
        updateRarityLock();
      },
    });
    input.value = select.value;
    input.disabled = select.disabled;
    new MutationObserver(() => { input.disabled = select.disabled; }).observe(select, { attributes: true, attributeFilter: ["disabled"] });
    select.addEventListener("change", () => {
      input.value = select.value;
      updateRarityLock();
    });
    input.addEventListener("input", () => {
      if (input.composing) return;
      select.value = input.value;
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    input.addEventListener("compositionstart", () => { input.composing = true; });
    input.addEventListener("compositionend", () => { input.composing = false; input.dispatchEvent(new Event("input")); });
    if (["rarity", "rarityA"].includes(select.id)) {
      const group = document.createElement("div"); group.className = "rarity-initials";
      group.setAttribute("role", "group"); group.setAttribute("aria-label", "レアリティの頭文字");
      const initials = [...new Set(Array.from(select.options).map(option => option.value.trim().charAt(0)).filter(Boolean))].sort();
      let active = "";
      resetRarityFilter = () => {
        active = "";
        for (const option of select.options) { option.hidden = false; option.disabled = false; }
        group.querySelectorAll("button").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.initial === "")));
      };
      for (const initial of ["", ...initials]) {
        const button = document.createElement("button"); button.type = "button";
        button.textContent = initial || "すべて"; button.dataset.initial = initial;
        button.setAttribute("aria-pressed", String(initial === active));
        button.addEventListener("click", () => {
          active = initial === active ? "" : initial;
          for (const option of select.options) {
            option.hidden = !!active && !!option.value && !option.value.startsWith(active);
            option.disabled = option.hidden;
          }
          group.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.initial === active)));
          // ユーザーのクリック中に、絞り込んだ候補をそのまま開く。
          select.focus({ preventScroll: true });
          try {
            if (typeof select.showPicker === "function") select.showPicker();
          } catch {
            // ブラウザが自動表示を許可しない場合も通常の選択操作は維持する。
          }
        });
        group.append(button);
      }
      const lock = document.createElement("button");
      lock.type = "button";
      lock.className = "rarity-lock";
      updateRarityLock = () => {
        lock.disabled = !fixedRarity && !select.value.trim();
        lock.textContent = fixedRarity ? "固定を解除" : "レアリティを固定";
        lock.setAttribute("aria-pressed", String(!!fixedRarity));
      };
      function setFixedRarity(value) {
        fixedRarity = value;
        select.disabled = !!fixedRarity;
        input.disabled = select.disabled;
        group.querySelectorAll("[data-initial]").forEach(button => { button.disabled = !!fixedRarity; });
        updateRarityLock();
      }
      lock.addEventListener("click", () => setFixedRarity(fixedRarity ? "" : select.value));
      window.addEventListener("pageshow", event => {
        if (event.persisted && fixedRarity) setFixedRarity("");
      });
      group.append(lock);
      updateRarityLock();
      input.before(group);
    }
  });
  for (const suffix of ["", "B"]) {
    const name = document.getElementById("name" + suffix);
    const furigana = document.getElementById("furigana" + suffix);
    if (!name || !furigana) continue;
    let automaticReading = null;
    let composingName = false;
    function fillKatakanaReading() {
      if (composingName) return;
      // 長音・中黒・空白を含む名前や半角カタカナにも対応。入力内容自体は変換しない。
      const normalized = name.value.normalize("NFKC");
      const katakanaOnly = /\p{Script=Katakana}/u.test(normalized)
        && /^[\p{Script=Katakana}ー・\s]+$/u.test(normalized);
      // 手入力した読みは保持し、自動入力した読みだけを名前の編集に追従させる。
      if (furigana.value !== "" && furigana.value !== automaticReading) return;
      if (katakanaOnly) {
        furigana.value = name.value;
        automaticReading = name.value;
      } else {
        if (furigana.value === automaticReading) furigana.value = "";
        automaticReading = null;
      }
    }
    name.addEventListener("compositionstart", () => { composingName = true; });
    name.addEventListener("compositionend", () => { composingName = false; fillKatakanaReading(); });
    name.addEventListener("input", fillKatakanaReading);
    name.addEventListener("change", fillKatakanaReading);
    furigana.addEventListener("input", () => { automaticReading = null; });

  }
  if (isVG) {
    const grade = document.getElementById("grade");
    const trigger = document.getElementById("triggerType");
    const shield = document.getElementById("shield");
    // 手入力もプルダウンもchangeを通るため、同じ初期値を設定する。
    trigger.addEventListener("change", () => {
      if (trigger.value === "オーバー") shield.value = "50000";
    });
    grade.addEventListener("change", () => {
      if (trigger.value === "オーバー") shield.value = "50000";
      else if (grade.value.trim() && Number(grade.value) >= 3) shield.value = "0";
    });
  }
})();
