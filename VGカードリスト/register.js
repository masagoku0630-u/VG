// Vスタンダードへの対応は商品単位ではなく、カードごとに保存する。
const vStandardButton = document.getElementById("vStandardButton");
const personaRideButton = document.getElementById("personaRideIcon");
const dStandardCheckbox = document.getElementById("dStandard");
const imaginaryGiftSelect = document.getElementById("imaginaryGift");
const metadataEdited = new Set();
function setMetadataButton(button, enabled) {
  button.setAttribute("aria-pressed", String(enabled));
  button.classList.toggle("selected", enabled);
}
function setVStandard(enabled) {
  setMetadataButton(vStandardButton, enabled);
  document.getElementById("imaginaryGiftField").hidden = !enabled;
  imaginaryGiftSelect.disabled = !enabled;
}
vStandardButton.addEventListener("click", () => {
  metadataEdited.add('V');
  setVStandard(vStandardButton.getAttribute("aria-pressed") !== "true");
});
personaRideButton.addEventListener('click', () => {
  metadataEdited.add('persona');
  setMetadataButton(personaRideButton, personaRideButton.getAttribute('aria-pressed') !== 'true');
});
personaRideButton.disabled = true;
dStandardCheckbox.addEventListener('change', () => metadataEdited.add('D'));
function applyNumberDefaults() {
  const number = document.getElementById('cardId').value.trim();
  const cardType = document.getElementById('cardType').value;
  const grade = document.getElementById('grade').value;
  const d = VGCardMetadata.isDNumber(number);
  personaRideButton.disabled = !VGCardMetadata.allowsPersonaIcon({cardType, grade});
  if (personaRideButton.disabled) {
    metadataEdited.delete('persona');
    setMetadataButton(personaRideButton, false);
  } else if (!metadataEdited.has('persona')) {
    setMetadataButton(personaRideButton, VGCardMetadata.defaultPersonaIcon({cardId:number, cardType, grade}));
  }
  if (!metadataEdited.has('D')) dStandardCheckbox.checked = d;
  if (!metadataEdited.has('V')) setVStandard(VGCardMetadata.isVNumber(number) && cardType !== 'Gユニット');
}
document.getElementById('cardId').addEventListener('input', applyNumberDefaults);
document.getElementById('cardType').addEventListener('change', applyNumberDefaults);
document.getElementById('grade').addEventListener('change', applyNumberDefaults);
function loadRegistrationMetadata(card) {
  const saved = VGCardMetadata.normalize(card);
  metadataEdited.clear();
  for (const field of ['D', 'V', 'persona']) metadataEdited.add(field);
  personaRideButton.disabled = !VGCardMetadata.allowsPersonaIcon(saved);
  setMetadataButton(personaRideButton, saved.personaRideIcon);
  dStandardCheckbox.checked = saved.regulations.includes('D');
  setVStandard(saved.vStandard);
  imaginaryGiftSelect.value = saved.imaginaryGift;
}
function resetRegistrationMetadata() {
  metadataEdited.clear();
  personaRideButton.disabled = true;
  setMetadataButton(personaRideButton, false);
  dStandardCheckbox.checked = false;
  imaginaryGiftSelect.value = '';
  setVStandard(false);
}
function registrationMetadata() {
  const vStandard = vStandardButton.getAttribute('aria-pressed') === 'true';
  return {
    vStandard,
    personaRideIcon: !personaRideButton.disabled && personaRideButton.getAttribute('aria-pressed') === 'true',
    regulations: [...(dStandardCheckbox.checked ? ['D'] : []), ...(vStandard ? ['V'] : []), 'P'],
    imaginaryGift: vStandard ? imaginaryGiftSelect.value : ''
  };
}

// 効果テキスト専用。日本語・能力アイコンの括弧・長音符は変更しません。
function normalizeEffectText(value) {
  return String(value ?? "").replace(/[！-～]/g, char => String.fromCharCode(char.charCodeAt(0) - 0xFEE0))
    .replace(/　/g, " ").replace(/[−﹣]/g, "-").replace(/﹢/g, "+");
}
function normalizeEffectCard(card) {
  if (!card || typeof card !== "object") return card;
  const result = { ...card };
  if (typeof result.effect === "string") result.effect = normalizeEffectText(result.effect);
  for (const side of ["sideA", "sideB"]) if (result[side]) result[side] = normalizeEffectCard(result[side]);
  return result;
}
function normalizeEffectInputs() {
  document.querySelectorAll('#effect, #effectA, #effectB').forEach(field => {
    const start = field.selectionStart, end = field.selectionEnd;
    const value = normalizeEffectText(field.value);
    if (field.value !== value) { field.value = value; field.setSelectionRange(start, end); }
  });
}
document.addEventListener("input", event => {
  if (!event.isComposing && ["effect", "effectA", "effectB"].includes(event.target.id)) normalizeEffectInputs();
});
document.addEventListener("compositionend", normalizeEffectInputs);
// 保存ボタンの処理が値を読む前に、貼り付け・読み込み済みの値も揃える。
document.addEventListener("click", normalizeEffectInputs, true);
document.addEventListener("submit", normalizeEffectInputs, true);

