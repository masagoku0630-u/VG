// ========================================
// ========================================
// ヴァンガード
// 商品情報ページ
// 商品カテゴリー・レギュレーション・並び替え・ページネーション
// ブラウザ履歴対応版
// ========================================
// ========================================


// ========================================
// 基本設定
// ========================================

// 1ページに表示する商品数
const PRODUCTS_PER_PAGE = 20;

const affiliationOrder = {
  nations: [
    "ドラゴンエンパイア", "ダークステイツ", "ブラントゲート",
    "ケテルサンクチュアリ", "ストイケイア", "リリカルモナステリオ"
  ],
  clans: [
    "ロイヤルパラディン", "オラクルシンクタンク", "エンジェルフェザー",
    "シャドウパラディン", "ゴールドパラディン", "ジェネシス",
    "かげろう", "ぬばたま", "むらくも", "なるかみ",
    "ノヴァグラップラー", "ディメンジョンポリス", "リンクジョーカー",
    "スパイクブラザーズ", "ダークイレギュラーズ", "ペイルムーン", "ギアクロニクル",
    "グランブルー", "バミューダ△", "アクアフォース",
    "メガコロニー", "グレートネイチャー", "ネオネクタール", "クレイエレメンタル",
    "ユナイテッドサンクチュアリ", "ドラゴンエンパイア", "スターゲート",
    "ダークゾーン", "メガラニカ", "ズー"
  ]
};

// 商品番号や補足が付いた表示も、絞り込みでは元の名前で扱う。
function baseAffiliationName(name) {
  return name.normalize("NFKC").split("・・・").at(-1).split("(")[0].trim();
}

function compareAffiliationNames(kind, first, second) {
  const order = affiliationOrder[kind];
  const rank = name => {
    const index = order.indexOf(baseAffiliationName(name));
    return index === -1 ? order.length : index;
  };
  return rank(first) - rank(second) || first.localeCompare(second, "ja");
}


// ========================================
// 現在の状態
// ========================================

let currentCategory = "all";
let currentPage = 1;
let currentSort = "new";
let currentReleaseYear = "all";
let currentRegulation = "all";
let currentAffiliation = "";


// ========================================
// HTML要素
// ========================================

const categoryTabs = document.querySelectorAll(".category-tab");
const releaseYearTabs = document.querySelector(".release-year-tabs");
const regulationTabs = document.querySelector(".regulation-tabs");
const sortSelect = document.getElementById("sort");
const affiliationSelect = document.getElementById("productAffiliation");
const affiliationLabel = document.querySelector('label[for="productAffiliation"]');
const productGrid = document.querySelector(".product-grid");
const productCards = Array.from(document.querySelectorAll(".product-card"));
const pagination = document.querySelector(".pagination");
const productCount = document.querySelector(".section-title span");


// ========================================
// 商品データ
// ========================================

function textWidthInEm(text) {
  return [...text.trim()].reduce((width, char) => width + (/^[\x00-\x7f]$/.test(char) ? 0.65 : 1), 0);
}

function layoutProductTitle(title) {
  // 登録時の改行を残し、長い行だけ文字サイズを調整できるようにする。
  let line = document.createElement("span");
  const lines = [];
  for (const node of [...title.childNodes]) {
    if (node.nodeName === "BR") {
      node.remove();
      lines.push(line);
      line = document.createElement("span");
    } else {
      line.append(node);
    }
  }
  lines.push(line);
  for (const item of lines) {
    if (!item.textContent.trim()) continue;
    item.className = "product-title-line";
    const length = textWidthInEm(item.textContent.replace(/\s+/g, " "));
    item.style.setProperty("--title-length", length);
    item.classList.toggle("product-title-short-line", length <= 12);
    if (item.childElementCount === 1 && item.firstElementChild.classList.contains("product-number-hidden")) {
      item.hidden = true;
    }
    title.append(item, "\n");
  }
}

