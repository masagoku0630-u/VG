/* フォームを使わず追加する共通辞書。
 * term: カードに書かれる用語、meaning: 説明、canonical: エンジンが解釈する既存表現。
 * 例 {term:'新しい呼び方',meaning:'バインドゾーンに置く',canonical:'バインド'}
 * 同じ用語は全カードへ自動適用。条件や対象は能力文側に残してください。
 * 説明文だけでは処理は増えません。新しい動作はコンパイラーとランタイムにも実装が必要です。
 */
const AbilityVocabularyData = [];
if(typeof module !== 'undefined') module.exports=AbilityVocabularyData;