// この登録ページ専用のJSONバックアップ処理。
(function (global) {
  "use strict";

  function readAll(db, storeName) {
    return new Promise(function (resolve, reject) {
      const transaction = db.transaction(storeName, "readonly");
      const request = transaction.objectStore(storeName).getAll();
      transaction.oncomplete = function () { resolve(request.result); };
      transaction.onabort = function () { reject(transaction.error); };
    });
  }

  function importCards(db, storeName, cards, isCard) {
    if (!Array.isArray(cards)) {
      return Promise.reject(new Error("無効なJSONファイル形式です（配列データではありません）。"));
    }
    // 別ゲームのファイルを選んだ場合は、一部だけ取り込まず全体を中止する。
    if (cards.some(function (card) { return card && card.cardId && !isCard(card); })) {
      return Promise.reject(new Error("このゲームのカードデータではありません。JSONファイルを確認してください。"));
    }
    return new Promise(function (resolve, reject) {
      const counts = { added: 0, duplicate: 0, invalid: 0 };
      const transaction = db.transaction(storeName, "readwrite");
      const store = transaction.objectStore(storeName);
      // 同じファイル内の重複も、最初の1件だけを追加する。
      const seen = new Set();
      cards.forEach(function (card) {
        if (!card || typeof card.cardId !== "string" || !card.cardId.trim()) {
          counts.invalid++;
          return;
        }
        if (seen.has(card.cardId)) { counts.duplicate++; return; }
        seen.add(card.cardId);
        const request = store.get(card.cardId);
        request.onsuccess = function () {
          if (request.result) { counts.duplicate++; return; }
          store.add(normalizeEffectCard(VGCardMetadata.normalize(card)));
          counts.added++;
        };
      });
      transaction.oncomplete = function () { resolve(counts); };
      transaction.onabort = function () { reject(transaction.error || new Error("インポートに失敗しました。")); };
    });
  }

  function bindBackup(options) {
    const exportButton = document.getElementById("exportJsonButton");
    const importInput = document.getElementById("importJsonInput");
    if (exportButton) exportButton.textContent = "JSONバックアップをダウンロード";
    async function exportJson() {
      if (exportButton.disabled) return;
      exportButton.disabled = true;
      let db;
      try {
        const response = await CardCatalog.fetch(options.sourceUrl || "cards_data.json", { cache: "no-store" });
        if (!response.ok) throw new Error("現在のJSONを取得できないため、書き出しを中止しました。");
        const publishedCards = await response.json();
        if (!Array.isArray(publishedCards) || publishedCards.some(card => !card || typeof card.cardId !== "string" || !card.cardId.trim() || !options.isCard(card))) {
          throw new Error("現在のJSONのカード形式が不正です。");
        }
        if (new Set(publishedCards.map(card => card.cardId)).size !== publishedCards.length) {
          throw new Error("現在のJSONに重複するカード番号があります。");
        }
        db = await options.openDatabase();
        const localCards = (await readAll(db, options.storeName)).map(normalizeEffectCard);
        if (localCards.some(card => !card || typeof card.cardId !== "string" || !card.cardId.trim() || !options.isCard(card))) {
          throw new Error("ブラウザ内のカード形式が不正です。");
        }
        const cards = mergeExportCards(publishedCards, localCards).map(VGCardMetadata.normalize);
        if (!cards.length) { alert("保存するカードデータがありません。"); return; }
        await CardCatalog.convertExportImages(cards);
        const json = JSON.stringify(cards, null, 2);
        const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
        const link = document.createElement("a");
        link.href = url; link.download = options.fileName;
        document.body.appendChild(link); link.click(); link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        alert("JSONバックアップのダウンロードを開始しました（" + cards.length + "件）。\nダウンロードしたJSONで、元フォルダの同名ファイルを置き換えてください。");
      } catch (error) {
        console.error(error);
        alert("JSONの書き出しに失敗しました。\n" + (error.message || error));
      } finally {
        if (db && options.closeDatabase) db.close();
        exportButton.disabled = false;
      }
    }
    if (exportButton) exportButton.addEventListener("click", exportJson);
    if (importInput) importInput.addEventListener("change", async function () {
      const file = importInput.files[0];
      if (!file) return;
      importInput.disabled = true;
      let db;
      try {
        const cards = JSON.parse(await file.text());
        db = await options.openDatabase();
        const counts = await importCards(db, options.storeName, cards, options.isCard);
        alert(`インポートが完了しました。\n追加: ${counts.added}件\nスキップ(重複): ${counts.duplicate}件\n無効: ${counts.invalid}件`);
      } catch (error) {
        console.error(error);
        alert("JSONの読み込みに失敗しました。" + (error.message || ""));
      } finally {
        if (db && options.closeDatabase) db.close();
        importInput.value = "";
        importInput.disabled = false;
      }
    });
  }

  function mergeExportCards(publishedCards, localCards) {
    // 配信用JSONのカードを落とさず、このブラウザで登録・編集した同番号を優先する。
    const merged = new Map(publishedCards.map(card => [card.cardId, normalizeEffectCard(card)]));
    for (const card of localCards) {
      const previous = merged.get(card.cardId);
      const next = normalizeEffectCard(card);
      if (next.relatedCards == null && previous?.relatedCards != null) next.relatedCards = previous.relatedCards;
      for (const field of ['personaRideIcon', 'imaginaryGift', 'regulations']) {
        if (next[field] === undefined && previous?.[field] !== undefined) next[field] = previous[field];
      }
      merged.set(card.cardId,next);
    }
    return [...merged.values()];
  }
  global.CardRegistration = { bindBackup: bindBackup, importCards: importCards, mergeExportCards: mergeExportCards };
})(window);

// ========================================
// データベース（IndexedDB）の初期設定
// ========================================

let db;
const DB_NAME = "VanguardCardDB";
const STORE_NAME = "cards";
const DB_VERSION = 1;

const request = indexedDB.open(DB_NAME, DB_VERSION);

request.onerror = function (event) {
  console.error("データベースを開けませんでした:", event.target.error);
  alert("データベースの初期化に失敗しました。");
};

request.onsuccess = function (event) {
  db = event.target.result;
  console.log("データベースの準備ができました！");
};

request.onupgradeneeded = function (event) {
  const database = event.target.result;
  if (!database.objectStoreNames.contains(STORE_NAME)) {
    database.createObjectStore(STORE_NAME, { keyPath: "cardId" });
  }
};


// ========================================
// カード登録処理
// ========================================


// ========================================
// 登録ボタン
// ========================================

const registerButton =
  document.getElementById("registerButton");


// ========================================
// 上書きフォーム
// ========================================


// ========================================
// 上書きするカード番号
// ========================================

const overwriteCardIdInput =
  document.getElementById(
    "overwriteCardId"
  );


// ========================================
// カード情報読み込みボタン
// ========================================

const loadOverwriteButton =
  document.getElementById(
    "loadOverwriteButton"
  );


// ========================================
// カード上書きボタン
// ========================================

const overwriteButton =
  document.getElementById(
    "overwriteButton"
  );


// ========================================
// 上書き対象として読み込んだカード
// ========================================

let overwriteTargetCard = null;


// ========================================
// 画像プレビュー用
// ========================================

const imageInput =
  document.getElementById("image");

const imagePreview =
  document.getElementById("imagePreview");