// productCards mapped to product data
const products = productCards.map((card, index) => {
  // 以前の商品では収録情報と価格が情報欄の外にあるため、表示時に配置を揃える。
  const info = card.querySelector(".product-info");
  if (info) {
    const details = document.createElement("div");
    details.className = "product-details";
    for (const kind of ["nations", "clans"]) {
      for (const group of card.querySelectorAll(`.product-${kind}`)) {
        const names = [...group.querySelectorAll(".product-affiliation-name")];
        names.sort((a, b) => compareAffiliationNames(kind, a.textContent, b.textContent));
        group.append(...names);
        details.append(group);
      }
    }
    details.append(...card.querySelectorAll(".price"));
    info.append(details);
  }
  for (const name of card.querySelectorAll(".product-clans .product-affiliation-name")) {
    name.style.setProperty("--clan-length", Math.max(1, textWidthInEm(name.textContent)));
  }

  // ========================================
  // 商品カテゴリー
  // ========================================

  const typeElement = card.querySelector(".product-type");

  const type = typeElement
    ? typeElement.classList.contains("booster")
      ? "booster"
      : "deck"
    : "other";


  // ========================================
  // 発売日
  // ========================================

  const releaseDateElement = card.querySelector(".release-date");

  const releaseDateText = releaseDateElement
    ? releaseDateElement.textContent.trim()
    : "";

  const releaseMatch = releaseDateText.match(
    /(\d{4})\/(\d{1,2})\/(\d{1,2})/
  );

  const releaseDate = releaseMatch
    ? new Date(
      Number(releaseMatch[1]),
      Number(releaseMatch[2]) - 1,
      Number(releaseMatch[3])
    )
    : null;


  // ========================================
  // 発売年度
  // ========================================

  let releaseYear = "";

  if (releaseDate) {
    releaseYear = releaseDate.getFullYear();
  }


  // ========================================
  // 商品番号
  // ========================================

  const titleElement = card.querySelector("h3");

  const titleText = titleElement
    ? titleElement.textContent.trim()
    : "";

  const productNumberMatch = titleText.match(/【(.*?)】/);

  const productNumber = card.dataset.productCode || productNumberMatch?.[1] || "";
  if (titleElement) layoutProductTitle(titleElement);


  // ========================================
  // 商品リンク
  // ========================================

  const linkElement = card.querySelector(".product-link");

  const href = linkElement
    ? linkElement.getAttribute("href")
    : "";


  // ========================================
  // レギュレーション
  // ========================================
  //
  // 現在の商品カードにレギュレーション用の
  // クラスが指定されていない場合は
  // Dスタンダードとして扱います。
  //
  // Dスタンダード
  // → クラス指定なし
  //
  // Vスタンダード
  // → v-standard
  //
  // G期以前
  // → g-era
  //
  // ========================================

  const regulations = [];

  if (card.classList.contains("v-standard")) {
    regulations.push("v-standard");
  }

  if (card.classList.contains("g-era")) {
    regulations.push("g-era");
  }

  // どちらのクラスもない商品はDスタンダード
  if (regulations.length === 0) {
    regulations.push("d-standard");
  }


  // ========================================
  // 商品データを返す
  // ========================================

  return {
    element: card,
    index,
    type,
    releaseDate,
    releaseYear,
    productNumber,
    href,
    regulations,
    affiliations: ["nations", "clans"].flatMap(kind =>
      [...card.querySelectorAll(`.product-${kind} .product-affiliation-name`)]
        .map(node => node.textContent.trim())
        .filter(Boolean)
        .map(name => `${kind}:${baseAffiliationName(name)}`))
  };

});

if (affiliationSelect) {
  affiliationSelect.addEventListener("change", () => {
    setAffiliation(affiliationSelect.value);
    currentPage = 1;
    saveHistory();
    displayProducts();
  });
}

function updateAffiliationFilter(value = currentAffiliation) {
  if (!affiliationSelect) return;
  const groups = [
    ["nations", "収録国家"],
    ["clans", "収録クラン"]
  ];
  const kind = currentRegulation === "d-standard" ? "nations"
    : currentRegulation === "all" ? "" : "clans";
  const options = groups.filter(([group]) => !kind || group === kind).map(([group, label]) => {
    const optgroup = document.createElement("optgroup");
    optgroup.label = label;
    optgroup.append(...affiliationOrder[group].map(name => new Option(name, `${group}:${name}`)));
    return optgroup;
  });
  affiliationSelect.replaceChildren(new Option("すべて", ""), ...options);
  if (affiliationLabel) {
    affiliationLabel.textContent = options.length === 1 ? options[0].label : "収録国家・クラン";
  }
  setAffiliation(value);
}

