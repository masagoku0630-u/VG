const VGDeckRecipes = (() => {
function parseRecipeJsonc(text) {
  let result = "";
  let inString = false;
  let escaped = false;
  text = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (inString) {
      result += char;
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
    } else if (char === '"') {
      inString = true;
      result += char;
    } else if (char === "/" && text[i + 1] === "/") {
      result += "  ";
      i += 2;
      while (i < text.length && text[i] !== "\n" && text[i] !== "\r") {
        result += " ";
        i++;
      }
      i--;
    } else if (char === "/" && text[i + 1] === "*") {
      result += "  ";
      i += 2;
      while (i < text.length && !(text[i] === "*" && text[i + 1] === "/")) {
        result += text[i] === "\n" || text[i] === "\r" ? text[i] : " ";
        i++;
      }
      if (i >= text.length) throw new SyntaxError("閉じられていないコメントがあります。*/ を確認してください。");
      result += "  ";
      i++;
    } else {
      result += char;
    }
  }
  return JSON.parse(result);
}


// レシピ選択・デッキ作成ホーム・登録画面は同じJSONを読む。
async function load(options) {
  return VGRecipeStore.load(options);
}
// メインデッキの採用枚数を集計。未登録カードも集計から落とさない。
function gradeSummary(entries, getCard) {
  const counts = new Map([[0, 0], [1, 0], [2, 0], [3, 0]]);
  let unknown = 0;
  for (const [id, quantity] of entries) {
    const raw = getCard(id)?.grade;
    const grade = raw == null || String(raw).trim() === "" ? NaN : Number(raw);
    if (Number.isInteger(grade) && grade >= 0) counts.set(grade, (counts.get(grade) || 0) + quantity);
    else unknown += quantity;
  }
  const labels = [...counts].sort(([a], [b]) => a - b).map(([grade, count]) => `グレード${grade}：${count}枚`);
  if (unknown) labels.push(`グレード不明：${unknown}枚`);
  return labels.join(" ／ ");
}
return {parse:parseRecipeJsonc,load,gradeSummary};
})();
if(typeof module!=="undefined") module.exports=VGDeckRecipes;