const imagePreviewContainer =
  document.getElementById(
    "imagePreviewContainer"
  );


// ========================================
// 画像プレビューの初期状態
// ========================================

if (imagePreviewContainer) {

  imagePreviewContainer.style.display =
    "none";

}


// ========================================
// 画像が選択されたとき
// ========================================

imageInput.addEventListener(
  "change",
  function () {

    const imageFile =
      imageInput.files[0];


    if (!imageFile) {

      // 新しい画像が選択されていない場合、
      // 上書き対象カードの画像がある場合は
      // 元の画像を表示したままにする

      if (
        overwriteTargetCard &&
        overwriteTargetCard.image
      ) {

        imagePreview.src =
          overwriteTargetCard.image;

        imagePreviewContainer.style.display =
          "block";

      }

      else {

        imagePreviewContainer.style.display =
          "none";

        imagePreview.src =
          "";

      }

      return;

    }


    const reader =
      new FileReader();


    reader.onload =
      function (event) {

        imagePreview.src =
          event.target.result;

        imagePreviewContainer.style.display =
          "block";

      };


    reader.readAsDataURL(imageFile);

  }
);


// ========================================
// 国家選択
// ========================================

let selectedNations = [];


// ========================================
// 国家ボタンを取得
// ========================================

const nationButtons =
  document.querySelectorAll(
    ".nation-button"
  );


// ========================================
// 国家ボタンの処理
// ========================================
nationButtons.forEach(
  function (button) {
    button.addEventListener(
      "click",
      function () {
        const value =
          button.dataset.value;


        // ========================================
        // 「なし」を選択した場合
        // ========================================

        if (value === "なし") {

          // 「なし」がすでに選択されている場合
          // もう一度押すと解除
          if (
            selectedNations.includes(
              "なし"
            )
          ) {

            selectedNations =
              selectedNations.filter(
                function (nation) {
                  return nation !== "なし";
                }
              );

            button.classList.remove(
              "selected"
            );


            // 他の国家の無効化を解除
            nationButtons.forEach(
              function (otherButton) {
                otherButton.disabled = false;
                otherButton.classList.remove(
                  "disabled-by-none"
                );
              }
            );

          }

          // 「なし」が選択されていない場合
          else {

            // 「なし」だけを選択状態にする
            selectedNations = [
              "なし"
            ];


            // 他の国家ボタンを無効化
            nationButtons.forEach(
              function (otherButton) {

                otherButton.classList.remove(
                  "selected"
                );

                // 「なし」以外を無効化して
                // クランと同じ見た目にする
                if (
                  otherButton.dataset.value !==
                  "なし"
                ) {
                  otherButton.disabled = true;

                  otherButton.classList.add(
                    "disabled-by-none"
                  );
                }

              }
            );


            // 「なし」ボタンを選択状態にする
            button.classList.add(
              "selected"
            );

          }

          return;
        }



        // ========================================
        // 「なし」が選択されている場合
        // 他の国家を選択できないようにする
        // ========================================

        if (
          selectedNations.includes(
            "なし"
          )
        ) {
          return;
        }


        // ========================================
        // 「無国家」を選択した場合
        // ========================================

        if (value === "無国家") {

          if (
            selectedNations.includes(
              "無国家"
            )
          ) {

            selectedNations =
              selectedNations.filter(
                function (nation) {
                  return nation !== "無国家";
                }
              );

            button.classList.remove(
              "selected"
            );

          }

          else {

            selectedNations = [
              "無国家"
            ];


            nationButtons.forEach(
              function (otherButton) {
                otherButton.classList.remove(
                  "selected"
                );
              }
            );


            button.classList.add(
              "selected"
            );

          }

          return;
        }


        // ========================================
        // 通常の国家を選択
        // ========================================

        selectedNations =
          selectedNations.filter(
            function (nation) {
              return nation !== "無国家";
            }
          );


        const noneButton =
          document.querySelector(
            '.nation-button[data-value="無国家"]'
          );


        if (noneButton) {
          noneButton.classList.remove(
            "selected"
          );
        }


        const index =
          selectedNations.indexOf(
            value
          );


        if (index !== -1) {

          selectedNations.splice(
            index,
            1
          );

          button.classList.remove(
            "selected"
          );

        }

        else {

          selectedNations.push(
            value
          );

          button.classList.add(
            "selected"
          );

        }

      }
    );
  }
);



// ========================================
// クラン選択
// ========================================
//
// クランは基本的に1つだけ選択
// 「なし」を選ぶと他のクランを解除
// ========================================

let selectedClan = "";

// ========================================
// クランごとの検索用国家
// ========================================
//
// 国家が「なし」で、クランだけが登録されている場合に
// 検索時だけ使用する国家を設定します。
//
// 例：
// 「ギアクロニクル」が登録されたカードは
// 検索上では「ダークステイツ」として扱います。
// ========================================

const CLAN_SEARCH_NATION_MAP = {
  "ロイヤルパラディン": "ケテルサンクチュアリ",
  "ゴールドパラディン": "ケテルサンクチュアリ",
  "オラクルシンクタンク": "ケテルサンクチュアリ",
  "エンジェルフェザー": "ケテルサンクチュアリ",
  "シャドウパラディン": "ケテルサンクチュアリ",
  "ジェネシス": "ケテルサンクチュアリ",

  "かげろう": "ドラゴンエンパイア",
  "ぬばたま": "ドラゴンエンパイア",
  "たちかぜ": "ドラゴンエンパイア",
  "むらくも": "ドラゴンエンパイア",
  "なるかみ": "ドラゴンエンパイア",

  "ノヴァグラップラー": "ブラントゲート",
  "ディメンジョンポリス": "ブラントゲート",
  "リンクジョーカー": "ブラントゲート",

  "スパイクブラザーズ": "ダークステイツ",
  "ダークイレギュラーズ": "ダークステイツ",
  "ペイルムーン": "ダークステイツ",
  "ギアクロニクル": "ダークステイツ",

  "グランブルー": "ストイケイア",
  "アクアフォース": "ストイケイア",
  "メガコロニー": "ストイケイア",
  "グレートネイチャー": "ストイケイア",
  "ネオネクタール": "ストイケイア",

  "バミューダ△": "リリカルモナステリオ",
  // クレイエレメンタルはすべての国家に対応。
  "クレイエレメンタル": ["ケテルサンクチュアリ", "ドラゴンエンパイア", "ブラントゲート", "ダークステイツ", "ストイケイア", "リリカルモナステリオ"],
};

