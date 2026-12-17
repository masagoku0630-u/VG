// ========================================
// ========================================
// ヴァンガード
// カード検索画面（JSON方式）
// ========================================
// ========================================


// ========================================
// カードデータ
// ========================================

// cards_data.jsonから読み込んだカードを格納する配列
let cards = [];


// cards_data.jsonを読み込む
if (document.getElementById("cardList") && !document.body.hasAttribute("data-deck-builder")) {

  CardCatalog.fetch("cards_data.json")
    .then(function (response) {
      if (!response.ok) {
        throw new Error(
          "cards_data.jsonを読み込めませんでした"
        );
      }
      return response.json();
    })
    .then(async function (data) {
      if (!Array.isArray(data)) {
        throw new Error(
          "cards_data.jsonのデータが配列ではありません"
        );
      }
      cards = await CardCatalog.withLocal(data, "VanguardCardDB");
      populatePackFilter();
      console.log(
        "JSONからカードを読み込みました:",
        cards.length,
        "件"
      );
      displayCards(cards);
    })
    .catch(function (error) {
      console.error(
        "カードデータの読み込みに失敗しました:",
        error
      );
      alert(
        "カードデータを読み込めませんでした。\n" +
        "cards_data.jsonが正しい場所にあるか確認してください。"
      );
    });

}


// ========================================
// 削除ボタンの表示設定
// ========================================
// true  = 表示
// false = 非表示
// ========================================

const SHOW_DELETE_BUTTON = false;


// ========================================
// カード個別情報
// ========================================

// 任意項目："legionMate": ["メイトのカード番号"]
// rideLineの下に追加。国家別設定の場合はKS・DSなど各国家の中へ追加します。
// 任意項目："dressSource": ["ドレス元のカード番号"]
// 任意項目："otherVersions": ["別バージョンのカード番号", "別バージョンのカード番号"]
// 別バージョンは同名カードを自動取得してライドラインの上に表示します。
// otherVersionsによる手動追加も可能です。ドレス元はレギオンメイトの後に表示します。
// 通常は各カードの設定内へ、国家別ならKS・DSなど各国家の設定内へ追加してください。
// 未設定または空配列 [] の項目は表示しません。



// ========================================
// カードセットの並び順設定
// ========================================




// ========================================
// DOM要素の取得
// ========================================

const cardList =
  document.getElementById(
    "cardList"
  );


const keywordNameOnly = document.getElementById("keywordNameOnly");
const keyword =
  document.getElementById(
    "keyword"
  );


const searchButton =
  document.getElementById(
    "searchButton"
  );


const resetButton =
  document.getElementById(
    "resetButton"
  );


// ========================================
// 選択中のフィルター
// ========================================

let selectedGrades = [];

let selectedNations = [];

let selectedCardTypes = [];

let selectedTriggerTypes = [];


// 未選択は全カード。D・Vは各カードの使用レギュレーションを参照。
// それ以前は旧国家またはクランのみ登録・V非対応。検索用国家は登録国家に含めない。
let selectedRegulation = "";
const listRegulationButtons = document.getElementById("regulationButtons");
const listNationButtons = listRegulationButtons ? document.getElementById("nationButtons") : null;
const listNationMarkup = listNationButtons?.innerHTML;
function updateListAffiliationButtons() {
  if (!listNationButtons) return;
  const clans = VGCardMetadata.usesClan(selectedRegulation);
  selectedNations.length = 0;
  listNationButtons.closest(".search-item").querySelector(".search-title").textContent = clans ? "クラン" : "国家";
  if (clans) {
    listNationButtons.replaceChildren();
    VGCardMetadata.listClans.forEach(clan => {
      const button = document.createElement("button");
      button.type = "button"; button.className = "filter-button";
      button.dataset.value = clan; button.textContent = clan;
      listNationButtons.append(button);
    });
  } else listNationButtons.innerHTML = listNationMarkup;
  setupFilterButtons("nationButtons", selectedNations);
}
if (listRegulationButtons) {
  listRegulationButtons.querySelectorAll("button").forEach(button => {
    button.addEventListener("click", () => {
      selectedRegulation = selectedRegulation === button.dataset.value ? "" : button.dataset.value;
      listRegulationButtons.querySelectorAll("button").forEach(item => {
        const active = item.dataset.value === selectedRegulation;
        item.classList.toggle("selected", active);
        item.setAttribute("aria-pressed", String(active));
      });
      updateListAffiliationButtons();
      updateGradeFilterAvailability();
      filterCards();
    });
  });
}