function setAffiliation(value) {
  const [kind, name = ""] = (value || "").split(":");
  if (!affiliationSelect) return;
  affiliationSelect.value = name ? `${kind}:${baseAffiliationName(name)}` : "";
  currentAffiliation = affiliationSelect.value;
  if (!currentAffiliation) affiliationSelect.value = "";
}


// ========================================
// 発売年度ボタン作成
// ========================================

function createReleaseYearButtons() {

  if (!releaseYearTabs) {
    return;
  }


  // ========================================
  // 商品から発売年度を取得
  // ========================================

  const years = products
    .map(product => product.releaseYear)
    .filter(year => year !== "");


  // ========================================
  // 重複を削除して新しい順に並べる
  // ========================================

  const uniqueYears = [
    ...new Set(years)
  ].sort((a, b) => b - a);


  // ========================================
  // ボタンを一度削除
  // ========================================

  releaseYearTabs.innerHTML = "";


  // ========================================
  // すべてボタン
  // ========================================

  const allButton = document.createElement("button");

  allButton.className = "release-year-tab";
  allButton.type = "button";
  allButton.textContent = "すべて";

  if (currentReleaseYear === "all") {
    allButton.classList.add("active");
  }


  allButton.addEventListener("click", () => {

    currentReleaseYear = "all";
    currentPage = 1;

    updateReleaseYearButtons();

    saveHistory();

    displayProducts();

    scrollToProductTop();

  });


  releaseYearTabs.appendChild(allButton);


  // ========================================
  // 年度ボタン
  // ========================================

  uniqueYears.forEach(year => {

    const button = document.createElement("button");

    button.className = "release-year-tab";
    button.type = "button";
    button.textContent = `${year}年`;


    if (String(currentReleaseYear) === String(year)) {
      button.classList.add("active");
    }


    button.addEventListener("click", () => {

      currentReleaseYear = String(year);
      currentPage = 1;

      updateReleaseYearButtons();

      saveHistory();

      displayProducts();

      scrollToProductTop();

    });


    releaseYearTabs.appendChild(button);

  });

}


// ========================================
// 発売年度ボタン状態更新
// ========================================

function updateReleaseYearButtons() {
  // D選択中は2021年以前の年度選択を解除し、ボタンも非表示にする。
  if (currentRegulation === "d-standard" && currentReleaseYear !== "all" && Number(currentReleaseYear) <= 2021) {
    currentReleaseYear = "all";
    currentPage = 1;
  }

  if (!releaseYearTabs) {
    return;
  }


  releaseYearTabs
    .querySelectorAll(".release-year-tab")
    .forEach(button => {

      const text = button.textContent.trim();
      const numericYear = Number(text.replace("年", ""));
      button.hidden = currentRegulation === "d-standard" && Number.isFinite(numericYear) && numericYear <= 2021;


      if (currentReleaseYear === "all") {

        button.classList.toggle(
          "active",
          text === "すべて"
        );

        return;
      }


      const year = text.replace("年", "");

      button.classList.toggle(
        "active",
        year === String(currentReleaseYear)
      );

    });

}


// ========================================
// レギュレーションボタン状態更新
// ========================================

function updateRegulationButtons() {
  updateReleaseYearButtons();

  if (!regulationTabs) {
    return;
  }


  regulationTabs
    .querySelectorAll(".regulation-tab")
    .forEach(button => {

      const text = button.textContent.trim();

      let regulation = "all";


      if (text === "すべて") {
        regulation = "all";
      } else if (text === "Dスタンダード") {
        regulation = "d-standard";
      } else if (text === "Vスタンダード") {
        regulation = "v-standard";
      } else if (text === "G期以前") {
        regulation = "g-era";
      }


      button.classList.toggle(
        "active",
        regulation === currentRegulation
      );

    });

}


// ========================================
// URLから状態を読み込む
// ========================================

