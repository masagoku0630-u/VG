/* フォームを使わず追加する共通辞書。
 * term: カードに書かれる用語、meaning: 説明、canonical: エンジンが解釈する既存表現。
 * 例 {term:'新しい呼び方',meaning:'バインドゾーンに置く',canonical:'バインド'}
 * 同じ用語は全カードへ自動適用。条件や対象は能力文側に残してください。
 * 説明文だけでは処理は増えません。新しい動作はコンパイラーとランタイムにも実装が必要です。
 */
const AbilityVocabularyData = [
  { term: '赫月カード', meaning: 'オーダーの種類に赫月を含むカード。赫月/極大魔法も対象。', canonical: '赫月カード' },
  { term: '赫月マーカー', meaning: '赫月カードを表向きにリアガードサークルに置いたもの。ユニットとは別にそのサークルに残り、マーカーを指定する効果で扱う。', canonical: '赫月マーカー' },
  { term: 'ファントムスキル', meaning: '赫月カードに関わるコストを持つ能力のキーワード。発動形式と回数はカードの記載に従う。', canonical: 'ファントムスキル' }
];
if (typeof module !== 'undefined') module.exports = AbilityVocabularyData;
