// ミッションIDをキーに追加。画像のパスは VG-mission.html からの相対パス。
// 通常は話者一人を中央に表示。複数人を出す台詞だけ lines の actors に配置を指定。
// x・y は画面左上から立ち絵の中央上端までの割合（%）、height は画面高に対する割合。
// background に背景画像のパスを指定可能。各台詞の actors を指定するとその台詞だけ配置を変更。
const missionStories = {
  '01': {
    background: '',
    actors: [
      { name: '員弁ナオ', image: '../VGデッキ作成/キャラクター画像/員弁ナオ/員弁ナオ.webp', y: 6, height: 130 },
    ],
    lines: [
      { speaker: '員弁ナオ', text: 'よし、来たね。じゃあ始めよう!' },
    ],
    // WIN・LOSEの後の会話。actors と background は省略すると開始時の設定を使用。
    win: {
      lines: [
        { speaker: '員弁ナオ', text: 'そこまで読んでたんだ。いいファイトだったよ！' }
      ]
    },
    lose: {
      lines: [
        { speaker: '員弁ナオ', text: '惜しかったね。' }
      ]
    }
  }
};
// 名前ごとに、問いかけ・再挑戦の返事・戻る時の返事を設定。
// 各 win / lose に choiceSpeaker を指定すると、最後の話者以外にも変更できる。
const missionChoiceLines = {
  '員弁ナオ': { question: 'もう一度挑戦する？', retry: 'そう来なくっちゃ！', leave: 'また挑戦してね！' }
};