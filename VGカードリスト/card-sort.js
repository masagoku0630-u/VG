const CARD_SET_ORDER = [
  "VL-BT01",
  "VL-SS02",
  "VL-SS01",
  "DZ-SS23",
  "DZ-SS22",
  "DZ-SS21",
  "DZ-SS20",
  "DZ-LBT03",
  "DZ-BT17",
  "DZ-SS19",
  "DZ-BT16",
  "DZ-BT15",
  "DZ-SS16",
  "DZ-BT14",
  "DZ-SS15",
  "DZ-SS14",
  "DZ-BT13",
  "DZ-SS13",
  "DZ-SS12",
  "DZ-BT12",
  "DZ-LBT02",
  "DZ-BT11",
  "DZ-BT10",
  "DZ-BT09",
  "DZ-SS11",
  "DZ-BT08",
  "DZ-SS10",
  "DZ-SS09",
  "DZ-SS08",
  "DZ-SS07",
  "DZ-BT07",
  "DZ-BT06",
  "DZ-BT05",
  "DZ-SS03",
  "DZ-SS02",
  "DZ-BT04",
  "DZ-LBT01",
  "DZ-BT03",
  "DZ-SS01",
  "DZ-BT02",
  "DZ-BT01",
  "DZ-SD06",
  "DZ-SD05",
  "DZ-SD04",
  "DZ-SD03",
  "DZ-SD02",
  "DZ-SD01",

  "D-SS11",
  "D-SS10",
  "D-SS09",
  "D-LBT04",
  "D-BT13",
  "D-BT12",
  "D-BT11",
  "D-SS05",
  "D-BT10",
  "D-SS04",
  "D-BT09",
  "D-BT08",
  "D-SS03",
  "D-BT07",
  "D-LBT03",
  "D-BT06",
  "D-TD03",
  "D-TD02",
  "D-TD01",
  "D-SS02",
  "D-BT05",
  "D-LBT02",
  "D-BT04",
  "D-SD06",
  "D-BT03",
  "D-LBT01",
  "D-LTD01",
  "D-BT02",
  "D-SS01",
  "D-BT01",
  "D-SD05",
  "D-SD04",
  "D-SD03",
  "D-SD02",
  "D-SD01",

  "DZ-PS03",
  "DZ-PS02",
  "DZ-PS01",
  "D-PV01",
  "D-VS04",
  "D-VS03",
  "D-VS02",
  "D-VS01",
  "V-SS10",
  "V-SS09",
  "V-EB15",
  "V-BT12",
  "V-BT11",
  "V-FS01",
  "V-BT10",
  "V-BT09",
  "V-BT08",
  "V-SS07",
  "V-SS06",
  "V-SS05",
  "V-EB14",
  "V-TD12",
  "V-TD11",
  "V-TD10",
  "V-EB13",
  "V-EB12",
  "V-EV11",
  "V-EB10",
  "V-BT07",
  "V-TD09",
  "V-EB09",
  "V-BT06",
  "V-BT05",
  "V-EB08",
  "V-SS03",
  "V-SS02",
  "V-EB07",
  "V-SS01",
  "V-EB06",
  "V-EB05",
  "V-TD08",
  "V-BT04",
  "V-TD07",
  "V-BT03",
  "V-TD06",
  "V-TD05",
  "V-EB04",
  "V-EB03",
  "V-MB01",
  "V-BT02",
  "V-TD04",
  "V-EB02",
  "V-TD03",
  "V-EB01",
  "V-BT01",
  "V-TD02",
  "V-TD01",

  "G-CB07",
  "G-BT14",
  "G-EB03",
  "G-EB02",
  "G-BT13",
  "G-CB06",
  "G-TD15",
  "G-BT12",
  "G-CB05",
  "G-TD14",
  "G-BT11",
  "G-TD13",
  "G-FC04",
  "G-LD03",
  "G-CHB03",
  "G-BT10",
  "G-CHB02",
  "G-CHB01",
  "G-TD12",
  "G-TD11",
  "G-BT09",
  "G-TD10",
  "G-CB04",
  "G-TD09",
  "G-BT08",
  "G-TCB02",
  "G-CB03",
  "G-BT07",
  "G-FC03",
  "G-DG01",
  "G-FTD01",
  "G-LD02",
  "G-BT06",
  "G-TD08",
  "G-TCB01",
  "G-FC02",
  "G-TD07",
  "G-TD06",
  "G-BT05",
  "G-CB02",
  "G-CMB01",
  "G-BT04",
  "G-CB01",
  "G-BT03",
  "G-TD05",
  "G-FC01",
  "G-LD01",
  "G-EB01",
  "G-BT02",
  "G-TD04",
  "G-TD03",
  "G-BT01",
  "G-TD02",
  "G-TD01",

  "MTD01",
  "MBT01",
  "BT17",
  "TD17",
  "TD16",
  "RB12",
  "EB11",
  "BT16",
  "FC02",
  "TD15",
  "TB14",
  "EB10",
  "BT15",
  "BT14",
  "EB09",
  "EB08",
  "TD13",
  "BT13",
  "EB07",
  "TD12",
  "BT12",
  "TD11",
  "TD10",
  "DG01",
  "FC01",
  "BT11",
  "EB06",
  "BT10",
  "TD09",
  "TD08",
  "BT09",
  "EB05",
  "EB04",
  "BT08",
  "TD07",
  "BT07",
  "EB03",
  "BT06",
  "TD06",
  "TD05",
  "EB02",
  "BT05",
  "EB01",
  "BT04",
  "BT03",
  "TD04",
  "TD03",
  "BT02",
  "BT01",
  "TD02",
  "TD01",

  "PR"

];