// ========================================
// フィルターボタンの設定
// ========================================

// 複数グレード選択時は、いずれかのグレードに対応する候補を残す。
function vgGradeAllowsFilter(grades, kind, value) {
  return VGCardMetadata.gradeAllowsFilter(grades,kind,value);
}
function updateGradeFilterAvailability() {
  for (const [id, kind, values] of [
    ["cardTypeButtons", "cardType", selectedCardTypes],
    ["triggerTypeButtons", "triggerType", selectedTriggerTypes],
  ]) {
    document.getElementById(id)?.querySelectorAll(".filter-button").forEach(button => {
      if (kind === "triggerType") button.hidden = VGCardMetadata.hidesTrigger(selectedRegulation, button.dataset.value);
      const allowed = !button.hidden && vgGradeAllowsFilter(selectedGrades, kind, button.dataset.value)
        && (kind !== "triggerType" || selectedCardTypes.length === 0 || selectedCardTypes.includes("トリガーユニット"));
      button.disabled = !allowed;
      button.title = allowed ? "" : "選択中のグレード・カードの種類では選べません";
      if (!allowed) {
        const index = values.indexOf(button.dataset.value);
        if (index !== -1) values.splice(index, 1);
        button.classList.remove("selected");
      }
    });
  }
}

function setupFilterButtons(
  containerId,
  selectedArray
) {

  const container =
    document.getElementById(
      containerId
    );


  if (!container) {

    return;

  }


  const buttons =
    container.querySelectorAll(
      ".filter-button"
    );


  buttons.forEach(
    function (button) {

      button.addEventListener(
        "click",
        function () {

          const value =
            button.dataset.value;


          const index =
            selectedArray.indexOf(
              value
            );


          // ========================================
          // すでに選択されている場合
          // ========================================

          if (
            index !== -1
          ) {

            selectedArray.splice(
              index,
              1
            );


            button.classList.remove(
              "selected"
            );

          }


          // ========================================
          // 選択されていない場合
          // ========================================

          else {

            selectedArray.push(
              value
            );


            button.classList.add(
              "selected"
            );

          }


          updateGradeFilterAvailability();

          // ========================================
          // ここでは検索しない
          // ========================================
          //
          // 「この条件で検索」を押すまで
          // カード一覧は変更しない
          // ========================================

        }
      );

    }
  );

}


// ========================================
// グレードフィルター
// ========================================

setupFilterButtons(
  "gradeButtons",
  selectedGrades
);


// ========================================
// 国家フィルター
// ========================================

setupFilterButtons(
  "nationButtons",
  selectedNations
);


// ========================================
// カード種類フィルター
// ========================================

setupFilterButtons(
  "cardTypeButtons",
  selectedCardTypes
);


// ========================================
// トリガー種類フィルター
// ========================================

setupFilterButtons(
  "triggerTypeButtons",
  selectedTriggerTypes
);


// ========================================
// 検索ボタン
// ========================================

document.getElementById("resetKeyword")?.addEventListener("click", () => {
  keyword.value = "";
  filterCards();
  keyword.focus();
});

if (searchButton) {

  searchButton.addEventListener(
    "click",
    filterCards
  );

}


// ========================================
// キーワード入力
// ========================================
// 
// キーワードを入力しただけでは
// 検索しない
//
// 「この条件で検索」を押したときだけ
// filterCards()を実行する
// ========================================


// ========================================
// リセットボタン
// ========================================