// ========================================
// クラン対応国家の検索用付与設定
// ========================================

const addSearchNationCheckbox =
  document.getElementById(
    "addSearchNation"
  );

// ========================================
// クラン対応国家の検索用付与欄を更新
// ========================================

function updateSearchNationOption() {

  const option =
    document.getElementById(
      "searchNationOption"
    );

  if (!option) {
    return;
  }

  const selectedClanNation =
    CLAN_SEARCH_NATION_MAP[selectedClan];

  // ========================================
  // 国家「なし」かつ
  // 対応するクランが存在する場合
  // ========================================

  if (
    selectedNations.includes("なし") &&
    selectedClanNation
  ) {

    option.style.display =
      "block";

  }

  // ========================================
  // それ以外
  // ========================================

  else {

    option.style.display =
      "none";

  }

}

// ========================================
// クランボタンを取得
// ========================================

const clanButtons =
  document.querySelectorAll(
    ".clan-button"
  );


// ========================================
// クラン選択欄
// ========================================

const clanField =
  document.getElementById(
    "clanField"
  );


// ========================================
// クランボタンの処理
// ========================================

clanButtons.forEach(
  function (button) {

    button.addEventListener(
      "click",
      function () {

        // 無効状態の場合は
        // 外側のクリック処理で有効化されるため
        // ここでは何もしない
        if (
          clanField &&
          clanField.classList.contains("disabled")
        ) {

          return;

        }


        const value =
          button.dataset.value;


        // ========================================
        // 「なし」を選択
        // ========================================

        if (value === "なし") {

          // すでに「なし」なら解除

          if (
            selectedClan === "なし"
          ) {

            selectedClan = "";

            button.classList.remove(
              "selected"
            );

            // 他のクランの無効化を解除
            clanButtons.forEach(
              function (otherButton) {
                otherButton.disabled = false;
                otherButton.classList.remove("disabled-by-none");
              }
            );

            return;

          }


          // 他のクランをすべて解除し、非選択状態にする
          clanButtons.forEach(
            function (otherButton) {

              otherButton.classList.remove(
                "selected"
              );

              // 「なし」以外を無効化してクラスを追加
              if (otherButton.dataset.value !== "なし") {
                otherButton.disabled = true;
                otherButton.classList.add("disabled-by-none");
              }

            }
          );


          selectedClan =
            "なし";


          button.classList.add(
            "selected"
          );


          return;

        }


        // ========================================
        // 通常のクランを選択
        // ========================================

        if (
          selectedClan === value
        ) {

          // 同じボタンを押したら解除

          selectedClan = "";

          button.classList.remove(
            "selected"
          );

          return;

        }


        // 他のクランを解除し、すべてのボタンを有効に戻す
        clanButtons.forEach(
          function (otherButton) {

            otherButton.classList.remove(
              "selected"
            );

            otherButton.disabled = false;
            otherButton.classList.remove("disabled-by-none");

          }
        );


        // 新しいクランを選択

        selectedClan =
          value;


        button.classList.add(
          "selected"
        );

      }
    );

  }
);


// ========================================
// カード種類によって
// 無効化する項目
// ========================================
//
// ★★★ ここを変更すれば対象を変更できます ★★★
// ========================================

const DISABLE_FIELDS_CARD_TYPES = [

  "ノーマルオーダー",
  "ブリッツオーダー",
  "セットオーダー",
  "ライドデッキクレスト",
  "マーカー",
  "トークン",
  "トークンセットオーダー",
  "イマジナリーギフト",
  "エネルギー",
  "その他"
];


// ========================================
// 無効化対象の項目
// ========================================

const optionalFields = {

  triggerType: {

    element:
      document.getElementById(
        "triggerType"
      ),

    container:
      document.getElementById(
        "triggerTypeField"
      )

  },


  power: {

    element:
      document.getElementById(
        "power"
      ),

    container:
      document.getElementById(
        "powerField"
      )

  },


  shield: {

    element:
      document.getElementById(
        "shield"
      ),

    container:
      document.getElementById(
        "shieldField"
      )

  },


  race: {

    element:
      document.getElementById(
        "race"
      ),

    container:
      document.getElementById(
        "raceField"
      )

  },


  // ========================================
  // クラン
  // ========================================

  clan: {

    element:
      clanButtons,

    container:
      clanField

  }

};


// ========================================
// 現在の各項目の有効・無効状態
// ========================================
//
// true  = 有効
// false = 無効
// ========================================

let fieldEnabled = {

  triggerType: true,

  power: true,

  shield: true,

  race: true,

  clan: true

};


// ========================================
// 項目を有効化
// ========================================

function enableField(
  fieldName
) {

  const field =
    optionalFields[fieldName];


  if (!field) {
    return;
  }


  fieldEnabled[fieldName] =
    true;


  // ========================================
  // クランの場合
  // ========================================

  if (
    fieldName === "clan"
  ) {

    field.element.forEach(
      function (button) {

        button.disabled =
          false;

      }
    );

  }


  // ========================================
  // その他の項目
  // ========================================

  else {

    field.element.disabled =
      false;

  }


  if (field.container) {

    field.container.classList.remove(
      "disabled"
    );

  }

}


// ========================================
// 項目を無効化
// ========================================

function disableField(
  fieldName
) {

  const field =
    optionalFields[fieldName];


  if (!field) {
    return;
  }


  fieldEnabled[fieldName] =
    false;


  // ========================================
  // クランの場合
  // ========================================

  if (
    fieldName === "clan"
  ) {

    field.element.forEach(
      function (button) {

        button.disabled =
          true;

      }
    );

  }


  // ========================================
  // その他の項目
  // ========================================

  else {

    field.element.disabled =
      true;

  }


  if (field.container) {

    field.container.classList.add(
      "disabled"
    );

  }

}


// ========================================
// 5項目すべてを有効化
// ========================================

function enableAllOptionalFields() {

  Object.keys(
    optionalFields
  ).forEach(
    function (fieldName) {

      enableField(
        fieldName
      );

    }
  );

}