// ========================================
// ユーティリティ関数
// ========================================


// ========================================
// カード番号から収録セットを取得
// ========================================

function getCardSet(cardId) {

  if (!cardId) {

    return "";

  }


  const slashIndex =
    cardId.indexOf("/");


  if (slashIndex === -1) {

    return cardId.trim();

  }


  return cardId
    .substring(
      0,
      slashIndex
    )
    .trim();

}


// ========================================
// カード番号から番号部分を取得
// ========================================

function getCardNumber(cardId) {

  if (!cardId) {

    return Number.MAX_SAFE_INTEGER;

  }


  const slashIndex =
    cardId.indexOf("/");


  if (slashIndex === -1) {

    return Number.MAX_SAFE_INTEGER;

  }


  const numberPart =
    cardId
      .substring(
        slashIndex + 1
      )
      .trim();


  const number =
    parseInt(
      numberPart,
      10
    );


  if (Number.isNaN(number)) {

    return Number.MAX_SAFE_INTEGER;

  }


  return number;

}


// ========================================
// カードの並び順を比較
// ========================================

function compareCards(
  cardA,
  cardB
) {

  const idA =
    cardA.cardId || "";


  const idB =
    cardB.cardId || "";


  const setA =
    getCardSet(idA);


  const setB =
    getCardSet(idB);


  const orderA =
    CARD_SET_ORDER.indexOf(
      setA
    );


  const orderB =
    CARD_SET_ORDER.indexOf(
      setB
    );


  // ========================================
  // セットの並び順を比較
  // ========================================

  if (
    orderA !== -1 &&
    orderB !== -1
  ) {

    if (
      orderA !== orderB
    ) {

      return (
        orderA -
        orderB
      );

    }

  }


  // ========================================
  // Aだけ登録されている場合
  // ========================================

  if (
    orderA === -1 &&
    orderB !== -1
  ) {

    return 1;

  }


  // ========================================
  // Bだけ登録されている場合
  // ========================================

  if (
    orderA !== -1 &&
    orderB === -1
  ) {

    return -1;

  }


  // ========================================
  // 両方とも登録されていない場合
  // ========================================

  if (
    orderA === -1 &&
    orderB === -1
  ) {

    const setCompare =
      setA.localeCompare(
        setB,
        "ja"
      );


    if (
      setCompare !== 0
    ) {

      return setCompare;

    }

  }


  // ========================================
  // カード番号を比較
  // ========================================

  const numberA =
    getCardNumber(idA);


  const numberB =
    getCardNumber(idB);


  if (
    numberA !== numberB
  ) {

    return (
      numberA -
      numberB
    );

  }


  // ========================================
  // 最後にカードIDを比較
  // ========================================

  return idA.localeCompare(
    idB,
    "ja"
  );

}