if (resetButton) {

  resetButton.addEventListener(
    "click",
    function () {

      // ========================================
      // キーワードをリセット
      // ========================================

      if (keyword) {

        keyword.value = "";
        if (keywordNameOnly) keywordNameOnly.checked = false;

      }


      // ========================================
      // 選択中のフィルターをリセット
      // ========================================

      if (document.getElementById('packFilter')) document.getElementById('packFilter').value = '';
      selectedGrades.length = 0;

      selectedNations.length = 0;

      selectedCardTypes.length = 0;

      selectedTriggerTypes.length = 0;
      selectedRegulation = "";
      updateGradeFilterAvailability();
      updateListAffiliationButtons();
      listRegulationButtons?.querySelectorAll("button").forEach(button => button.setAttribute("aria-pressed", "false"));


      // ========================================
      // フィルターボタンの選択状態を解除
      // ========================================

      document
        .querySelectorAll(
          ".filter-button"
        )
        .forEach(
          function (btn) {

            btn.classList.remove(
              "selected"
            );

          }
        );


      // ========================================
      // 全カードを表示
      // ========================================

      displayCards(
        cards
      );

    }
  );

}


// ========================================
// カード詳細ポップアップ関連
// ========================================

const cardModal =
  document.getElementById(
    "cardModal"
  );


const closeModalButton =
  document.getElementById(
    "closeModalButton"
  );


const cardModalOverlay =
  document.querySelector(
    ".card-modal-overlay"
  );


// ========================================
// カード詳細ポップアップを閉じる
// ========================================

function closeCardModal() {

  if (!cardModal) {

    return;

  }


  cardModal.classList.remove(
    "open"
  );


  cardModal.setAttribute(
    "aria-hidden",
    "true"
  );


  document.body.style.overflow =
    "";

}


// ========================================
// カード詳細ポップアップを開く
// ========================================

function openCardModal(
  card
) {
  document.dispatchEvent(new CustomEvent("vg-card-open", { detail: card }));

  // ========================================
  // カード画像
  // ========================================

  const modalCardImage =
    document.getElementById(
      "modalCardImage"
    );


  if (modalCardImage) {

    modalCardImage.src =
      card.image || "";


    modalCardImage.alt =
      card.name || "";

  }


  // ========================================
  // カード名
  // ========================================

  const modalCardName =
    document.getElementById(
      "modalCardName"
    );

  if (modalCardName) {

    modalCardName.innerHTML = "";

    // ========================================
    // カード名
    // ========================================

    const nameElement =
      document.createElement("div");

    nameElement.textContent =
      card.name || "";

    modalCardName.appendChild(
      nameElement
    );


    // ========================================
    // フリガナ
    // ========================================

    if (
      card.furigana
    ) {

      const furiganaElement =
        document.createElement("div");

      furiganaElement.textContent =
        `(${card.furigana})`;

      furiganaElement.style.fontSize =
        "0.65em";

      furiganaElement.style.fontWeight =
        "normal";

      furiganaElement.style.marginTop =
        "4px";

      furiganaElement.style.opacity =
        "0.8";

      modalCardName.appendChild(
        furiganaElement
      );

    }

  }


  // ========================================
  // カード番号
  // ========================================

  const display = value => (Array.isArray(value) ? value : [value])
    .map(item => String(item ?? '').trim()).filter(item => item && item !== 'なし').join(' / ');
  const { cardType, race, orderSubtype } = VGCardMetadata.normalizeOrderSubtype(card);
  const cardTypeRow = document.getElementById('modalCardType')?.closest('p');
  if (orderSubtype && cardTypeRow && !document.getElementById('modalOrderSubtype')) {
    const row = document.createElement('p');
    const label = document.createElement('strong');
    const value = document.createElement('span');
    label.textContent = 'オーダーの種類：';
    value.id = 'modalOrderSubtype';
    row.append(label, value);
    cardTypeRow.after(row);
  }
  for (const [id, value] of Object.entries({
    modalCardId: VGCardMetadata.number(card), modalGrade: card.grade, modalCardType: cardType,
    modalOrderSubtype: orderSubtype,
    modalTriggerType: card.triggerType, modalPower: card.power, modalShield: card.shield,
    modalNation: card.nation, modalClan: card.clan, modalRace: race, modalRarity: card.rarity
  })) {
    const field = document.getElementById(id);
    if (!field) continue;
    field.textContent = display(value);
    const row = field.closest('p');
    if (row) row.hidden = !field.textContent;
  }
  const rarity = document.getElementById('modalRarity')?.closest('p');
  if (rarity) {
    let metadata = document.getElementById('modalCardMetadata');
    if (!metadata) {
      metadata = document.createElement('div');
      metadata.id = 'modalCardMetadata';
      rarity.after(metadata);
    }
    const fields = [
      ['ペルソナライドアイコン', VGCardMetadata.personaIcon(card) ? 'あり' : ''],
      ['イマジナリーギフト', VGCardMetadata.gift(card) || VGCardMetadata.markerGift(card)],
      ['使用できるレギュレーション', VGCardMetadata.regulations(card).map(id => id + 'スタンダード').join(' / ')]
    ];
    metadata.replaceChildren(...fields.filter(([, value]) => value).map(([label, value]) => {
      const row = document.createElement('p'), title = document.createElement('strong');
      title.textContent = label + '：';
      row.append(title, value);
      return row;
    }));
  }
  const effect = document.getElementById('modalEffect');
  if (effect) {
    effect.textContent = display(card.effect);
    const section = effect.closest('.modal-section');
    if (section) section.hidden = !effect.textContent;
  }

  // ========================================
  // 収録パック
  // ========================================

  const cardSet =
    getCardSet(
      card.cardId
    );


  const packName =
    CARD_PACKS[
    cardSet
    ];


  const packSection =
    document.getElementById(
      "modalPackSection"
    );


  const pack =
    document.getElementById(
      "modalPack"
    );


  if (
    packSection &&
    pack &&
    packName
  ) {

    pack.textContent =
      packName;


    packSection.style.display =
      "block";

  }

  else if (
    packSection &&
    pack
  ) {

    pack.textContent =
      "";


    packSection.style.display =
      "none";

  }


  // ========================================
  // 相性のいいカード情報
  // ========================================

  const detail = card.relatedCards;


  displayCompatibleCards(
    card,
    detail
  );


  // ========================================
  // モーダルが存在しない場合
  // ========================================

  if (!cardModal) {

    return;

  }


  // ========================================
  // モーダル内部
  // ========================================

  const modalContent =
    cardModal.querySelector(
      ".card-modal-content"
    ) || cardModal;


  // ========================================
  // モーダルを開く前に
  // スクロール位置を一番上へ
  // ========================================

  cardModal.scrollTop =
    0;


  modalContent.scrollTop =
    0;


  // ========================================
  // モーダルを表示
  // ========================================

  cardModal.classList.add(
    "open"
  );


  cardModal.setAttribute(
    "aria-hidden",
    "false"
  );


  document.body.style.overflow =
    "hidden";


  // ========================================
  // 表示後にも一番上へ
  // ========================================

  requestAnimationFrame(
    function () {

      cardModal.scrollTop =
        0;


      modalContent.scrollTop =
        0;

    }
  );

}


