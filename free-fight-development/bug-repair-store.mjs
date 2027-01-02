import {randomUUID} from 'node:crypto';
import {mkdir, readFile, rename, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

export const repairReportId = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const repairWorkspace = fileURLToPath(new URL('../', import.meta.url));
export const repairRoot = join(repairWorkspace, '.vg-bug-repairs');
export const maxInvestigationTime = 45 * 60_000;

export function repairDirectory(id) {
  if (typeof id !== 'string' || !repairReportId.test(id)) throw Error('報告IDが正しくありません。');
  return join(repairRoot, id);
}

export async function readRepairJson(path) {
  try { return JSON.parse(await readFile(path, 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
}

export async function writeRepairJson(path, value) {
  const temporary = path + '.' + randomUUID() + '.tmp';
  await writeFile(temporary, JSON.stringify(value, null, 2) + '\n', {flag:'wx'});
  await rename(temporary, path);
}

export async function saveRepairQueue(reports) {
  await mkdir(repairRoot, {recursive:true});
  await writeRepairJson(join(repairRoot, 'queue.json'), {syncedAt:Date.now(), reports});
}

export async function readRepairQueue() {
  return readRepairJson(join(repairRoot, 'queue.json'));
}

export async function recordRepairCheck(checkedAt, status, source) {
  await mkdir(repairRoot, {recursive:true});
  await writeRepairJson(join(repairRoot, 'check.json'), {checkedAt, status, source});
}

export async function readRepairCheck() {
  return readRepairJson(join(repairRoot, 'check.json'));
}

export async function readRepairState(id) {
  const state = await readRepairJson(join(repairDirectory(id), 'state.json'));
  if (state?.status === 'investigating' && Date.now() - state.startedAt > maxInvestigationTime) {
    return {...state, status:'needs-review', cause:'前回の調査が完了しませんでした。', summary:'調査結果を確認してください。'};
  }
  return state;
}

export function repairApprovalDraft(repair) {
  if (repair?.status !== 'fixed' || !repair.verification) return;
  const prepared = typeof repair.replyDraft === 'string' ? repair.replyDraft.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim() : '';
  const summary = prepared.slice(0, 820) || 'ご報告ありがとうございます。修正を用意し、回帰テストで確認しました。';
  return {status:'resolved', response:summary + '\n公開サイトへの反映は別途行います。'};
}

export async function readRepairPatch(id) {
  if ((await readRepairState(id))?.status !== 'fixed') return;
  return readFile(join(repairDirectory(id), 'changes.patch'), 'utf8');
}