function loadStateFromURL() {

  const params = new URLSearchParams(
    window.location.search
  );


  // ========================================
  // カテゴリー
  // ========================================

  const category = params.get("category");


  if (
    category === "all" ||
    category === "deck" ||
    category === "booster"
  ) {
    currentCategory = category;
  }


  // ========================================
  // 並び順
  // ========================================

  const sort = params.get("sort");


  if (
    sort === "new" ||
    sort === "old"
  ) {
    currentSort = sort;
  }


  // ========================================
  // ページ
  // ========================================

  const page = params.get("page");


  if (
    page &&
    /^\d+$/.test(page)
  ) {
    currentPage = Math.max(
      1,
      Number(page)
    );
  }


  // ========================================
  // 発売年度
  // ========================================

  const year = params.get("year");


  if (year === "all") {

    currentReleaseYear = "all";

  } else if (
    year &&
    /^\d{4}$/.test(year)
  ) {

    currentReleaseYear = year;

  }


  // ========================================
  // レギュレーション
  // ========================================

  const regulation = params.get("regulation");


  if (
    regulation === "all" ||
    regulation === "d-standard" ||
    regulation === "v-standard" ||
    regulation === "g-era"
  ) {
    currentRegulation = regulation;
  }
  updateAffiliationFilter(params.get("affiliation"));


  // ========================================
  // ボタン状態更新
  // ========================================

  createReleaseYearButtons();

  updateReleaseYearButtons();

  updateRegulationButtons();


  // ========================================
  // 商品カテゴリーのボタン状態
  // ========================================

  categoryTabs.forEach(button => {

    const text = button.textContent.trim();


    if (
      (currentCategory === "all" &&
        text === "すべて") ||

      (currentCategory === "deck" &&
        text === "構築済みデッキ") ||

      (currentCategory === "booster" &&
        text === "ブースターパック")
    ) {

      button.classList.add("active");

    } else {

      button.classList.remove("active");

    }

  });


  // ========================================
  // 並び順
  // ========================================

  if (sortSelect) {
    sortSelect.value = currentSort;
  }

}


// ========================================
// ブラウザ履歴保存
// ========================================

function saveHistory() {

  const params = new URLSearchParams();
  if (currentAffiliation) params.set("affiliation", currentAffiliation);


  // ========================================
  // ページ
  // ========================================

  params.set(
    "page",
    currentPage
  );


  // ========================================
  // 商品カテゴリー
  // ========================================

  params.set(
    "category",
    currentCategory
  );


  // ========================================
  // 並び順
  // ========================================

  params.set(
    "sort",
    currentSort
  );


  // ========================================
  // 発売年度
  // ========================================

  params.set(
    "year",
    currentReleaseYear
  );


  // ========================================
  // レギュレーション
  // ========================================

  params.set(
    "regulation",
    currentRegulation
  );


  // ========================================
  // URL作成
  // ========================================

  const newURL =
    `${window.location.pathname}?${params.toString()}`;


  // ========================================
  // 履歴に追加
  // ========================================

  history.pushState(
    {
      page: currentPage,
      category: currentCategory,
      sort: currentSort,
      releaseYear: currentReleaseYear,
      regulation: currentRegulation,
      affiliation: currentAffiliation
    },
    "",
    newURL
  );

}


// ========================================
// 初期履歴設定
// ========================================

function initializeHistory() {

  const params = new URLSearchParams(
    window.location.search
  );


  // ========================================
  // URLに状態がない場合
  // ========================================

  if (
    !params.has("page") &&
    !params.has("category") &&
    !params.has("sort") &&
    !params.has("year") &&
    !params.has("regulation") &&
    !params.has("affiliation")
  ) {

    const params = new URLSearchParams();


    params.set(
      "page",
      currentPage
    );


    params.set(
      "category",
      currentCategory
    );


    params.set(
      "sort",
      currentSort
    );


    params.set(
      "year",
      currentReleaseYear
    );


    params.set(
      "regulation",
      currentRegulation
    );


    const newURL =
      `${window.location.pathname}?${params.toString()}`;


    history.replaceState(
      {
        page: currentPage,
        category: currentCategory,
        sort: currentSort,
        releaseYear: currentReleaseYear,
        regulation: currentRegulation,
        affiliation: currentAffiliation
      },
      "",
      newURL
    );


  } else {


    // ========================================
    // URLに状態がある場合
    // ========================================

    history.replaceState(
      {
        page: currentPage,
        category: currentCategory,
        sort: currentSort,
        releaseYear: currentReleaseYear,
        regulation: currentRegulation,
        affiliation: currentAffiliation
      },
      "",
      window.location.href
    );

  }

}


