// 「ゲームで覚える」のレギュレーション別設定。共通の対戦画面・演出を利用する。
const LearnFormats = (() => {
  const formats = {
    D: {
      label: 'Dスタンダード',
      useRideDeck: true,
      personaRide: true
    },
    V: {
      label: 'Vスタンダード',
      registeredDecks: true,
      useRideDeck: false,
      personaRide: false,
      imaginaryGifts: true,
      tips: {
        ライド: '手札から、今と同じグレードか1つ上のグレードのユニットを選んでライドしよう。'
      }
    },
    P: {
      label: 'Pスタンダード',
      registeredDecks: true,
      useRideDeck: false,
      personaRide: false,
      imaginaryGifts: true,
      tips: {
        ライド: '手札から、今と同じグレードか1つ上のグレードのユニットを選んでライドしよう。'
      }
    }
  };

  function get(key) {
    return Object.hasOwn(formats, key) ? formats[key] : formats.D;
  }

  function forRecipe(recipe) {
    // レギュレーションの記録がない旧レシピは、従来どおりD版で扱う。
    return recipe.regulation || recipe.editorDeck?.regulation || formats.D.label;
  }

  return { get, forRecipe };
})();