// ========================================
// カード種類変更時の処理
// ========================================

const cardTypeSelect =
  document.getElementById(
    "cardType"
  );


cardTypeSelect.addEventListener(
  "change",
  function () {

    const cardType =
      cardTypeSelect.value;


    // ========================================
    // トリガーユニット以外が選ばれたときはトリガーの種類をなしにする
    // ========================================

    if (cardType !== "トリガーユニット") {
      const triggerTypeElement = document.getElementById("triggerType");
      if (triggerTypeElement) {
        triggerTypeElement.value = "なし";
      }
    }


    // ========================================
    // 対象カード種類の場合
    // ========================================

    if (
      DISABLE_FIELDS_CARD_TYPES.includes(
        cardType
      )
    ) {

      // 5項目をすべて無効化

      Object.keys(
        optionalFields
      ).forEach(
        function (fieldName) {

          disableField(
            fieldName
          );

        }
      );

    }


    // ========================================
    // 通常のカード種類の場合
    // ========================================

    else {

      enableAllOptionalFields();

    }

  }
);


// ========================================
// 無効化された項目をクリックすると
// その項目だけ有効化
// ========================================

Object.keys(
  optionalFields
).forEach(
  function (fieldName) {

    const field =
      optionalFields[fieldName];


    if (!field.container) {
      return;
    }


    field.container.addEventListener(
      "click",
      function () {

        // 無効状態の場合だけ有効化

        if (
          !fieldEnabled[fieldName]
        ) {

          enableField(
            fieldName
          );


          // ========================================
          // 通常の入力項目
          // ========================================

          if (
            fieldName !== "clan"
          ) {

            field.element.focus();

          }

        }

      }
    );

  }
);


// ========================================
// カード情報をフォームへ入力する処理
// ========================================

function loadCardToForm(card, forCopy = false) {
  window.VGRegistrationCatalog?.clearWarning();
  registrationRelations.load(card);
  loadRegistrationMetadata(card);

  // ========================================
  // 上書き対象カードを保存
  // ========================================

  overwriteTargetCard =
    card;


  // ========================================
  // カード番号
  // ========================================

  document
    .getElementById("cardId")
    .value =
    VGCardMetadata.number(card);


  // ========================================
  // カード名
  // ========================================

  document
    .getElementById("name")
    .value =
    card.name || "";

  // ========================================
  // フリガナ
  // ========================================

  document
    .getElementById("furigana")
    .value =
    card.furigana || "";

  // ========================================
  // グレード
  // ========================================

  document
    .getElementById("grade")
    .value =
    card.grade || "";


  // ========================================
  // カードの種類
  // ========================================

  document
    .getElementById("cardType")
    .value =
    card.cardType || "";


  // ========================================
  // カード種類に合わせて
  // 無効化状態を設定
  // ========================================

  const loadedCardType =
    card.cardType || "";


  if (
    DISABLE_FIELDS_CARD_TYPES.includes(
      loadedCardType
    )
  ) {

    Object.keys(
      optionalFields
    ).forEach(
      function (fieldName) {

        disableField(
          fieldName
        );

      }
    );

  }

  else {

    enableAllOptionalFields();

  }


  // ========================================
  // トリガーの種類
  // ========================================

  document
    .getElementById("triggerType")
    .value =
    card.triggerType || "";


  // ========================================
  // パワー
  // ========================================

  document
    .getElementById("power")
    .value =
    card.power || "";


  // ========================================
  // ガード値
  // ========================================

  document
    .getElementById("shield")
    .value =
    card.shield || "";


  // ========================================
  // 国家
  // ========================================

  selectedNations =
    Array.isArray(card.nation)
      ? [...card.nation]
      : [];


  nationButtons.forEach(
    function (button) {

      const value =
        button.dataset.value;


      if (
        selectedNations.includes(
          value
        )
      ) {

        button.classList.add(
          "selected"
        );

      }

      else {

        button.classList.remove(
          "selected"
        );

      }

    }
  );


  // ========================================
  // クラン
  // ========================================

  selectedClan =
    card.clan || "";


  clanButtons.forEach(
    function (button) {

      const value =
        button.dataset.value;


      button.classList.remove(
        "selected"
      );

      button.disabled =
        false;

      button.classList.remove(
        "disabled-by-none"
      );


      if (
        value === selectedClan
      ) {

        button.classList.add(
          "selected"
        );

      }

    }
  );


  // ========================================
  // 「なし」が選択されている場合
  // 他のクランを無効化
  // ========================================

  if (
    selectedClan === "なし"
  ) {

    clanButtons.forEach(
      function (button) {

        if (
          button.dataset.value !== "なし"
        ) {

          button.disabled =
            true;

          button.classList.add(
            "disabled-by-none"
          );

        }

      }
    );

  }


  // ========================================
  // 種族
  // ========================================

  document
    .getElementById("race")
    .value =
    card.race || "";


  // ========================================
  // レアリティ
  // ========================================

  document
    .getElementById("rarity")
    .value =
    card.rarity || "";


  // ========================================
  // 効果テキスト
  // ========================================

  document
    .getElementById("effect")
    .value =
    card.effect || "";


  // ========================================
  // 画像
  // ========================================

  imageInput.value =
    "";


  if (
    card.image
  ) {

    imagePreview.src =
      card.image;

    imagePreviewContainer.style.display =
      "block";

  }

  else {

    imagePreview.src =
      "";

    imagePreviewContainer.style.display =
      "none";

  }


  // ========================================
  // 登録フォームの一番上へスクロール
  // ========================================

  window.scrollTo({
    top: 0,
    behavior: "smooth"
  });


  // ========================================
  // 読み込み完了
  // ========================================

  if (!forCopy) alert(
    "カード情報を読み込みました！\n\n" +
    "内容を修正したら「カードを上書き」を押してください。"
  );

}


// ========================================
// カード情報読み込みボタン
// ========================================