// ========================================
// 商品表示
// ========================================

// 発売日 → 商品の種類 → 商品番号。HTMLの記載位置には依存しません。
// 同日の分類順は構築済みデッキ、ブースターパック、その他。
// numeric:true により TD2 < TD10 のように番号を数値として比較します。
function compareProductOrder(a, b, sort) {
  const direction = sort === "new" ? -1 : 1;
  const aDate = a.releaseDate?.getTime(), bDate = b.releaseDate?.getTime();
  const aKnown = Number.isFinite(aDate), bKnown = Number.isFinite(bDate);
  if (aKnown !== bKnown) return aKnown ? -1 : 1;
  if (aKnown && aDate !== bDate) return (aDate - bDate) * direction;
  const typeOrder = { deck: 0, booster: 1, other: 2 };
  const typeDifference = (typeOrder[a.type] ?? 2) - (typeOrder[b.type] ?? 2);
  if (typeDifference) return typeDifference;
  const normalize = value => String(value || "").normalize("NFKC").trim().replace(/^VG-/i, "");
  const aCode = normalize(a.productNumber), bCode = normalize(b.productNumber);
  if (Boolean(aCode) !== Boolean(bCode)) return aCode ? -1 : 1;
  const numberDifference = aCode.localeCompare(bCode, "ja", { numeric: true, sensitivity: "base" });
  if (numberDifference) return numberDifference * direction;
  return (a.element?.querySelector("h3")?.textContent || "").localeCompare(
    b.element?.querySelector("h3")?.textContent || "", "ja", { numeric: true });
}

function displayProducts() {

  let filteredProducts = products;


  // ========================================
  // 商品カテゴリーで絞り込み
  // ========================================

  if (currentCategory !== "all") {

    filteredProducts =
      filteredProducts.filter(product => {

        return product.type === currentCategory;

      });

  }


  // ========================================
  // 発売年度で絞り込み
  // ========================================

  if (currentReleaseYear !== "all") {

    filteredProducts =
      filteredProducts.filter(product => {

        return String(product.releaseYear) ===
          String(currentReleaseYear);

      });

  }


  // ========================================
  // レギュレーションで絞り込み
  // ========================================

  if (currentRegulation !== "all") {
    filteredProducts = filteredProducts.filter(product => {
      return product.regulations.includes(currentRegulation);
    });
  }
  if (currentAffiliation) {
    filteredProducts = filteredProducts.filter(product =>
      product.affiliations.includes(currentAffiliation));
  }


  // ========================================
  // 配列をコピー
  // ========================================

  filteredProducts = [
    ...filteredProducts
  ];


  // ========================================
  // 並び替え
  // ========================================

  filteredProducts.sort((a, b) => compareProductOrder(a, b, currentSort));


  // ========================================
  // 商品件数表示
  // ========================================

  if (productCount) {

    productCount.textContent =
      `全${filteredProducts.length}件`;

  }


  // ========================================
  // 総ページ数
  // ========================================

  const totalPages = Math.max(
    1,
    Math.ceil(
      filteredProducts.length /
      PRODUCTS_PER_PAGE
    )
  );


  // ========================================
  // 現在ページが存在しない場合
  // ========================================

  if (currentPage > totalPages) {

    currentPage = totalPages;

  }


  // ========================================
  // 一度すべての商品を非表示
  // ========================================

  productCards.forEach(card => {

    card.style.display = "none";

  });


  // ========================================
  // 現在ページの商品を取得
  // ========================================

  const startIndex =
    (currentPage - 1) *
    PRODUCTS_PER_PAGE;


  const currentProducts =
    filteredProducts.slice(
      startIndex,
      startIndex + PRODUCTS_PER_PAGE
    );


  // ========================================
  // 商品を表示
  // ========================================

  currentProducts.forEach(product => {

    product.element.style.display = "";

    productGrid.appendChild(
      product.element
    );

  });


  // ========================================
  // ページネーション作成
  // ========================================

  createPagination(totalPages);

}


// ========================================
// ページネーション作成
// ========================================