// ========================================
// 相性のいいカード＆ライドライン表示
// （国家別ライドライン連動版）
// ========================================

// ドレス元の見出し例外はカード名で設定します。再録でも同じ名前なら適用します。
// 比較時は全角・半角と空白の違いを吸収します。
const DRESS_SOURCE_LABELS_BY_NAME = {
  "ヴェルリーナ・エクスペクター": "オーバードレス状態のユニット",
  "武装焔聖剣ストラヴェルリーナ": "ドレス元(トリクスタ1枚とそれぞれ別名のプレアドラゴンを2枚以上望む枚数)",
  "武装裁刃アルスヴェルリーナ": "ドレス元(トリクスタとそれぞれ別名のプレアドラゴンを1枚以上望む枚数)",
};

function getDressSourceLabel(card) {
  const normalizeName = value => String(value || "").normalize("NFKC").replace(/\s+/g, "");
  const override = Object.entries(DRESS_SOURCE_LABELS_BY_NAME)
    .find(([name]) => normalizeName(name) === normalizeName(card.name));
  if (override) return override[1];
  const effect = String(card.effect || "");
  // クロスオーバードレスにも「オーバードレス」が含まれるので先に判定。
  if (effect.includes("クロスオーバードレス")) return "ドレス元(トリクスタとプレアドラゴンそれぞれ1枚)";
  if (effect.includes("オーバードレス")) return "ドレス元(トリクスタ)";
  return "ドレス元";
}

