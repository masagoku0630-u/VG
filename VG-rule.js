// 用語ボタンの表示設定
// 各 terms 内の { id: ..., title: ... }, の行を上下に移動すると、
// 画面でも左→右、次の段の順に並びます。グループごとの並べ替えも可能です。
// id は説明との対応に使うため、並べ替えるときは変更しないでください。
// 説明・図は VG-rule.html に <template id="rule-ここにid">...</template>
// を追加すると表示されます。未作成の用語には「準備中」を表示します。
const RULE_TERM_GROUPS = [
  {
    id: "basic",
    title: "基礎用語",
    terms: [
      { id: "ride", title: "ライド" },
      { id: "persona-ride", title: "ペルソナライド" },
      { id: "call", title: "コール" },
      { id: "attack", title: "アタック" },
      { id: "guard", title: "ガード" },
      { id: "drive-check", title: "ドライブチェック" },
      { id: "damage-check", title: "ダメージチェック" },
      { id: "intercept", title: "インターセプト" },
      { id: "order", title: "オーダーの使用" },
      { id: "counter", title: "カウンターブラスト/カウンターチャージ" },
      { id: "soul", title: "ソウルブラスト/ソウルチャージ" },
      { id: "energy", title: "エネルギーブラスト/エネルギーチャージ" },
      { id: "skill-types", title: "起動スキル/自動スキル/永続スキル" },
      { id: "stride-gb", title: "超越/GB" },
      { id: "bind", title: "バインド" },
      { id: "legion", title: "D-双闘" },
      { id: "stand-rest", title: "スタンド/レスト" },
      { id: "boost", title: "ブースト" },
    ],
  },
  {
    id: "specific",
    title: "カード固有の用語",
    terms: [
      { id: "lock", title: "呪縛" },
      { id: "operate", title: "稼働" },
      { id: "weigh-anchor", title: "抜錨" },
      { id: "divine-skill", title: "ディヴァインスキル" },
      { id: "phantom-skill", title: "ファントムスキル" },
      { id: "overdress", title: "オーバードレス" },
      { id: "cross-overdress", title: "クロスオーバードレス" },
      { id: "revol-dress", title: "レヴォルドレス" },
      { id: "unison-dress", title: "ユニゾンドレス" },
    ],
  },
];

(() => {
  const titles = {
    prepare: "ゲームをするために必要なもの",
    playmat: "プレイマットの見方",
    "card-guide": "カードの見方",
  };
  const groups = document.getElementById("rule-term-groups");
  RULE_TERM_GROUPS.forEach(group => {
    const section = document.createElement("section");
    section.className = "term-group";
    const heading = document.createElement("h3");
    heading.id = `terms-${group.id}`;
    heading.textContent = group.title;
    section.setAttribute("aria-labelledby", heading.id);
    const grid = document.createElement("div");
    grid.className = "terms-grid";
    group.terms.forEach(term => {
      titles[term.id] = term.title;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "rules-button";
      button.dataset.rule = term.id;
      button.setAttribute("aria-haspopup", "dialog");
      const label = document.createElement("strong");
      term.title.split("/").forEach((part, index) => {
        if (index) {
          label.append(document.createTextNode("/"));
          label.append(document.createElement("wbr"));
        }
        label.append(document.createTextNode(part));
      });
      button.append(label);
      grid.append(button);
    });
    section.append(heading, grid);
    groups.append(section);
  });
  const missionGrid = document.getElementById("mission-buttons");
  // 保存したIDと名前から自動生成。JSON配列の順番で表示します。
  function addMissionButton(mission) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "rules-button";
    button.id = 'mission-' + (mission.id ?? 'preview');
    const label = document.createElement("strong");
    label.textContent = mission.title;
    button.append(label);
    if (mission.note) {
      const note = document.createElement("span");
      note.textContent = mission.note;
      button.append(note);
    }
    button.addEventListener("click", () => {
      const overlay = document.createElement('div'); overlay.className = 'mission-screen';
      const frame = FightLandscape.mountFrame(overlay, mission.url, mission.title); document.body.append(overlay);
      const oldOverflow = document.body.style.overflow; document.body.style.overflow = 'hidden';
      // スマホ向け表示では、端末の向きを案内画面で切り替えられるようにする。
      if (!FightLandscape.applies() && overlay.requestFullscreen) overlay.requestFullscreen().catch(() => { });
      const close = async () => { window.removeEventListener('message', receive); if (document.fullscreenElement === overlay) await document.exitFullscreen().catch(() => { }); overlay.remove(); document.body.style.overflow = oldOverflow; const target = document.getElementById(button.id); if (target) { target.focus({ preventScroll: true }); target.scrollIntoView({ block: 'nearest' }); } };
      const receive = e => { if (e.source === frame.contentWindow && e.data?.type === 'close-vg-mission') close(); }; window.addEventListener('message', receive);
    });
    missionGrid.append(button);
  }
  let refreshVersion = 0;
  async function refreshMissions() {
    const version = ++refreshVersion;
    try {
      const data = await MissionData.load(); if (version !== refreshVersion) return;
      const focusId = missionGrid.contains(document.activeElement) ? document.activeElement.id : null;
      missionGrid.replaceChildren();
      if (!data.missions.length) { addMissionButton({ title: '盤面プレビュー', url: 'VGミッションファイト/VG-mission.html', note: 'ミッションはまだ登録されていません' }); return; }
      data.missions.forEach(mission => addMissionButton({ id: mission.id, title: mission.title, url: 'VGミッションファイト/VG-mission.html?mission=' + encodeURIComponent(mission.id) }));
      const target = document.getElementById(focusId || location.hash.slice(1));
      if (target && missionGrid.contains(target)) { target.focus({ preventScroll: true }); target.scrollIntoView({ block: 'nearest' }); }
    } catch (error) { if (version !== refreshVersion) return; const message = document.createElement('p'); message.setAttribute('role', 'status'); message.textContent = 'ミッションを読み込めません。設定画面でJSONを読み込んでください。'; missionGrid.replaceChildren(message); }
  }
  refreshMissions();
  window.addEventListener('pageshow', refreshMissions);
  window.addEventListener('focus', refreshMissions);
  window.addEventListener('storage', event => { if (event.key === 'vg.missions.v1' || event.key === null) refreshMissions(); });
  const dialog = document.querySelector(".rules-dialog");
  document.querySelectorAll("[data-rule]").forEach(button => {
    button.addEventListener("click", () => {
      const template = document.getElementById(`rule-${button.dataset.rule}`);
      document.getElementById("rule-dialog-title").textContent = titles[button.dataset.rule];
      const body = document.getElementById("rule-dialog-body");
      dialog.classList.toggle("is-playmat", button.dataset.rule === "playmat");
      if (template) {
        body.replaceChildren(template.content.cloneNode(true));
        if (button.dataset.rule === "playmat") VGPlaymat.mount(body);
      } else {
        const message = document.createElement("p");
        message.textContent = "図と説明は準備中です。";
        body.replaceChildren(message);
      }
      dialog.showModal();
      dialog.scrollTop = 0;
      document.body.style.overflow = "hidden";
    });
  });
  dialog.querySelector(".dialog-close").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", event => {
    const rect = dialog.getBoundingClientRect();
    if (event.target === dialog && (event.clientX < rect.left || event.clientX > rect.right ||
      event.clientY < rect.top || event.clientY > rect.bottom)) dialog.close();
  });
  dialog.addEventListener("close", () => { document.body.style.overflow = ""; });
})();