function createPagination(totalPages) {

  pagination.innerHTML = "";


  // ========================================
  // 1ページしかない場合
  // ========================================

  if (totalPages <= 1) {
    return;
  }


  // ========================================
  // 前へボタン
  // ========================================

  const prevButton =
    document.createElement("button");


  prevButton.type = "button";
  prevButton.textContent = "‹";
  prevButton.className =
    "page-button prev";


  if (currentPage === 1) {
    prevButton.disabled = true;
  }


  prevButton.addEventListener(
    "click",
    () => {

      if (currentPage > 1) {

        currentPage--;

        saveHistory();

        displayProducts();

        scrollToProductTop();

      }

    }
  );


  pagination.appendChild(
    prevButton
  );


  // ========================================
  // ページ番号
  // ========================================

  const pageNumbers =
    createPageNumbers(totalPages);


  pageNumbers.forEach(page => {

    // ========================================
    // 「...」の場合
    // ========================================

    if (page === "...") {

      const ellipsis =
        document.createElement("span");

      ellipsis.className =
        "page-ellipsis";

      ellipsis.textContent =
        "...";

      pagination.appendChild(
        ellipsis
      );

      return;
    }


    // ========================================
    // ページボタン
    // ========================================

    const pageButton =
      document.createElement("button");


    pageButton.type = "button";

    pageButton.textContent =
      page;

    pageButton.className =
      "page-button";


    // ========================================
    // 現在ページ
    // ========================================

    if (page === currentPage) {

      pageButton.classList.add(
        "active"
      );

    }


    // ========================================
    // ページ移動
    // ========================================

    pageButton.addEventListener(
      "click",
      () => {

        currentPage = page;

        saveHistory();

        displayProducts();

        scrollToProductTop();

      }
    );


    pagination.appendChild(
      pageButton
    );

  });


  // ========================================
  // 次へボタン
  // ========================================

  const nextButton =
    document.createElement("button");


  nextButton.type = "button";

  nextButton.textContent = "›";

  nextButton.className =
    "page-button next";


  if (
    currentPage === totalPages
  ) {

    nextButton.disabled = true;

  }


  nextButton.addEventListener(
    "click",
    () => {

      if (
        currentPage < totalPages
      ) {

        currentPage++;

        saveHistory();

        displayProducts();

        scrollToProductTop();

      }

    }
  );


  pagination.appendChild(
    nextButton
  );

}


// ========================================
// ページ番号作成
// ========================================

function createPageNumbers(totalPages) {

  // ========================================
  // 7ページ以下
  // ========================================

  if (totalPages <= 7) {

    return Array.from(
      {
        length: totalPages
      },
      (_, i) => i + 1
    );

  }


  // ========================================
  // 前半
  // ========================================

  if (currentPage <= 4) {

    return [
      1,
      2,
      3,
      4,
      5,
      "...",
      totalPages
    ];

  }


  // ========================================
  // 後半
  // ========================================

  if (
    currentPage >= totalPages - 3
  ) {

    return [
      1,
      "...",
      totalPages - 4,
      totalPages - 3,
      totalPages - 2,
      totalPages - 1,
      totalPages
    ];

  }


  // ========================================
  // 中央
  // ========================================

  return [
    1,
    "...",
    currentPage - 1,
    currentPage,
    currentPage + 1,
    "...",
    totalPages
  ];

}


// ========================================
// 商品カテゴリーのボタン状態更新
// ========================================

function updateCategoryButtons() {

  categoryTabs.forEach(button => {

    const text =
      button.textContent.trim();


    if (
      (currentCategory === "all" &&
        text === "すべて") ||

      (currentCategory === "deck" &&
        text === "構築済みデッキ") ||

      (currentCategory === "booster" &&
        text === "ブースターパック")
    ) {

      button.classList.add(
        "active"
      );

    } else {

      button.classList.remove(
        "active"
      );

    }

  });

}


// ========================================
// 商品カテゴリーのボタン操作
// ========================================