// 別バージョンの表示順。左から優先したいレアリティを並べ替えてください。
// ここにないレアリティは末尾。同じレアリティ内はカード番号順です。
const OTHER_VERSION_RARITY_ORDER = ["DSR", "SEC", "FFR", "FR", "SR", "RRR", "RR", "R", "C"];

function getOtherVersionIds(currentCard, detail) {
  const normalizeName = name => String(name || "").normalize("NFKC").replace(/\s+/g, "");
  const name = normalizeName(currentCard.name);
  // 手動登録された関連カードも、同名・同じ種類という条件を迂回させない。
  const type = card => normalizeName(card.cardType);
  const trigger = card => normalizeName(card.triggerType);
  const rank = rarity => {
    const index = OTHER_VERSION_RARITY_ORDER.indexOf(String(rarity || "").trim());
    return index < 0 ? OTHER_VERSION_RARITY_ORDER.length : index;
  };
  return [...new Map(cards.filter(card => card.cardId && card.cardId !== currentCard.cardId &&
    (name && normalizeName(card.name) === name && type(currentCard) && type(card) === type(currentCard) &&
      (type(currentCard) !== "トリガーユニット" || trigger(card) === trigger(currentCard))))
    .map(card => [card.cardId, card])).values()]
    .sort((a, b) => rank(a.rarity) - rank(b.rarity) ||
      String(a.cardId).localeCompare(String(b.cardId), "ja", { numeric: true }))
    .map(card => card.cardId);
}

