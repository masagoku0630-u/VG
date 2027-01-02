import {readFile, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {finishCase, takeRepairCase, verifyCase} from './bug-repair.mjs';
import {writeRepairJson} from './bug-repair-store.mjs';

const catalogPath = 'VGカードリスト/cards_data.json';
const testsPath = 'tests/card-abilities.test.cjs';
const logicPaths = ['mission-battle.js', 'mission-skill-engine.js', 'mission-text-compiler.js', 'mission-text-runtime.js'];
const source = 'edge';
let pending;
let busy = false;

async function readText(root, file) {
  return readFile(join(root, file), 'utf8').catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return '';
  });
}

async function buildContext({before, report}) {
  const normalize = text => String(text ?? '').normalize('NFKC').toLowerCase();
  const observation = normalize([report.title, report.description, report.expected].join('\n'));
  const code = await readText(before, catalogPath);
  const cards = code ? JSON.parse(code) : [];
  const matches = (Array.isArray(cards) ? cards : cards.cards || []).filter(card =>
    card.cardId && observation.includes(normalize(card.cardId)) ||
    card.name?.length >= 4 && observation.includes(normalize(card.name)));
  const selected = matches.slice(0, 4);
  const terms = new Set(selected.flatMap(card => [normalize(card.cardId), normalize(card.name)]));
  for (const term of observation.matchAll(/(?:トークン|パワー|シールド|ライドデッキ|ドロップ|オーダー|ガード|コール|退却|山札|ライド|超越)/g)) {
    terms.add(term[0]);
  }
  const tests = await readText(before, testsPath);
  const declarations = [...tests.matchAll(/(?:^|\n)test\((['"])([^'"\n]+)\1,/g)];
  const relevantTests = declarations.flatMap((entry, index) => {
    const body = normalize(tests.slice(entry.index, declarations[index + 1]?.index));
    return selected.some(card => body.includes(normalize(card.cardId)) || body.includes(normalize(card.name))) ? [entry[2]] : [];
  }).slice(0, 8);
  const excerpts = [];
  for (const file of logicPaths) {
    const lines = (await readText(before, 'VGミッションファイト/' + file)).split('\n');
    const relevant = lines.map((line, index) => ({
      line, index, score:[...terms].filter(term => term && normalize(line).includes(term)).length
    })).filter(entry => entry.score).sort((a, b) => b.score - a.score).slice(0, 2);
    for (const {line, index} of relevant) excerpts.push({file, line:index + 1, text:line.trim().slice(0, 330)});
  }
  return {
    cards:selected.map(({cardId, name, grade, cardType, power, shield, effect}) =>
      ({cardId, name, grade, cardType, power, shield, effect:String(effect || '').slice(0, 430)})),
    tests:relevantTests,
    excerpts
  };
}

export function isAbilityReport(report) {
  return /能力|スキル|効果|発動|コスト|リミットブレイク|自動処理|\b(?:ability|skill)\b/iu.test(
    [report.title, report.description, report.expected].join(' '));
}

export async function startEdgeReview(abilitiesOnly = false) {
  if (busy || pending && Date.now() - pending.startedAt < 10 * 60_000) return {status:'busy'};
  busy = true;
  try {
    const review = await takeRepairCase(source, abilitiesOnly ? isAbilityReport : undefined);
    if (review.status !== 'investigating') return {status:review.status};
    const context = await buildContext(review);
    pending = {...review, context, startedAt:Date.now()};
    return {status:review.status, report:review.report, context};
  } finally { busy = false; }
}

export async function tryCardDataRepair(review, repair) {
  if (!repair || !['power', 'shield'].includes(repair.field) ||
      !Number.isSafeInteger(repair.value) || repair.value < 0 || repair.value > 100_000_000 ||
      !review.context.cards.some(card => card.cardId === repair.cardId) ||
      !review.context.tests.includes(repair.test)) return false;
  const initial = await readText(review.before, catalogPath);
  const data = JSON.parse(initial);
  const cards = Array.isArray(data) ? data : data.cards;
  const matches = cards.filter(card => card.cardId === repair.cardId);
  if (matches.length !== 1) return false;
  const [card] = matches;
  const original = card[repair.field];
  if (!['string', 'number'].includes(typeof original) || Number(original) === repair.value) return false;
  const before = JSON.stringify(card);
  const start = initial.indexOf(before);
  if (start < 0 || initial.lastIndexOf(before) !== start) return false;
  const updated = JSON.stringify({...card, [repair.field]:typeof original === 'number' ? repair.value : String(repair.value)});
  const destination = join(review.after, catalogPath);
  await writeFile(destination, initial.slice(0, start) + updated + initial.slice(start + before.length));
  let verified = false;
  try {
    verified = (await verifyCase(review.report.id, testsPath, repair.test)).status === 'verified';
    return verified;
  } finally {
    if (!verified) await writeFile(destination, initial);
  }
}

export async function finishEdgeReview(id, outcome) {
  if (busy || pending?.report.id !== id) return null;
  busy = true;
  try {
    const cause = typeof outcome.cause === 'string' && outcome.cause.trim().slice(0, 1600);
    const summary = typeof outcome.summary === 'string' && outcome.summary.trim().slice(0, 1600);
    const fixed = outcome.repair ? await tryCardDataRepair(pending, outcome.repair) : false;
    const label = outcome.repair?.field === 'shield' ? 'シールド' : 'パワー';
    const change = fixed ? outcome.repair.cardId + ' の' + label + 'を ' + outcome.repair.value + ' に修正し、回帰テストで確認しました。' :
      outcome.repair ? '修正案は回帰テストで確認できなかったため、開発者の確認が必要です。' : '';
    await writeRepairJson(pending.result, {
      status:fixed ? 'fixed' : 'needs-review',
      cause:cause || 'Edge内蔵AIから確かな調査結果を取得できませんでした。',
      summary:[summary, change].filter(Boolean).join('\n') || '詳細を確認してください。',
      replyDraft:fixed && typeof outcome.replyDraft === 'string' ? outcome.replyDraft : undefined
    });
    const result = await finishCase(id);
    pending = undefined;
    return result;
  } finally { busy = false; }
}
