const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const test = require('node:test');

const supportsSqlite = process.getBuiltinModule?.('node:sqlite');

test('不具合報告の返信は控えに一致する報告者だけが取得できる', {skip:!supportsSqlite}, async () => {
  const {submitBugReport, readBugReports, readBugReportUpdates, updateBugReport} =
    await import('../free-fight-host/bug-reports.mjs');
  const sqlite = new supportsSqlite.DatabaseSync(':memory:');
  try {
    for (const migration of ['0003_bug_reports.sql', '0004_bug_report_screenshots.sql']) {
      sqlite.exec(readFileSync(join(__dirname, '../free-fight-host/drizzle', migration), 'utf8'));
    }
    const id = randomUUID(), legacy = randomUUID();
    sqlite.prepare(`INSERT INTO bug_reports
      (id, received_at, origin, page, mode, phase, title, description, expected, rate_key)
      VALUES (?, 1, 'https://example.test', '/', '', '', '以前の報告', '再現手順', '', '')`).run(legacy);
    sqlite.exec(readFileSync(join(__dirname, '../free-fight-host/drizzle/0005_bug_report_status.sql'), 'utf8'));

    const db = {
      prepare(sql) {
        const statement = sqlite.prepare(sql);
        return {bind(...values) {
          return {
            async first() { return statement.get(...values); },
            async all() { return {results:statement.all(...values)}; },
            async run() { return {meta:statement.run(...values)}; }
          };
        }};
      }
    };
    const origin = 'https://example.test';
    const post = data => new Request(origin, {
      method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(data)
    });
    const receipt = '1'.repeat(64), wrong = '2'.repeat(64);
    const report = {id, title:'不具合の確認', description:'再現手順', page:'/', receipt};
    const submit = data => submitBugReport(post(data), db, origin, 's'.repeat(43));
    const inbox = () => readBugReports(new URL(origin), db);
    const write = data => updateBugReport(post(data), db, id);
    const read = async receipts => (await (await readBugReportUpdates(post({receipts}), db)).json()).reports;

    assert.deepEqual((await inbox()).reports.map(row => [row.id, row.status, row.trackable]), [[legacy, 'open', 0]]);
    assert.deepEqual(await (await submit(report)).json(), {received:true, trackable:true});
    assert.equal(await (await submit(report)).json().then(result => result.trackable), true);
    await assert.rejects(submit({...report, receipt:wrong}), {status:409});
    const [{status:initial, revision}] = await read([{id, receipt}, {id:legacy, receipt}]);
    assert.deepEqual({initial, revision}, {initial:'open', revision:0});
    assert.deepEqual(await read([{id, receipt:wrong}]), []);
    await assert.rejects(write({status:'resolved', response:'', revision:0}), {status:400});
    const resolved = {status:'resolved', response:'修正しました。', revision:0};
    const saved = await write(resolved);
    assert.equal(saved.revision, 1);
    assert.equal((await write(resolved)).revision, 1);
    await assert.rejects(write({status:'open', response:'再確認中', revision:0}), {status:409});
    const [reply] = await read([{id, receipt}]);
    assert.equal(reply.status, 'resolved');
    assert.equal(reply.response, '修正しました。');
    assert.equal(reply.revision, 1);
    assert.equal(reply.description, undefined);
    assert.equal(reply.receipt_hash, undefined);
    const [inboxReport] = (await inbox()).reports;
    assert.equal(inboxReport.status, 'resolved');
    assert.equal(inboxReport.receipt_hash, undefined);
  } finally { sqlite.close(); }
});