function displayCompatibleCards(
  currentCard,
  detail
) {

  const section =
    document.getElementById(
      "compatibleCardsSection"
    );


  if (!section) {

    return;

  }


  section.innerHTML = "";
  const otherVersionIds = getOtherVersionIds(currentCard, detail);
  if (otherVersionIds.length) {
    renderCompatible(section, "別バージョン", otherVersionIds);
  }
  if (!detail) {
    section.style.display = otherVersionIds.length ? "block" : "none";
    return;
  }

  // ========================================
  // 国家別データかどうか確認
  // ========================================

  const isNationType =
    detail.KS ||
    detail.DS ||
    detail.DE ||
    detail.BG ||
    detail.SK ||
    detail.LM;


  // ========================================
  // 通常の配列形式
  // ========================================

  if (!isNationType) {

    // ========================================
    // ライドライン
    // ========================================

    if (
      detail.rideLine &&
      Array.isArray(
        detail.rideLine
      )
    ) {

      renderRideLine(
        section,
        detail.rideLine
      );

    }

    if (Array.isArray(detail.legionMate) && detail.legionMate.some(Boolean)) {
      renderCompatible(section, "レギオンメイト", detail.legionMate);
    }
    for (const [key, label] of [["dressSource", getDressSourceLabel(currentCard)]]) {
      if (Array.isArray(detail[key]) && detail[key].some(Boolean)) {
        renderCompatible(section, label, detail[key]);
      }
    }


    // ========================================
    // 必須カード
    // ========================================

    if (
      detail.required &&
      Array.isArray(
        detail.required
      )
    ) {

      renderCompatible(
        section,
        "必須級カード",
        detail.required
      );

    }


    // ========================================
    // おすすめカード
    // ========================================

    if (
      detail.recommended &&
      Array.isArray(
        detail.recommended
      )
    ) {

      renderCompatible(
        section,
        "おすすめカード",
        detail.recommended
      );

    }


    // ========================================
    // 配列そのものの場合
    // ========================================

    else if (
      Array.isArray(detail)
    ) {

      renderCompatible(
        section,
        "相性のいいカード",
        detail
      );

    }


    section.style.display =
      "block";


    return;

  }


  // ========================================
  // 国家名
  // ========================================

  const nationNames = {

    "DE":
      "ドラゴンエンパイア",

    "KS":
      "ケテルサンクチュアリ",

    "DS":
      "ダークステイツ",

    "BG":
      "ブラントゲート",

    "SK":
      "ストイケイア",

    "LM":
      "リリカルモナステリオ"

  };

  // ========================================
  // 国家ごとのボタン色
  // ========================================

  const nationColors = {

    "DE": {
      background: "#e74c3c",
      color: "#fff",
      border: "#c0392b"
    },

    "KS": {
      background: "#f1c40f",
      color: "#333",
      border: "#d4ac0d"
    },

    "DS": {
      background: "#8e44ad",
      color: "#fff",
      border: "#71368a"
    },

    "BG": {
      background: "#3498db",
      color: "#fff",
      border: "#2980b9"
    },

    "SK": {
      background: "#27ae60",
      color: "#fff",
      border: "#1e8449"
    },

    "LM": {
      background: "#e84393",
      color: "#fff",
      border: "#c2185b"
    }

  };


  // ========================================
  // 国家一覧を取得
  // ========================================

  const nations =
    Object.keys(
      detail
    ).filter(
      function (k) {

        return (
          ["KS", "DS", "DE", "BG", "SK", "LM"].includes(k)
        );

      }
    );


  // ========================================
  // 国家ボタンを作成
  // ========================================

  if (
    nations.length > 0
  ) {

    let buttonsHTML =
      "";


    nations.forEach(
      function (nationCode) {

        const nationName =
          nationNames[
          nationCode
          ] ||
          nationCode;


        buttonsHTML += `
                    <button
                        class="nation-btn"
                        data-nation="${nationCode}"
                        style="
                            padding:6px 12px;
                            cursor:pointer;
                            border:1px solid #ccc;
                            background-color:#f0f0f0;
                            border-radius:4px;
                            font-weight:bold;
                        "
                    >
                        ${nationName}
                    </button>
                `;

      }
    );


    // ========================================
    // 国家切り替えエリア
    // ========================================

    const containerHTML = `
            <div
                id="nationButtons"
                style="
                    margin-bottom:15px;
                    display:flex;
                    gap:10px;
                    flex-wrap:wrap;
                "
            >
                ${buttonsHTML}
            </div>

            <div id="nationContentArea"></div>
        `;


    section.insertAdjacentHTML(
      "beforeend",
      containerHTML
    );


    const contentArea =
      section.querySelector(
        "#nationContentArea"
      );


    // ========================================
    // 国家を切り替える処理
    // ========================================

    const updateNationView =
      function (nation) {

        // ========================================
        // 国家ボタンの色を変更
        // ========================================

        section
          .querySelectorAll(
            ".nation-btn"
          )
          .forEach(
            function (btn) {

              if (
                btn.dataset.nation === nation
              ) {

                // ========================================
                // 選択中の国家
                // ========================================

                const color =
                  nationColors[
                  btn.dataset.nation
                  ];

                if (color) {

                  btn.style.backgroundColor =
                    color.background;

                  btn.style.color =
                    color.color;

                  btn.style.borderColor =
                    color.border;

                }

              }

              else {

                // ========================================
                // 選択されていない国家
                // ========================================

                btn.style.backgroundColor =
                  "#f0f0f0";

                btn.style.color =
                  "#333";

                btn.style.borderColor =
                  "#ccc";

              }

            }
          );


        // ========================================
        // 国家データを取得
        // ========================================

        const nationData =
          detail[
          nation
          ];


        contentArea.innerHTML =
          "";


        if (!nationData) {

          return;

        }


        // ========================================
        // オブジェクト形式
        // ========================================

        if (
          typeof nationData === "object" &&
          !Array.isArray(nationData)
        ) {

          // ========================================
          // ライドライン
          // ========================================

          if (
            nationData.rideLine &&
            Array.isArray(
              nationData.rideLine
            )
          ) {

            renderRideLine(
              contentArea,
              nationData.rideLine
            );

          }

          if (Array.isArray(nationData.legionMate) && nationData.legionMate.some(Boolean)) {
            renderCompatible(contentArea, "レギオンメイト", nationData.legionMate);
          }
          for (const [key, label] of [["dressSource", getDressSourceLabel(currentCard)]]) {
            if (Array.isArray(nationData[key]) && nationData[key].some(Boolean)) {
              renderCompatible(contentArea, label, nationData[key]);
            }
          }


          // ========================================
          // 必須カード
          // ========================================

          if (
            nationData.required &&
            Array.isArray(
              nationData.required
            )
          ) {

            renderCompatible(
              contentArea,
              "必須級カード",
              nationData.required
            );

          }


          // ========================================
          // おすすめカード
          // ========================================

          if (
            nationData.recommended &&
            Array.isArray(
              nationData.recommended
            )
          ) {

            renderCompatible(
              contentArea,
              "おすすめカード",
              nationData.recommended
            );

          }

        }


        // ========================================
        // 配列形式
        // ========================================

        else if (
          Array.isArray(
            nationData
          )
        ) {

          renderCompatible(
            contentArea,
            "相性のいいカード",
            nationData
          );

        }

      };


    // ========================================
    // 国家ボタンにクリックイベント
    // ========================================

    section
      .querySelectorAll(
        ".nation-btn"
      )
      .forEach(
        function (btn) {

          btn.onclick =
            function () {

              updateNationView(
                btn.dataset.nation
              );

            };

        }
      );


    // ========================================
    // 最初の国家を表示
    // ========================================

    updateNationView(
      nations[0]
    );

  }


  section.style.display =
    "block";

}