if (
  loadOverwriteButton
) {

  loadOverwriteButton.addEventListener('click', async () => {
    const number = overwriteCardIdInput.value.trim();
    if (!number) { alert('上書きするカード番号を入力してください。'); return; }
    loadOverwriteButton.disabled = overwriteButton.disabled = true;
    overwriteTargetCard = null;
    try {
      const matches = await VGRegistrationCatalog.find(number);
      if (!matches.length) { alert('カード番号「' + number + '」が見つかりませんでした。'); return; }
      const card = matches.length === 1 ? matches[0] : await VGRegistrationCatalog.choose(matches);
      if (card) {
        overwriteCardIdInput.value = VGCardMetadata.number(card);
        loadCardToForm(card);
      }
    } catch (error) {
      alert('カード情報の読み込みに失敗しました：' + error.message);
    } finally {
      loadOverwriteButton.disabled = false;
      overwriteButton.disabled = !overwriteTargetCard;
    }
  });

}


// ========================================
// カード上書き処理
// ========================================

if (
  overwriteButton
) {

  overwriteButton.addEventListener(
    "click",
    async function () {
      if (overwriteButton.disabled) return;

      // ========================================
      // データベース確認
      // ========================================

      if (!db) {

        alert(
          "データベースの準備がまだできていません。"
        );

        return;

      }


      // ========================================
      // 上書き対象カード確認
      // ========================================

      if (
        !overwriteTargetCard
      ) {

        alert(
          "先に「カード情報を読み込む」を押して、上書きするカードを読み込んでください。"
        );

        return;

      }


      // ========================================
      // 上書き対象のカード番号
      // ========================================

      const overwriteCardId =
        overwriteCardIdInput
          .value
          .trim();


      if (
        overwriteCardId === ""
      ) {

        alert(
          "上書きするカード番号を入力してください。"
        );

        return;

      }


      // ========================================
      // 読み込んだカード番号との確認
      // ========================================

      if (
        overwriteCardId !==
        VGCardMetadata.number(overwriteTargetCard)
      ) {

        alert(
          "上書きするカード番号が、読み込んだカード番号と一致していません。\n\n" +
          "もう一度「カード情報を読み込む」を押してください。"
        );

        return;

      }


      // ========================================
      // 入力された情報を取得
      // ========================================

      const cardId = overwriteTargetCard.cardId;


      const name =
        document
          .getElementById("name")
          .value
          .trim();


      const furigana =
        document
          .getElementById("furigana")
          .value
          .trim();

      const grade =
        document
          .getElementById("grade")
          .value;


      const cardType =
        document
          .getElementById("cardType")
          .value;


      const triggerType =
        document
          .getElementById("triggerType")
          .value;


      const power =
        document
          .getElementById("power")
          .value;


      const shield =
        document
          .getElementById("shield")
          .value;


      const race =
        document
          .getElementById("race")
          .value
          .trim();


      const rarity =
        document
          .getElementById("rarity")
          .value;


      const effect =
        document
          .getElementById("effect")
          .value
          .trim();


      // ========================================
      // 入力チェック
      // ========================================

      if (
        name === ""
      ) {

        alert(
          "カード名を入力してください"
        );

        return;

      }


      if (
        grade === ""
      ) {

        alert(
          "グレードを選択してください"
        );

        return;

      }


      if (
        cardType === ""
      ) {

        alert(
          "カードの種類を選択してください"
        );

        return;

      }


      // ========================================
      // トリガーの種類
      // ========================================
      //
      // 有効になっている場合だけ必須
      // ========================================

      if (
        fieldEnabled.triggerType &&
        triggerType === ""
      ) {

        alert(
          "トリガーの種類を選択してください"
        );

        return;

      }


      // ========================================
      // パワー
      // ========================================

      if (
        fieldEnabled.power &&
        power === ""
      ) {

        alert(
          "パワーを選択してください"
        );

        return;

      }


      // ========================================
      // ガード値
      // ========================================

      if (
        fieldEnabled.shield &&
        shield === ""
      ) {

        alert(
          "ガード値を選択してください"
        );

        return;

      }


      // ========================================
      // 国家チェック
      // ========================================

      if (
        selectedNations.length === 0
      ) {

        alert(
          "国家を1つ以上選択してください"
        );

        return;

      }


      // ========================================
      // クランチェック
      // ========================================

      if (
        fieldEnabled.clan &&
        selectedClan === ""
      ) {

        alert(
          "クランを選択してください"
        );

        return;

      }


      // ========================================
      // 種族
      // ========================================

      if (
        fieldEnabled.race &&
        race === ""
      ) {

        alert(
          "種族を入力してください"
        );

        return;

      }


      // ========================================
      // レアリティ
      // ========================================

      if (
        rarity === ""
      ) {

        alert(
          "レアリティを選択してください"
        );

        return;

      }


      // ========================================
      // 効果
      // ========================================

      if (
        effect === ""
      ) {

        alert(
          "効果テキストを入力してください"
        );

        return;

      }


      // ========================================
      // 画像
      // ========================================

      const imageFile = imageInput.files[0];
      const target = overwriteTargetCard;


      // ========================================
      // 上書きするカードオブジェクト
      // ========================================

      const card = {

        ...registrationRelations.fields(),
        ...registrationMetadata(),
        cardId,
        ...(overwriteTargetCard.cardNumber ? { cardNumber: overwriteTargetCard.cardNumber } : {}),

        name:
          name,

        furigana:
          furigana,

        grade:
          grade,

        cardType:
          cardType,

        triggerType:
          fieldEnabled.triggerType
            ? triggerType
            : "",

        power:
          fieldEnabled.power
            ? power
            : "",

        shield:
          fieldEnabled.shield
            ? shield
            : "",

        nation:
          selectedNations,

        clan:
          fieldEnabled.clan
            ? selectedClan
            : "",

        // ========================================
        // クラン対応国家の検索用付与
        // ========================================

        searchNation:
          addSearchNationCheckbox &&
            addSearchNationCheckbox.checked &&
            selectedNations.includes("なし") &&
            CLAN_SEARCH_NATION_MAP[selectedClan]
            ? [].concat(CLAN_SEARCH_NATION_MAP[selectedClan])
            : "",

        race:
          fieldEnabled.race
            ? race
            : "",

        rarity:
          rarity,

        effect:
          effect,

        image:
          target.image || ""

      };


      // ========================================
      // 上書き確認
      // ========================================

      const overwrite =
        confirm(
          "カード番号「" +
          VGCardMetadata.number(card) +
          "」の「" + overwriteTargetCard.name + "」を上書きしますか？"
        );


      if (!overwrite) {

        return;

      }

      if (imageFile) {
        overwriteButton.disabled = true;
        try {
          card.image = await CardCatalog.readCardImage(imageFile);
        } catch (error) {
          console.error(error);
          alert("カード画像を読み込めませんでした。");
          return;
        } finally {
          overwriteButton.disabled = !overwriteTargetCard;
        }
        if (overwriteTargetCard !== target || imageInput.files[0] !== imageFile) return;
      }

      // ========================================
      // IndexedDBに保存
      // ========================================

      const transaction =
        db.transaction(
          [STORE_NAME],
          "readwrite"
        );


      const store =
        transaction.objectStore(
          STORE_NAME
        );


      // ========================================
      // put()で既存カードを上書き
      // ========================================

      const requestPut =
        store.put(
          card
        );


      requestPut.onsuccess =
        function () {
          resetRegistrationMetadata();

          // ========================================
          // 上書き完了
          // ========================================

          alert(
            "カード情報を上書きしました！"
          );


          // ========================================
          // ページの一番上にスクロールする
          // ========================================

          window.scrollTo({
            top: 0,
            behavior: "smooth" // スムーズにスクロールさせたい場合
          });


          // ========================================
          // 上書きフォームをリセット
          // ========================================

          overwriteCardIdInput.value =
            "";


          overwriteTargetCard =
            null;


          // ========================================
          registrationRelations.load(null);
          // 入力欄をリセット
          // ========================================

          document
            .getElementById("image")
            .value = "";


          document
            .getElementById("cardId")
            .value = "";


          document
            .getElementById("name")
            .value = "";

          document
            .getElementById("furigana")
            .value = "";

          document
            .getElementById("grade")
            .value = "";


          document
            .getElementById("cardType")
            .value = "";


          document
            .getElementById("triggerType")
            .value = "";


          document
            .getElementById("power")
            .value = "";


          document
            .getElementById("shield")
            .value = "";


          document
            .getElementById("race")
            .value = "";


          document
            .getElementById("rarity")
            .value = "";


          document
            .getElementById("effect")
            .value = "";


          // ========================================
          // 国家の選択をリセット
          // ========================================

          selectedNations = [];


          if (addSearchNationCheckbox) addSearchNationCheckbox.checked = false;


          nationButtons.forEach(
            function (button) {

              button.classList.remove(
                "selected"
              );

              button.disabled = false;

              button.classList.remove(
                "disabled-by-none"
              );

            }
          );


          // ========================================
          // クランの選択をリセット
          // ========================================

          selectedClan = "";


          clanButtons.forEach(
            function (button) {

              button.classList.remove(
                "selected"
              );

              button.disabled =
                false;

              button.classList.remove(
                "disabled-by-none"
              );

            }
          );


          // ========================================
          // 5項目を通常状態に戻す
          // ========================================

          enableAllOptionalFields();


          // ========================================
          // 画像プレビューをリセット
          // ========================================

          imagePreview.src =
            "";

          imagePreviewContainer.style.display =
            "none";

        };


      requestPut.onerror =
        function (event) {

          console.error(
            "上書き保存エラー:",
            event.target.error
          );


          alert(
            "カード情報の上書きに失敗しました。"
          );

        };

    }
  );

}


