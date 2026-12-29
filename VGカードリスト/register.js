// Vスタンダードへの対応は商品単位ではなく、カードごとに保存する。
const vStandardButton = document.getElementById("vStandardButton");
const personaRideButton = document.getElementById("personaRideIcon");
const dStandardCheckbox = document.getElementById("dStandard");
const cardTypeSelect = document.getElementById("cardType");
const imaginaryGiftSelect = document.getElementById("imaginaryGift");
const imaginaryGiftField = document.getElementById("imaginaryGiftField");
const giftTypeSelect = document.getElementById("imaginaryGiftType");
const giftTypeField = document.getElementById("imaginaryGiftTypeField");
const metadataEdited = new Set();
function setMetadataButton(button, enabled) {
  button.setAttribute("aria-pressed", String(enabled));
  button.classList.toggle("selected", enabled);
}
function setVStandard(enabled) {
  setMetadataButton(vStandardButton, enabled);
  updateGiftFields();
}
function updateGiftFields() {
  const marker = cardTypeSelect.value === "イマジナリーギフト";
  const rideGift = !marker && vStandardButton.getAttribute("aria-pressed") === "true";
  giftTypeField.hidden = giftTypeSelect.disabled = !marker;
  imaginaryGiftField.hidden = imaginaryGiftSelect.disabled = !rideGift;
}
function checkCardType(cardType) {
  if (!cardType) alert("カードの種類を選択してください");
  else if (cardType === "イマジナリーギフト" && !giftTypeSelect.value) alert("イマジナリーギフトの種類を選択してください");
  else return true;
  return false;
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
  giftTypeSelect.value = VGCardMetadata.markerGift(card);
}
function resetRegistrationMetadata() {
  metadataEdited.clear();
  personaRideButton.disabled = true;
  setMetadataButton(personaRideButton, false);
  dStandardCheckbox.checked = false;
  imaginaryGiftSelect.value = '';
  giftTypeSelect.value = '';
  setVStandard(false);
}
function registrationMetadata() {
  const vStandard = vStandardButton.getAttribute('aria-pressed') === 'true';
  return {
    vStandard,
    personaRideIcon: !personaRideButton.disabled && personaRideButton.getAttribute('aria-pressed') === 'true',
    regulations: [...(dStandardCheckbox.checked ? ['D'] : []), ...(vStandard ? ['V'] : []), 'P'],
    imaginaryGift: cardTypeSelect.value === "イマジナリーギフト" ? giftTypeSelect.value : vStandard ? imaginaryGiftSelect.value : ''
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

  function readCards(db, storeName, cardId) {
    return new Promise(function (resolve, reject) {
      const transaction = db.transaction(storeName, "readonly");
      const store = transaction.objectStore(storeName);
      const request = cardId ? store.get(cardId) : store.getAll();
      transaction.oncomplete = function () { resolve(cardId ? [request.result] : request.result); };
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
          if (request.result && request.result.catalogDeleted !== true) { counts.duplicate++; return; }
          store.put(normalizeEffectCard(VGCardMetadata.normalize(card)));
          counts.added++;
        };
      });
      transaction.oncomplete = function () { resolve(counts); };
      transaction.onabort = function () { reject(transaction.error || new Error("インポートに失敗しました。")); };
    });
  }

  function bindBackup(options) {
    const exportButton = document.getElementById("exportJsonButton");
    const downloadButton = document.getElementById("downloadJsonButton");
    const importInput = document.getElementById("importJsonInput");
    const status = document.getElementById("cardPublicationStatus");
    const saveLink = document.getElementById("cardPublicationLink");
    let publishing = Promise.resolve();
    function showStatus(message, needsSave = false) {
      if (status) status.textContent = message;
      if (saveLink) saveLink.hidden = !needsSave;
    }
    async function save({downloadOnly = false, cardId} = {}) {
      exportButton.disabled = true;
      if (downloadButton) downloadButton.disabled = true;
      showStatus(downloadOnly ? "公開JSONを作成しています…" : "公開JSONの保存先を確認しています…");
      let db;
      try {
        const {data: cards, changed} = await JsonPublisher.publish("VGカードリスト/" + options.fileName, async publishedCards => {
          if (!Array.isArray(publishedCards) || publishedCards.some(card => !card || typeof card.cardId !== "string" || !card.cardId.trim() || typeof card.name !== 'string' || !card.name.trim() || !options.isCard(card))) {
            throw new Error("現在のJSONのカード形式が不正です。");
          }
          if (new Set(publishedCards.map(card => card.cardId)).size !== publishedCards.length) {
            throw new Error("現在のJSONに重複するカード番号があります。");
          }
          db ??= await options.openDatabase();
          const localCards = await readCards(db, options.storeName, cardId);
          if (localCards.some(card => !card || typeof card.cardId !== "string" || !card.cardId.trim()
            || (card.catalogDeleted !== true && (typeof card.name !== 'string' || !card.name.trim() || !options.isCard(card))))) {
            throw new Error("ブラウザ内のカード形式が不正です。");
          }
          await CardCatalog.preferPublishedImages(localCards, publishedCards);
          const cards = VGCardMetadata.fillOrderSubtypes(mergeExportCards(publishedCards, localCards)).map(VGCardMetadata.normalize);
          if (!cards.length) throw Error("カードが0件になるため、上書きを中止しました。");
          await CardCatalog.convertExportImages(cards);
          return cards;
        }, cards => '[' + cards.map(card => JSON.stringify(card)).join(',\n') + ']', {downloadOnFailure: !cardId, downloadOnly, verifyWrite: true});
        if (!downloadOnly) options.onPublished?.();
        const message = downloadOnly ? `公開用JSONのダウンロードを開始しました（${cards.length}件）。` : changed
          ? `公開JSONを上書きしました（${cards.length}件）。保存内容を確認済みです。GitHub Desktopの「Changes」からコミットできます。`
          : `公開JSONに同じ内容が保存されています（${cards.length}件）。`;
        showStatus(message, downloadOnly);
        if (!cardId) alert(message);
      } catch (error) {
        console.error(error);
        const message = (cardId ? "カードはブラウザに保存しました。" : "") + "公開JSONを更新できませんでした。" + (error.message || error);
        showStatus(message, true);
        if (!cardId) alert(message);
      } finally {
        if (db && options.closeDatabase) db.close();
        exportButton.disabled = false;
        if (downloadButton) downloadButton.disabled = false;
      }
    }
    function exportJson(options) {
      publishing = publishing.then(() => save(options));
      return publishing;
    }
    exportButton.addEventListener("click", () => exportJson());
    if (downloadButton) downloadButton.addEventListener("click", () => exportJson({downloadOnly: true}));
    if (importInput) importInput.addEventListener("change", async function () {
      const file = importInput.files[0];
      if (!file) return;
      importInput.disabled = true;
      let db;
      try {
        const cards = JSON.parse(await file.text());
        db = await options.openDatabase();
        const counts = await importCards(db, options.storeName, cards, options.isCard);
        if (counts.added) showStatus("取り込んだカードを公開するには、公開JSONに保存してください。", true);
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
    return async cardId => {
      showStatus("カードをブラウザに保存しました。公開JSONへの保存が必要です。", true);
      if (await JsonPublisher.canAutoSave()) await exportJson({cardId});
    };
  }

  function mergeExportCards(publishedCards, localCards) {
    // 配信用JSONのカードを落とさず、このブラウザで登録・編集した同番号を優先する。
    const merged = new Map(publishedCards.map(card => [card.cardId, normalizeEffectCard(card)]));
    for (const card of localCards) {
      if (card.catalogDeleted === true) {
        merged.delete(card.cardId);
        continue;
      }
      const previous = merged.get(card.cardId);
      const next = CardCatalog.mergeVanguardOrderSubtype(normalizeEffectCard(card), previous);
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
const DB_VERSION = 2;

const request = indexedDB.open(DB_NAME, DB_VERSION);
let migrationBlocked = false;

request.onblocked = function () {
  migrationBlocked = true;
  document.getElementById("cardPublicationStatus").textContent = "別のカード登録タブを閉じると、登録済みカードの国家の整理を続けます。";
};

request.onerror = function (event) {
  console.error("データベースを開けませんでした:", event.target.error);
  alert("データベースの初期化に失敗しました。");
};

request.onsuccess = function (event) {
  db = event.target.result;
  db.onversionchange = () => db.close();
  if (migrationBlocked) document.getElementById("cardPublicationStatus").textContent = "登録済みカードの国家を整理しました。";
  console.log("データベースの準備ができました！");
};

request.onupgradeneeded = function (event) {
  const database = event.target.result;
  if (!database.objectStoreNames.contains(STORE_NAME)) {
    database.createObjectStore(STORE_NAME, { keyPath: "cardId" });
    return;
  }
  // 既存のブラウザ保存分を一度だけ整理し、新規登録時の明示的な選択は維持する。
  const records = event.target.transaction.objectStore(STORE_NAME).openCursor();
  records.onsuccess = () => {
    const cursor = records.result;
    if (!cursor) return;
    const previous = cursor.value;
    const card = VGCardMetadata.migrateExistingNation(previous);
    if (card !== previous) cursor.update(card);
    cursor.continue();
  };
};

const deleteCardForm = document.getElementById("deleteCardForm");
const deleteCardIdInput = document.getElementById("deleteCardId");
const deleteCardStatus = document.getElementById("deleteCardStatus");
deleteCardForm.addEventListener("submit", async event => {
  event.preventDefault();
  const number = deleteCardIdInput.value.trim();
  if (!number) {
    deleteCardStatus.textContent = "削除するカード番号を入力してください。";
    deleteCardIdInput.focus();
    return;
  }
  const submit = deleteCardForm.querySelector('button[type="submit"]');
  submit.disabled = deleteCardIdInput.disabled = true;
  deleteCardStatus.textContent = "カードを検索しています。";
  try {
    if (!db) throw new Error("データベースの準備がまだできていません。");
    const matches = await VGRegistrationCatalog.find(number);
    if (!matches.length) {
      deleteCardStatus.textContent = `カード番号「${number}」が見つかりませんでした。`;
      return;
    }
    deleteCardStatus.textContent = "";
    const card = await VGRegistrationCatalog.chooseDeletion(matches);
    if (!card || !window.confirm(`「${card.name}」（${VGCardMetadata.number(card)}）を1件削除しますか？`)) return;
    // 配信用JSONに同じカードが残っていても復活しないよう、削除したIDを記録する。
    await new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, "readwrite");
      transaction.oncomplete = resolve;
      transaction.onabort = () => reject(transaction.error || new Error("削除を完了できませんでした。"));
      transaction.objectStore(STORE_NAME).put({ cardId: card.cardId, catalogDeleted: true });
    });
    if (overwriteTargetCard?.cardId === card.cardId) {
      setOverwriteTarget(null);
    }
    VGRegistrationCatalog.clearWarning();
    deleteCardIdInput.value = "";
    deleteCardStatus.textContent = `「${card.name}」をブラウザのカードリストから削除しました。`;
    await publishCardChange(card.cardId);
  } catch (error) {
    deleteCardStatus.textContent = "カードを削除できませんでした。" + error.message;
  } finally {
    submit.disabled = deleteCardIdInput.disabled = false;
    deleteCardIdInput.focus();
  }
});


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
const cancelOverwriteButton = document.getElementById("cancelOverwrite");

function setOverwriteTarget(card) {
  overwriteTargetCard = card;
  overwriteCardIdInput.value = card ? VGCardMetadata.number(card) : "";
  document.getElementById("cardId").readOnly = !!card;
  registerButton.textContent = card ? "カードを上書き" : "カードを登録";
  cancelOverwriteButton.hidden = !card;
  overwriteButton.disabled = registerButton.disabled || !card;
}
function setOverwriteBusy(busy) {
  registerButton.disabled = busy;
  loadOverwriteButton.disabled = busy;
  overwriteButton.disabled = busy || !overwriteTargetCard;
  cancelOverwriteButton.disabled = busy;
}
cancelOverwriteButton.addEventListener("click", () => {
  setOverwriteTarget(null);
  registrationRelations.load(null);
});


const imageInput = document.getElementById("image");
const imagePreview = document.getElementById("imagePreview");
const imagePreviewContainer = document.getElementById("imagePreviewContainer");
const imagePicker = document.getElementById("pickCardImage");
const imageFolderButton = document.getElementById("changeCardImageFolder");
const clearImageButton = document.getElementById("clearCardImage");
const imageStatus = document.getElementById("cardImageStatus");
const productImageFolderName = "VG商品別フォルダ";
const productImageFolderDB = "vg-card-image-folder";
let imageFolder;
let pickedImage;
let imagePreviewURL;

function cardImageFile() {
  return pickedImage?.file || imageInput.files[0];
}

function showCardImage(file, fallback = "") {
  if (imagePreviewURL) URL.revokeObjectURL(imagePreviewURL);
  imagePreviewURL = file ? URL.createObjectURL(file) : undefined;
  const source = imagePreviewURL || fallback;
  if (source) imagePreview.src = source;
  else imagePreview.removeAttribute("src");
  imagePreviewContainer.style.display = source ? "block" : "none";
  clearImageButton.hidden = !file;
}

function clearCardImage(fallback) {
  pickedImage = undefined;
  imageInput.value = "";
  imageStatus.textContent = "";
  showCardImage(null, fallback);
}

function updateImagePicker() {
  imagePicker.textContent = imageFolder ? "商品別フォルダ内の画像を選ぶ" : "商品別フォルダを設定";
  imageFolderButton.hidden = !imageFolder;
}

async function chooseImageFolder() {
  const folder = await window.showDirectoryPicker({id: productImageFolderDB, mode: "read"});
  if (folder.name !== productImageFolderName) throw Error(`VG内の「${productImageFolderName}」を選んでください。`);
  imageFolder = folder;
  updateImagePicker();
  imageStatus.textContent = "画像フォルダを設定しました。「商品別フォルダ内の画像を選ぶ」を押してください。";
  await BrowserData.request(productImageFolderDB, "folders", store => store.put(folder, "product"), {write: true}).catch(() => {});
}

async function chooseProductImage() {
  const [handle] = await window.showOpenFilePicker({
    id: productImageFolderDB, startIn: imageFolder, excludeAcceptAllOption: true,
    types: [{description: "カード画像", accept: {"image/webp": [".webp"], "image/png": [".png"],
      "image/jpeg": [".jpg", ".jpeg"], "image/avif": [".avif"], "image/gif": [".gif"]}}]
  });
  const parts = await imageFolder.resolve(handle);
  const reference = parts?.length && CardCatalog.productImageReference(`../${productImageFolderName}/${parts.map(encodeURIComponent).join("/")}`);
  if (!reference) throw Error("設定した商品別フォルダの中から画像を選んでください。");
  const file = await handle.getFile();
  pickedImage = {file, reference};
  imageInput.value = "";
  imageStatus.textContent = parts.join(" / ");
  showCardImage(file);
}

async function runImagePicker(pick) {
  imageInput.disabled = imagePicker.disabled = imageFolderButton.disabled = clearImageButton.disabled = true;
  try { await pick(); }
  catch (error) {
    if (error.name !== "AbortError") {
      imageStatus.textContent = ["SecurityError", "NotAllowedError"].includes(error.name)
        ? "ここでは商品別フォルダを開けません。「ファイルを選択」から画像を選べます。" : error.message;
    }
  } finally {
    imageInput.disabled = imagePicker.disabled = imageFolderButton.disabled = clearImageButton.disabled = false;
  }
}

showCardImage(null);
if (typeof window.showOpenFilePicker === "function" && typeof window.showDirectoryPicker === "function") {
  imagePicker.hidden = false;
  imagePicker.disabled = true;
  BrowserData.request(productImageFolderDB, "folders", store => store.get("product")).then(async folder => {
    if (await folder?.queryPermission() === "granted") imageFolder = folder;
  }).catch(() => {}).finally(() => {
    updateImagePicker();
    imagePicker.disabled = false;
  });
  imagePicker.addEventListener("click", () => runImagePicker(imageFolder ? chooseProductImage : chooseImageFolder));
  imageFolderButton.addEventListener("click", () => runImagePicker(chooseImageFolder));
}
imageInput.addEventListener("change", () => {
  pickedImage = undefined;
  const file = cardImageFile();
  imageStatus.textContent = file?.name || "";
  showCardImage(file, overwriteTargetCard?.image);
});
clearImageButton.addEventListener("click", () => clearCardImage(overwriteTargetCard?.image));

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
function paintNationSelection() {
  const onlyNone = selectedNations.includes("なし");
  for (const button of nationButtons) {
    const value = button.dataset.value;
    button.classList.toggle("selected", selectedNations.includes(value));
    const disabled = onlyNone && value !== "なし" && value !== "無国家";
    button.disabled = disabled;
    button.classList.toggle("disabled-by-none", disabled);
  }
}

for (const button of nationButtons) {
  button.addEventListener("click", () => {
    const value = button.dataset.value;
    if (selectedNations.includes(value)) {
      selectedNations = selectedNations.filter(nation => nation !== value);
    } else if (value === "なし" || value === "無国家") {
      selectedNations = [value];
    } else {
      selectedNations = [...selectedNations.filter(nation => nation !== "無国家"), value];
    }
    paintNationSelection();
    updateSearchNationOption();
  });
}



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
  "クレスト",
  "マーカー",
  "トークン",
  "トークンセットオーダー",
  "イマジナリーギフト",
  "エネルギー",
  "その他"
];
const raceOptInTypes = new Set([
  "トークン", "トークンユニット", "トークンセットオーダー", "マーカー", "ライドデッキクレスト", "クレスト",
  "エネルギー", "イマジナリーギフト"
]);
const enableRaceButton = document.getElementById("enableRace");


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
  if (fieldName === "race") enableRaceButton.hidden = true;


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
  if (fieldName === "race") enableRaceButton.hidden = !raceOptInTypes.has(cardTypeSelect.value);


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
// カード種類ごとの入力初期状態
// ========================================

function applyOptionalFieldDefaults() {
  const type = cardTypeSelect.value;
  const allOptional = DISABLE_FIELDS_CARD_TYPES.includes(type);
  const raceOptIn = raceOptInTypes.has(type);
  optionalFields.race.container.classList.toggle("race-opt-in", raceOptIn);
  for (const fieldName of Object.keys(optionalFields)) {
    if (allOptional || (fieldName === "race" && raceOptIn)) disableField(fieldName);
    else enableField(fieldName);
  }
}


// ========================================
// カード種類変更時の処理
// ========================================

const orderSubtypeSelect = document.getElementById("orderSubtype");
for (const subtype of VGCardMetadata.orderSubtypes) {
  orderSubtypeSelect.add(new Option(subtype, subtype));
}
function updateOrderSubtype(card) {
  const isOrder = VGCardMetadata.isOrderCardType(cardTypeSelect.value);
  document.getElementById("orderSubtypeField").hidden = !isOrder;
  orderSubtypeSelect.disabled = !isOrder;
  if (!isOrder) orderSubtypeSelect.value = "";
  else if (card) orderSubtypeSelect.value = card.orderSubtype ?? "";
}

function updateCardTypeFields(card) {
  updateOrderSubtype(card);
  updateGiftFields();
  applyOptionalFieldDefaults();
}


cardTypeSelect.addEventListener(
  "change",
  function () {

    const cardType =
      cardTypeSelect.value;
    updateCardTypeFields();


    // ========================================
    // トリガーユニット以外が選ばれたときはトリガーの種類をなしにする
    // ========================================

    if (cardType !== "トリガーユニット") {
      const triggerTypeElement = document.getElementById("triggerType");
      if (triggerTypeElement) {
        triggerTypeElement.value = "なし";
      }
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
      function (event) {

        // 無効状態の場合だけ有効化

        if (
          !fieldEnabled[fieldName] &&
          (fieldName !== "race" || !raceOptInTypes.has(cardTypeSelect.value) || event.target === enableRaceButton)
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
  if (!forCopy) {
    registrationRelations.load(card);
    setOverwriteTarget(card);
  }
  card = VGCardMetadata.normalizeOrderSubtype(card);
  loadRegistrationMetadata(card);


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
    card.grade ?? "";


  // ========================================
  // カードの種類
  // ========================================

  const loadedCardType = [...cardTypeSelect.options].find(option => option.value === card.cardType)?.value ??
    (card.cardType?.startsWith("イマジナリーギフト") ? "イマジナリーギフト" : "");
  cardTypeSelect.value = loadedCardType;
  updateCardTypeFields(card);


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

  const { nation } = card;
  selectedNations = Array.isArray(nation) ? [...nation] : nation ? [nation] : [];
  paintNationSelection();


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

  if (!forCopy) clearCardImage(card.image);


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
    if (registerButton.disabled) return;
    const number = overwriteCardIdInput.value.trim();
    if (!number) { alert('上書きするカード番号を入力してください。'); return; }
    setOverwriteBusy(true);
    try {
      const matches = await VGRegistrationCatalog.find(number);
      if (!matches.length) { alert('カード番号「' + number + '」が見つかりませんでした。'); return; }
      const card = matches.length === 1 ? matches[0] : await VGRegistrationCatalog.choose(matches);
      if (card) {
        loadCardToForm(card);
      }
    } catch (error) {
      alert('カード情報の読み込みに失敗しました：' + error.message);
    } finally {
      if (overwriteTargetCard) overwriteCardIdInput.value = VGCardMetadata.number(overwriteTargetCard);
      setOverwriteBusy(false);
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


      if (!checkCardType(cardType)) return;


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
        !raceOptInTypes.has(cardType) &&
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

      const imageFile = cardImageFile();
      const imageReference = pickedImage?.reference;
      const target = overwriteTargetCard;
      const keepStoredRace = raceOptInTypes.has(cardType) && target.cardType === cardType;


      // ========================================
      // 上書きするカードオブジェクト
      // ========================================

      const card = {

        ...target,
        ...registrationRelations.fields(cardId),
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
        ...(orderSubtypeSelect.value && { orderSubtype: orderSubtypeSelect.value }),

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
          [...selectedNations],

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

        race: fieldEnabled.race ? race : (keepStoredRace ? target.race ?? "" : ""),

        rarity:
          rarity,

        effect:
          effect,

        image:
          target.image || ""

      };
      if (!orderSubtypeSelect.value) delete card.orderSubtype;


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

      setOverwriteBusy(true);
      if (imageFile) {
        try {
          card.image = imageReference || await CardCatalog.readCardImage(imageFile);
          delete card.imageSourceHash;
        } catch (error) {
          console.error(error);
          setOverwriteBusy(false);
          alert(error.message || "カード画像を読み込めませんでした。");
          return;
        }
        if (overwriteTargetCard !== target || cardImageFile() !== imageFile) {
          setOverwriteBusy(false);
          return;
        }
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

      const existing = store.get(cardId);
      let wasDeleted = false;
      existing.onsuccess = () => {
        wasDeleted = existing.result?.catalogDeleted === true;
        if (wasDeleted) transaction.abort();
        else store.put(card);
      };


      transaction.oncomplete =
        async function () {
          resetRegistrationMetadata();

          // ========================================
          // 上書き完了
          // ========================================

          await publishCardChange(card.cardId);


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

          setOverwriteTarget(null);
          setOverwriteBusy(false);


          // ========================================
          registrationRelations.load(null);
          // 入力欄をリセット
          // ========================================

          clearCardImage();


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
          updateCardTypeFields();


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


        };


      transaction.onabort =
        function (event) {
          if (wasDeleted) setOverwriteTarget(null);
          setOverwriteBusy(false);

          console.error(
            "上書き保存エラー:",
            event.target.error
          );


          alert(
            wasDeleted ? "このカードは削除済みです。上書きするカードを選び直してください。" : "カード情報の上書きに失敗しました。"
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
    if (overwriteTargetCard) {
      overwriteButton.click();
      return;
    }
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

    const imageFile = cardImageFile();
    const imageReference = pickedImage?.reference;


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


    if (!checkCardType(cardType)) return;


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
      !raceOptInTypes.has(cardType) &&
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
      ...(orderSubtypeSelect.value && { orderSubtype: orderSubtypeSelect.value }),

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
        [...selectedNations],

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
      Object.assign(card, registrationRelations.fields(card.cardId));
      card.image = imageReference || await CardCatalog.readCardImage(imageFile);
      if (cardImageFile() !== imageFile) return;
      const transaction = db.transaction([STORE_NAME], 'readwrite');
      const store = transaction.objectStore(STORE_NAME);
      await new Promise((resolve, reject) => {
        transaction.oncomplete = resolve;
        transaction.onabort = () => reject(transaction.error);
        const existing = store.get(card.cardId);
        existing.onsuccess = () => {
          if (existing.result?.catalogDeleted === true) store.put(card);
          else store.add(card);
        };
      });
      VGRegistrationCatalog.clearWarning();
      {
          resetRegistrationMetadata();

        // ========================================
        // 登録完了
        // ========================================

        await publishCardChange(card.cardId);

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

        clearCardImage();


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
        updateCardTypeFields();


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


      };


    } catch (error) {
      alert('カードの保存に失敗しました：' + (error?.message || error));
    } finally {
      registerButton.disabled = false;
    }

  }
);


// このゲーム専用のバックアップ設定。既存のDB・JSON形式・ファイル名を維持する。
const publishCardChange = CardRegistration.bindBackup({
  openDatabase: async function () {
    if (!db) throw new Error("データベースの準備がまだできていません。");
    return db;
  },
  storeName: STORE_NAME,
  fileName: "cards_data.json", otherFileName: "DM-cards_data.json",
  onPublished: () => { registrationCatalog = undefined; },
  isCard: card => !("sideA" in card || "civilization" in card || "cardTypes" in card)
    && ("nation" in card || "grade" in card || "clan" in card)
});

let registrationCatalog;
window.registrationCopyOptions = {
 editingId: () => overwriteTargetCard && VGCardMetadata.number(overwriteTargetCard),
 draft() {
   const value = id => document.getElementById(id).value.trim();
   const name = value('name'), cardId = value('cardId');
   if (!name && !cardId) return null;
   return {name, cardId, grade: value('grade'), cardType: value('cardType'),
     nation: [...selectedNations], clan: selectedClan,
     orderSubtype: orderSubtypeSelect.value, triggerType: value('triggerType'),
     regulations: registrationMetadata().regulations, effect: value('effect'),
     editingId: overwriteTargetCard?.cardId, image: imagePreview.getAttribute('src'), imageFile: cardImageFile()};
 },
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
 apply(card) {
   loadCardToForm(card, true);
   if (addSearchNationCheckbox) addSearchNationCheckbox.checked = Array.isArray(card.searchNation) && card.searchNation.length > 0;
   for (const key of ['grade', 'power', 'shield']) document.getElementById(key).value = card[key] ?? '';
 }
};