// ========================================
// ライドラインを描画する
// ========================================

function renderRideLine(
  container,
  ids
) {

  const html = `
        <div style="margin-bottom:20px;">

            <h3>ライドライン</h3>

            <div
                class="rideLineList"
                style="
                    display:flex;
                    flex-wrap:wrap;
                    gap:5px;
                    margin-top:10px;
                "
            ></div>

        </div>

        <hr
            style="
                border:0;
                border-top:1px solid #eee;
                margin:15px 0;
            "
        >
    `;


  container.insertAdjacentHTML(
    "beforeend",
    html
  );


  const listContainer =
    container.lastElementChild
      .previousElementSibling
      .querySelector(
        ".rideLineList"
      );


  // ========================================
  // ライドラインカードを表示
  // ========================================

  const byId = new Map(cards.map(card => [card.cardId, card]));
  const line = ids.map(id => byId.get(id)).filter(Boolean);
  line.sort(VGDeckRules.compareRideCards);
  line.forEach(function (foundCard) {
      if (foundCard) {

        const img =
          document.createElement(
            "img"
          );


        img.src =
          foundCard.image || "";


        img.alt =
          foundCard.name || "";


        img.style.width =
          "200px";


        img.style.cursor =
          "pointer";


        img.onclick =
          function () {

            openCardModal(
              foundCard
            );

          };


        listContainer.appendChild(
          img
        );

      }

    }
  );

}


// ========================================
// 必須カード・おすすめカードを描画
// ========================================

function renderCompatible(
  container,
  title,
  ids
) {

  const html = `
        <div style="margin-bottom:20px;">

            <h3>${title}</h3>

            <div
                class="compList"
                style="
                    display:flex;
                    flex-wrap:wrap;
                    gap:5px;
                    margin-top:10px;
                "
            ></div>

        </div>
    `;


  container.insertAdjacentHTML(
    "beforeend",
    html
  );


  const listContainer =
    container
      .lastElementChild
      .querySelector(
        ".compList"
      );


  // ========================================
  // データがない場合
  // ========================================

  if (
    !ids ||
    ids.length === 0
  ) {

    listContainer.innerHTML =
      "<p>データはありません。</p>";


    return;

  }


  // ========================================
  // カードを表示
  // ========================================

  ids.forEach(
    function (id) {

      if (!id) {

        return;

      }


      const foundCard =
        cards.find(
          function (c) {

            return (
              c.cardId === id
            );

          }
        );


      if (foundCard) {

        const img =
          document.createElement(
            "img"
          );


        img.src =
          foundCard.image || "";


        img.alt =
          foundCard.name || "";


        img.style.width =
          "200px";


        img.style.cursor =
          "pointer";


        img.onclick =
          function () {

            openCardModal(
              foundCard
            );

          };


        listContainer.appendChild(
          img
        );

      }

    }
  );

}


// ========================================
// モーダルを閉じるボタン
// ========================================

if (
  closeModalButton
) {

  closeModalButton.addEventListener(
    "click",
    closeCardModal
  );

}


// ========================================
// モーダルの外側をクリック
// ========================================

if (
  cardModalOverlay
) {

  cardModalOverlay.addEventListener(
    "click",
    closeCardModal
  );

}


// ========================================
// ESCキーでモーダルを閉じる
// ========================================

document.addEventListener(
  "keydown",
  function (event) {

    if (
      event.key === "Escape"
    ) {

      closeCardModal();

    }

  }
);