// ========================================
// 登録ボタンを押したとき（IndexedDBへ保存）
// ========================================

registerButton.addEventListener(
  "click",
  async function () {
    if (registerButton.disabled) return;
    applyNumberDefaults();

    if (!db) {
      alert("データベースの準備がまだできていません。少し待ってからもう一度押してください。");
      return;
    }


    // ========================================
    // 入力された情報を取得
    // ========================================

    const cardId =
      document
        .getElementById("cardId")
        .value
        .trim();


    const name =
      document
        .getElementById("name")
        .value
        .trim();


    const furigana =
      document
        .getElementById("furigana")
        .value
        .trim();

    const grade =
      document
        .getElementById("grade")
        .value;


    const cardType =
      document
        .getElementById("cardType")
        .value;


    const triggerType =
      document
        .getElementById("triggerType")
        .value;


    const power =
      document
        .getElementById("power")
        .value;


    const shield =
      document
        .getElementById("shield")
        .value;


    const race =
      document
        .getElementById("race")
        .value
        .trim();


    const rarity =
      document
        .getElementById("rarity")
        .value;


    const effect =
      document
        .getElementById("effect")
        .value
        .trim();


    // ========================================
    // 画像
    // ========================================

    const imageFile =
      imageInput.files[0];


    // ========================================
    // 入力チェック
    // ========================================

    if (cardId === "") {

      alert(
        "カード番号を入力してください"
      );

      return;

    }


    if (name === "") {

      alert(
        "カード名を入力してください"
      );

      return;

    }


    if (grade === "") {

      alert(
        "グレードを選択してください"
      );

      return;

    }


    if (cardType === "") {

      alert(
        "カードの種類を選択してください"
      );

      return;

    }


    // ========================================
    // トリガーの種類
    // ========================================
    //
    // 有効になっている場合だけ必須
    // ========================================

    if (
      fieldEnabled.triggerType &&
      triggerType === ""
    ) {

      alert(
        "トリガーの種類を選択してください"
      );

      return;

    }


    // ========================================
    // パワー
    // ========================================

    if (
      fieldEnabled.power &&
      power === ""
    ) {

      alert(
        "パワーを選択してください"
      );

      return;

    }


    // ========================================
    // ガード値
    // ========================================

    if (
      fieldEnabled.shield &&
      shield === ""
    ) {

      alert(
        "ガード値を選択してください"
      );

      return;

    }


    // ========================================
    // 国家チェック
    // ========================================

    if (
      selectedNations.length === 0
    ) {

      alert(
        "国家を1つ以上選択してください"
      );

      return;

    }


    // ========================================
    // クランチェック
    // ========================================

    if (
      fieldEnabled.clan &&
      selectedClan === ""
    ) {

      alert(
        "クランを選択してください"
      );

      return;

    }


    // ========================================
    // 種族
    // ========================================

    if (
      fieldEnabled.race &&
      race === ""
    ) {

      alert(
        "種族を入力してください"
      );

      return;

    }


    // ========================================
    // レアリティ
    // ========================================

    if (rarity === "") {

      alert(
        "レアリティを選択してください"
      );

      return;

    }


    // ========================================
    // 効果
    // ========================================

    if (effect === "") {

      alert(
        "効果テキストを入力してください"
      );

      return;

    }


    // ========================================
    // 画像
    // ========================================

    if (!imageFile) {

      alert(
        "カード画像を選択してください"
      );

      return;

    }


    // ========================================
    // 登録するカードオブジェクト
    // ========================================

    const card = {

        ...registrationRelations.fields(),
        ...registrationMetadata(),
      cardId:
        cardId,

      name:
        name,

      furigana:
        furigana,

      grade:
        grade,

      cardType:
        cardType,

      triggerType:
        fieldEnabled.triggerType
          ? triggerType
          : "",

      power:
        fieldEnabled.power
          ? power
          : "",

      shield:
        fieldEnabled.shield
          ? shield
          : "",

      nation:
        selectedNations,

      clan:
        fieldEnabled.clan
          ? selectedClan
          : "",

      // ========================================
      // クラン対応国家の検索用付与
      // ========================================

      searchNation:
        addSearchNationCheckbox &&
          addSearchNationCheckbox.checked &&
          selectedNations.includes("なし") &&
          CLAN_SEARCH_NATION_MAP[selectedClan]
          ? [].concat(CLAN_SEARCH_NATION_MAP[selectedClan])
          : "",

      race:
        fieldEnabled.race
          ? race
          : "",

      rarity:
        rarity,

      effect:
        effect

    };

    registerButton.disabled = true;
    try {
      const matches = await VGRegistrationCatalog.find(cardId);
      if (matches.length) {
        if (!await VGRegistrationCatalog.confirmAddition(matches)) return;
        card.cardNumber = cardId;
        card.cardId = cardId + '~' + crypto.randomUUID();
      }
      card.image = await CardCatalog.readCardImage(imageFile);
      const transaction = db.transaction([STORE_NAME], 'readwrite');
      const store = transaction.objectStore(STORE_NAME);
      store.add(card);
      await new Promise((resolve, reject) => {
        transaction.oncomplete = resolve;
        transaction.onabort = () => reject(transaction.error);
      });
      VGRegistrationCatalog.clearWarning();
      {
          resetRegistrationMetadata();

        // ========================================
        // 登録完了
        // ========================================

        alert(
          "カードを登録しました！"
        );

        // ========================================
        // ページの一番上にスクロールする
        // ========================================

        window.scrollTo({
          top: 0,
          behavior: "smooth" // スムーズにスクロールさせたい場合
        });


        // ========================================
        registrationRelations.load(null);
          // 入力欄をリセット
        // ========================================

        document
          .getElementById("image")
          .value = "";


        document
          .getElementById("cardId")
          .value = "";


        document
          .getElementById("name")
          .value = "";

        document
          .getElementById("furigana")
          .value = "";

        document
          .getElementById("grade")
          .value = "";


        document
          .getElementById("cardType")
          .value = "";


        document
          .getElementById("triggerType")
          .value = "";


        document
          .getElementById("power")
          .value = "";


        document
          .getElementById("shield")
          .value = "";


        document
          .getElementById("race")
          .value = "";


        document
          .getElementById("rarity")
          .value = "";


        document
          .getElementById("effect")
          .value = "";


        // ========================================
        // 国家の選択をリセット
        // ========================================

        selectedNations = [];


        if (addSearchNationCheckbox) addSearchNationCheckbox.checked = false;


        nationButtons.forEach(
          function (button) {

            button.classList.remove(
              "selected"
            );

            button.disabled = false;

            button.classList.remove(
              "disabled-by-none"
            );

          }
        );


        // ========================================
        // クランの選択をリセット
        // ========================================

        selectedClan = "";


        clanButtons.forEach(
          function (button) {

            button.classList.remove(
              "selected"
            );

            button.disabled = false;
            button.classList.remove("disabled-by-none");

          }
        );


        // ========================================
        // 5項目を通常状態に戻す
        // ========================================

        enableAllOptionalFields();


        // ========================================
        // 画像プレビューをリセット
        // ========================================

        imagePreview.src =
          "";

        imagePreviewContainer.style.display =
          "none";

      };


    } catch (error) {
      alert('カードの保存に失敗しました：' + (error?.message || error));
    } finally {
      registerButton.disabled = false;
    }

  }
);