categoryTabs.forEach(button => {

  button.addEventListener(
    "click",
    () => {

      const text =
        button.textContent.trim();


      // ========================================
      // すべて
      // ========================================

      if (text === "すべて") {

        currentCategory = "all";

      }


      // ========================================
      // 構築済みデッキ
      // ========================================

      else if (
        text === "構築済みデッキ"
      ) {

        currentCategory = "deck";

      }


      // ========================================
      // ブースターパック
      // ========================================

      else if (
        text === "ブースターパック"
      ) {

        currentCategory = "booster";

      }


      // ========================================
      // ページを1ページ目に戻す
      // ========================================

      currentPage = 1;


      // ========================================
      // ボタン状態更新
      // ========================================

      updateCategoryButtons();


      // ========================================
      // 履歴保存
      // ========================================

      saveHistory();


      // ========================================
      // 商品表示
      // ========================================

      displayProducts();


      // ========================================
      // 商品一覧までスクロール
      // ========================================

      scrollToProductTop();

    }
  );

});


// ========================================
// レギュレーションボタン操作
// ========================================

if (regulationTabs) {

  regulationTabs
    .querySelectorAll(".regulation-tab")
    .forEach(button => {

      button.addEventListener(
        "click",
        () => {

          const text =
            button.textContent.trim();


          // ========================================
          // すべて
          // ========================================

          if (text === "すべて") {

            currentRegulation = "all";

          }


          // ========================================
          // Dスタンダード
          // ========================================

          else if (
            text === "Dスタンダード"
          ) {

            currentRegulation =
              "d-standard";

          }


          // ========================================
          // Vスタンダード
          // ========================================

          else if (
            text === "Vスタンダード"
          ) {

            currentRegulation =
              "v-standard";

          }


          // ========================================
          // G期以前
          // ========================================

          else if (
            text === "G期以前"
          ) {

            currentRegulation =
              "g-era";

          }


          // ========================================
          // ページを1ページ目に戻す
          // ========================================

          currentPage = 1;


          // ========================================
          // ボタン状態更新
          // ========================================

          updateRegulationButtons();
          updateAffiliationFilter();


          // ========================================
          // 履歴保存
          // ========================================

          saveHistory();


          // ========================================
          // 商品表示
          // ========================================

          displayProducts();


          // ========================================
          // 商品一覧までスクロール
          // ========================================

          scrollToProductTop();

        }
      );

    });

}


// ========================================
// 並び順変更
// ========================================

if (sortSelect) {

  sortSelect.addEventListener(
    "change",
    () => {

      currentSort =
        sortSelect.value;

      currentPage = 1;

      saveHistory();

      displayProducts();

      scrollToProductTop();

    }
  );

}


// ========================================
// ブラウザの戻る・進む
// ========================================

window.addEventListener(
  "popstate",
  event => {

    // ========================================
    // 履歴データがある場合
    // ========================================

    if (event.state) {

      currentPage =
        event.state.page || 1;


      currentCategory =
        event.state.category || "all";


      currentSort =
        event.state.sort || "new";


      currentReleaseYear =
        event.state.releaseYear || "all";


      currentRegulation =
        event.state.regulation || "all";
      updateAffiliationFilter(event.state.affiliation || "");

    }


    // ========================================
    // 履歴データがない場合
    // ========================================

    else {

      loadStateFromURL();

    }


    // ========================================
    // ボタン状態更新
    // ========================================

    updateCategoryButtons();

    createReleaseYearButtons();

    updateReleaseYearButtons();

    updateRegulationButtons();


    // ========================================
    // 並び順
    // ========================================

    if (sortSelect) {

      sortSelect.value =
        currentSort;

    }


    // ========================================
    // 商品表示
    // ========================================

    displayProducts();


    // ========================================
    // 商品一覧までスクロール
    // ========================================

    scrollToProductTop();

  }
);


// ========================================
// 商品一覧の位置までスクロール
// ========================================

function scrollToProductTop() {

  const sectionTitle =
    document.querySelector(
      ".section-title h2"
    );


  if (!sectionTitle) {
    return;
  }


  // ========================================
  // ヘッダーの高さ
  // ========================================

  const header =
    document.querySelector(
      ".site-header"
    );


  const headerHeight =
    header
      ? header.offsetHeight
      : 0;


  // ========================================
  // スクロール位置計算
  // ========================================

  const targetTop =
    sectionTitle.getBoundingClientRect().top +
    window.scrollY -
    headerHeight -
    20;


  // ========================================
  // スクロール
  // ========================================

  window.scrollTo({
    top: targetTop,
    behavior: "smooth"
  });

}


// ========================================
// 初期処理
// ========================================

loadStateFromURL();

initializeHistory();

displayProducts();