// ========================================
// カードを表示する関数
// ========================================

function displayCards(
  cardData
) {

  if (!cardList) {

    return;

  }


  // ========================================
  // 現在の表示をクリア
  // ========================================

  // ========================================
  // カードが0件の場合
  // ========================================

  if (
    !cardData ||
    cardData.length === 0
  ) {

    cardList.innerHTML =
      "<p>該当するカードがありません。</p>";


    return;

  }


  // ========================================
  // カードを並び替え
  // ========================================

  const sortedCards =
    [
      ...cardData
    ].sort(
      compareCards
    );


  // ========================================
  // カードを1枚ずつ表示
  // ========================================

  CardCatalog.renderCardList(cardList, sortedCards,
    function (card) {

      const div =
        document.createElement(
          "div"
        );


      div.className =
        "card";


      // ========================================
      // カード画像
      // ========================================

      const image =
        document.createElement(
          "img"
        );


      image.loading = "lazy";
      image.decoding = "async";
      image.src =
        card.image || "";


      image.alt =
        card.name || "";

      // ========================================
      // 画像をクリック
      // ========================================

      image.addEventListener(
        "click",
        function () {

          openCardModal(
            card
          );

        }
      );

      // ========================================
      // カードを画面に追加
      // ========================================

      div.appendChild(
        image
      );

      // ========================================
      // 削除ボタン
      // ========================================

      if (
        SHOW_DELETE_BUTTON
      ) {

        const deleteButton =
          document.createElement(
            "button"
          );


        deleteButton.textContent =
          "このカードを削除";


        deleteButton.className =
          "delete-button";


        // ========================================
        // 削除ボタンをクリック
        // ========================================

        deleteButton.addEventListener(
          "click",
          function (event) {

            event.stopPropagation();


            // ========================================
            // 削除確認
            // ========================================

            const answer =
              confirm(
                `「${card.name}」を削除しますか？`
              );


            if (!answer) {

              return;

            }


            // ========================================
            // JSON方式
            // ========================================
            //
            // JSONファイル自体は変更できないため、
            // 現在読み込んでいるcards配列から削除
            // ========================================

            cards =
              cards.filter(
                function (c) {

                  return (
                    c.cardId !==
                    card.cardId
                  );

                }
              );


            // ========================================
            // 現在の検索条件で再表示
            // ========================================

            filterCards();


            alert(
              "カードを削除しました。\n\n" +
              "※JSONファイル自体は変更されません。"
            );

          }
        );


        div.appendChild(
          deleteButton
        );

      }


      // ========================================
      // カード一覧に追加
      // ========================================

      return div;
    }
  );

}


// ========================================
// 検索・フィルター処理
// ========================================

function filterCards() {
  const pack = document.getElementById('packFilter')?.value;
  const filters = {
    keyword: VGCardMetadata.searchText(keyword?.value).trim(), nameOnly: keywordNameOnly?.checked,
    format: selectedRegulation, grades: selectedGrades, affiliations: selectedNations,
    cardTypes: selectedCardTypes, triggers: selectedTriggerTypes
  };
  displayCards(cards.filter(card=>(!pack || getCardSet(card.cardId) === pack) && VGCardMetadata.matchesListFilters(card,filters)));
}

// ========================================
// 一番上へ戻るボタン
// ========================================

const backToTopButton =
  document.getElementById("backToTopButton");

backToTopButton?.addEventListener(
  "click",
  function () {

    window.scrollTo({
      top: 0,
      behavior: "smooth"
    });

  }
);

// 検索入力欄ではEnterでも検索する。日本語の変換確定では実行しない。
document.querySelectorAll('.search-area input[type="text"], .search-area input[type="search"], .search-area input[type="number"]').forEach(input => {
  input.addEventListener("keydown", event => {
    if (event.key !== "Enter" || event.isComposing || event.keyCode === 229 || event.repeat) return;
    event.preventDefault();
    searchButton?.click();
  });
});

// 登録カードに存在する収録弾を候補にする。新しい弾も番号から自動追加。
function populatePackFilter() {
  const select = document.getElementById('packFilter');
  if (select) populateVGPackOptions(select,cards);
}
document.getElementById('packFilter')?.addEventListener('change', () => filterCards());