// このゲーム専用のバックアップ設定。既存のDB・JSON形式・ファイル名を維持する。
CardRegistration.bindBackup({
  openDatabase: async function () {
    if (!db) throw new Error("データベースの準備がまだできていません。");
    return db;
  },
  storeName: STORE_NAME,
  fileName: "cards_data.json", otherFileName: "DM-cards_data.json",
  sourceUrl: "cards_data.json",
  isCard: card => !("sideA" in card || "civilization" in card || "cardTypes" in card)
    && ("nation" in card || "grade" in card || "clan" in card)
});

let registrationCatalog;
window.registrationCopyOptions = {
 editingId: () => overwriteTargetCard && VGCardMetadata.number(overwriteTargetCard),
 source: 'cards_data.json', rarity: 'rarity',
 published() {
   registrationCatalog ??= CardCatalog.fetch(this.source, {cache:'no-store'}).then(async response => {
     if (!response.ok) throw Error('カードJSONを読み込めませんでした。');
     const data = await response.json();
     if (!Array.isArray(data)) throw Error('カードJSONの形式が不正です。');
     return data;
   }).catch(error => { registrationCatalog = undefined; throw error; });
   return registrationCatalog;
 },
 async local() { if (!db) return []; return new Promise((resolve,reject)=>{ const r=db.transaction(STORE_NAME,'readonly').objectStore(STORE_NAME).getAll();r.onsuccess=()=>resolve(r.result.map(card=>CardCatalog.resolveImages(card)));r.onerror=()=>reject(r.error); }); },
 apply(card) { loadCardToForm(card, true); if (addSearchNationCheckbox) addSearchNationCheckbox.checked = Array.isArray(card.searchNation) && card.searchNation.length > 0; overwriteTargetCard = null; overwriteButton.disabled = true; document.getElementById('overwriteCardId').value = ''; for(const key of ['grade','power','shield']) document.getElementById(key).value=card[key] ?? ''; }
};
