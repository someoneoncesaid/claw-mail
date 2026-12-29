const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { AutoReply, defaults, validateConfig, eligibility, mailbox } = require('../electron/auto-reply.cjs');
const { renderTemplate, DEFAULT_SUBJECT, DEFAULT_BODY, DEFAULT_TEMPLATE } = require('../electron/reply-template.cjs');
const time = Date.parse('2026-10-27T13:00:00Z');
const config = () => ({ ...defaults(), enabled: true, selfEmail: 'me@claw.163.com' });
const mail = (id = 'a', changes = {}) => ({ id, from: 'Alice <alice@example.com>', to: 'me@claw.163.com', cc: '', subject: '一个想法', date: new Date(time + 1000).toISOString(), headerRaw: 'From: Alice <alice@example.com>\r\nTo: me@claw.163.com\r\nAuto-Submitted: no\r\n', ...changes });
async function fixture(t, changes = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'claw-auto-test-'));
  const connection = { mode: 'live', profile: 'work', cliPath: '' };
  const messages = [], sent = [];
  const client = {
    async folders() { return [{ id: '1', name: '收件箱' }, { id: '3', name: '已发送' }]; },
    async messages({ offset = 0, limit }) { return { items: messages.slice(offset, offset + limit), hasMore: messages.length > offset + limit }; },
    async detail({ id }) { return messages.find(m => m.id === id); },
    async sendReply(payload) { sent.push(payload); },
    ...changes,
  };
  const options = { file: path.join(dir, 'auto-reply.json'), getConnection: () => connection, getClient: () => client, now: () => time, schedule: false };
  const engine = new AutoReply(options);
  await engine.initialize();
  t.after(async () => { engine.dispose(); await fs.rm(dir, { recursive: true, force: true }); });
  return { engine, messages, sent, client, options, connection };
}
test('default template is plain, uses body placeholder, and escapes edits', () => {
  const html = renderTemplate();
  assert.ok(DEFAULT_TEMPLATE.includes('{{body}}'));
  assert.ok(html.includes(DEFAULT_BODY.split('\n\n')[0]));
  assert.ok(html.includes('你的邮件已收到，我会尽快回复。'));
  assert.ok(!/someone|二维码|微信|qr/i.test(html));
  assert.ok(!/<img|<table|<iframe|<script/i.test(html));
  const edited = renderTemplate({ subject: '<script>oops</script>', body: '<img src=x onerror=alert(1)>\n\n你好' });
  assert.ok(!edited.includes('<script>')); assert.ok(edited.includes('&lt;img')); assert.ok(!/<iframe|<script/.test(edited));
});

test('custom template supports subject and body placeholders without re-expanding values', () => {
  assert.equal(
    renderTemplate({ subject: '自定义主题', body: '第一行\n第二行', template: '<h1>{{subject}}</h1><div>{{ body }}</div>' }),
    '<h1>自定义主题</h1><div><p style="margin:0 0 16px">第一行<br>第二行</p></div>',
  );
  assert.equal(
    renderTemplate({ subject: '{{body}}', body: 'x', template: '{{subject}}|{{body}}' }),
    '{{body}}|<p style="margin:0 0 16px">x</p>',
  );
});
test('rules validate exact recipient, content bounds and supported intervals', () => {
  assert.equal(validateConfig({ ...config(), selfEmail: 'ME@claw.163.com' }).selfEmail, 'me@claw.163.com');
  assert.throws(() => validateConfig({ ...config(), selfEmail: 'a@example.com,b@example.com' }), /邮箱/);
  assert.throws(() => validateConfig({ ...config(), subject: 'hello\nBcc: x@example.com' }), /单行/);
  assert.throws(() => validateConfig({ ...config(), intervalSeconds: 1 }), /间隔/);
  assert.equal(validateConfig({ ...config(), template: undefined }).template, DEFAULT_TEMPLATE);
  assert.throws(() => validateConfig({ ...config(), template: '<p>没有占位符</p>' }), /占位符/);
  assert.throws(() => validateConfig({ ...config(), template: `<p>{{body}}</p>${'x'.repeat(20000)}` }), /模板/);
  assert.equal(mailbox('"Alice, Smith" <alice@example.com>'), 'alice@example.com');
  assert.equal(mailbox('b@example.com, Alice <alice@example.com>'), '');
});
test('auto-generated mail, bulk mail, own mail and invalid reply targets are skipped', () => {
  for (const raw of ['Auto-Submitted: auto-replied', 'Precedence: bulk', 'List-Id: news.example.com', 'List-Unsubscribe: <https://example.com>', 'X-Auto-Response-Suppress: All', 'Return-Path: <>', 'Reply-To: x@example.com,y@example.com']) {
    assert.ok(eligibility(mail('a', { headerRaw: `From: alice@example.com\r\n${raw}` }), config()).reason, raw);
  }
  assert.ok(eligibility(mail('a', { from: 'me@claw.163.com', headerRaw: 'From: me@claw.163.com' }), config()).reason);
  assert.ok(eligibility(mail('a', { subject: '[自动回复] 收到' }), config()).reason);
  assert.ok(eligibility(mail('a', { from: 'no-reply@example.com', headerRaw: 'From: no-reply@example.com' }), config()).reason);
  assert.ok(eligibility(mail('a', { headerRaw: '' }), config()).reason);
  assert.ok(eligibility(mail('a', { to: 'another@example.com' }), config()).reason);
  assert.equal(eligibility(mail('a', { headerRaw: 'From: alice@example.com\r\nReply-To: Support <support@example.com>' }), config()).recipient, 'support@example.com');
});
test('disabled engine never reads mail or sends', async t => {
  const f = await fixture(t, { async messages() { throw new Error('must not read'); } });
  await f.engine.tick(); assert.equal(f.sent.length, 0); assert.equal(f.engine.status().lastError, '');
});
test('only new mail is replied to, exactly once including after restart', async t => {
  const f = await fixture(t);
  f.messages.push(mail('old', { date: new Date(time - 1000).toISOString() }));
  await f.engine.configure(config()); f.messages.unshift(mail());
  await f.engine.tick(); await f.engine.tick();
  assert.equal(f.sent.length, 1); assert.equal(f.sent[0].to, 'alice@example.com');
  assert.equal(f.sent[0].subject, `[自动回复] ${DEFAULT_SUBJECT}`); assert.equal(f.sent[0].attachmentPath, undefined);
  assert.ok(f.sent[0].html.includes('你的邮件已收到，我会尽快回复。'));
  const restarted = new AutoReply(f.options); await restarted.initialize(); await restarted.tick();
  assert.equal(f.sent.length, 1); restarted.dispose();
});
test('custom template is saved and used when replying', async t => {
  const f = await fixture(t);
  const template = '<article><h2>{{subject}}</h2>{{body}}</article>';
  await f.engine.configure({ ...config(), subject: '自定义回复', template });
  assert.equal(f.engine.status().config.template, template);
  f.messages.push(mail());
  await f.engine.tick();
  assert.equal(f.sent.length, 1);
  assert.equal(f.sent[0].subject, '[自动回复] 自定义回复');
  assert.equal(f.sent[0].html, '<article><h2>自定义回复</h2><p style="margin:0 0 16px">你好，</p><p style="margin:0 0 16px">你的邮件已收到，我会尽快回复。</p><p style="margin:0 0 16px">谢谢。</p></article>');
});
test('sender and Reply-To cooldown block loops across different message IDs', async t => {
  const f = await fixture(t); await f.engine.configure(config());
  f.messages.push(mail('a'), mail('b'), mail('c', { from: 'Other <other@example.com>', headerRaw: 'From: other@example.com\r\nReply-To: alice@example.com' }));
  await f.engine.tick(); assert.equal(f.sent.length, 1);
  assert.equal(f.engine.status().logs.filter(l => l.status === 'skipped').length, 2);
});
test('uncertain send is persisted and never retried, including after restart', async t => {
  let tries = 0;
  const f = await fixture(t, { async sendReply() { tries++; throw new Error('timeout after submit'); } });
  await f.engine.configure(config()); f.messages.push(mail());
  await f.engine.tick(); assert.equal(f.engine.status().logs[0].status, 'uncertain');
  const restarted = new AutoReply(f.options); await restarted.initialize(); await restarted.tick(); restarted.dispose();
  assert.equal(tries, 1);
});
test('failure to persist a reservation prevents sending', async t => {
  const f = await fixture(t); await f.engine.configure(config()); f.messages.push(mail());
  f.engine.persist = async () => { throw new Error('disk full'); };
  await f.engine.tick(); assert.equal(f.sent.length, 0); assert.match(f.engine.status().lastError, /disk full/);
});
test('stopping while a message is being read prevents it from sending', async t => {
  let resolveDetail, started;
  const detailStarted = new Promise(r => { started = r; });
  const f = await fixture(t, { async detail() { started(); return new Promise(r => { resolveDetail = r; }); } });
  await f.engine.configure(config()); f.messages.push(mail());
  const ticking = f.engine.tick(); await detailStarted;
  const stopping = f.engine.stop(); resolveDetail(mail()); await Promise.all([ticking, stopping]);
  assert.equal(f.sent.length, 0); assert.equal(f.engine.status().running, false);
});
test('switching account prevents old rules from sending on the new connection', async t => {
  const f = await fixture(t); await f.engine.configure(config()); f.messages.push(mail());
  f.connection.profile = 'different'; await f.engine.tick();
  assert.equal(f.sent.length, 0); assert.equal(f.engine.status().config.enabled, false);
});
test('initial checks skip malformed dates and do not reply to old unread messages', async t => {
  const f = await fixture(t); await f.engine.configure(config());
  f.messages.push(mail('unknown', { date: 'unknown' }), mail('old', { date: new Date(time - 1000).toISOString(), read: false }));
  await f.engine.tick(); assert.equal(f.sent.length, 0);
});
test('only inbox can be monitored and each cycle is bounded to 10 sends', async t => {
  const f = await fixture(t);
  await assert.rejects(f.engine.configure({ ...config(), folderId: '3' }), /收件箱/);
  await f.engine.configure(config());
  for (let i = 0; i < 12; i++) f.messages.push(mail(String(i), { from: `user${i}@example.com`, headerRaw: `From: user${i}@example.com` }));
  await f.engine.tick(); assert.equal(f.sent.length, 10);
  await f.engine.tick(); assert.equal(f.sent.length, 12);
});

test('explicit old asar QR failure releases only its matching failed cooldown and keeps dedup', () => {
  const { recoverMissingQrFailures } = require('../electron/auto-reply.cjs');
  const hash = s => require('node:crypto').createHash('sha256').update(s).digest('hex');
  const error = '{"error":{"code":"FILE_NOT_FOUND","message":"attachment not found: /Resources/app.asar/assets/someone-once-said-qr.jpg"}}';
  const failed = hash('account:alice@example.com');
  const successful = hash('account:bob@example.com');
  const newer = hash('account:carol@example.com');
  const data = { attempts: { oldMessage: { status: 'uncertain' } }, cooldowns: { [failed]: time, [successful]: time, [newer]: time + 5000 }, logs: [
    { status: 'uncertain', account: 'account', to: 'alice@example.com', at: time + 1, reason: error },
    { status: 'uncertain', account: 'account', to: 'bob@example.com', at: time + 1, reason: 'timeout after submit' },
    { status: 'uncertain', account: 'account', to: 'carol@example.com', at: time + 1, reason: error },
  ] };
  assert.equal(recoverMissingQrFailures(data), true);
  assert.equal(data.cooldowns[failed], undefined);
  assert.equal(data.cooldowns[successful], time);
  assert.equal(data.cooldowns[newer], time + 5000);
  assert.equal(data.logs[0].status, 'failed');
  assert.equal(data.logs[1].status, 'uncertain');
  assert.ok(data.attempts.oldMessage);
  assert.equal(recoverMissingQrFailures(data), false);
});

test('a known pre-send preparation failure does not impose sender cooldown', async t => {
  let calls = 0;
  const f = await fixture(t, { async sendReply() { calls++; throw Object.assign(new Error('cannot read attachment'), { delivery: 'not-sent' }); } });
  await f.engine.configure(config()); f.messages.push(mail('a'));
  await f.engine.tick();
  assert.equal(f.engine.status().logs[0].status, 'failed');
  assert.equal(Object.keys(f.engine.data.cooldowns).length, 0);
  f.messages.unshift(mail('b')); await f.engine.tick();
  assert.equal(calls, 2, 'new message can trigger, original failed message is not retried');
});

test('manual check retries legacy known-unsent QR failure once; scheduled checks still skip it', async t => {
  const crypto = require('node:crypto');
  const { accountKey } = require('../electron/auto-reply.cjs');
  const f = await fixture(t); await f.engine.configure(config());
  f.messages.push(mail());
  const account = accountKey(f.connection);
  const key = crypto.createHash('sha256').update(`${account}:1:a`).digest('hex');
  f.engine.data.attempts[key] = { status: 'uncertain', at: time };
  f.engine.data.logs.push({ account, status: 'failed', at: time, to: 'alice@example.com', subject: '一个想法', reason: '旧版本二维码附件路径错误，邮件未发出；路径已修复。原邮件不会自动重发' });
  await f.engine.tick(); assert.equal(f.sent.length, 0);
  assert.equal(f.engine.status().lastRun.duplicate, 1);
  await f.engine.checkNow(); assert.equal(f.sent.length, 1);
  assert.equal(f.engine.status().lastRun.retried, 1);
  assert.equal(f.engine.data.attempts[key].status, 'sent');
  await f.engine.checkNow(); assert.equal(f.sent.length, 1);
});

test('manual check does not retry an ambiguous timeout or a failed record for another recipient', async t => {
  const f = await fixture(t, { async sendReply() { throw new Error('timeout after submit'); } });
  await f.engine.configure(config()); f.messages.push(mail()); await f.engine.tick();
  let calls = 0; f.client.sendReply = async () => { calls++; };
  await f.engine.checkNow(); assert.equal(calls, 0);
  const log = f.engine.data.logs[0];
  log.status = 'failed'; log.failureKind = 'preparation'; log.to = 'other@example.com';
  await f.engine.checkNow(); assert.equal(calls, 0);
});

test('manual check waits for a scheduled pass before retrying a pre-delivery failure', async t => {
  let release, started, calls = 0;
  const waiting = new Promise(resolve => { started = resolve; });
  const f = await fixture(t, { async sendReply() {
    calls++;
    if (calls === 1) { started(); await new Promise(resolve => { release = resolve; }); throw Object.assign(new Error('preparation failed'), { delivery: 'not-sent' }); }
  } });
  await f.engine.configure(config()); f.messages.push(mail());
  const scheduled = f.engine.tick(); await waiting;
  const manual = f.engine.checkNow(); release();
  await Promise.all([scheduled, manual]); assert.equal(calls, 2);
  assert.equal(f.engine.status().lastRun.sent, 1);
});

test('manual check summary distinguishes old mail and duplicates from unsent candidates', async t => {
  const f = await fixture(t); await f.engine.configure(config());
  f.messages.push(mail('old', { date: new Date(time - 1000).toISOString() }), mail('bad-date', { date: 'unknown' }), mail('new'));
  await f.engine.checkNow();
  assert.deepEqual(f.engine.status().lastRun, { scanned: 3, sent: 1, failed: 0, skipped: 0, duplicate: 0, beforeEnable: 1, invalidDate: 1, retried: 0 });
  await f.engine.checkNow(); assert.equal(f.engine.status().lastRun.duplicate, 1);
});

test('an ambiguous manual retry supersedes its earlier unsent failure and cannot be retried again', async t => {
  let calls = 0;
  const f = await fixture(t, { async sendReply() { calls++; throw Object.assign(new Error(calls === 1 ? 'prepare' : 'timeout'), calls === 1 ? { delivery: 'not-sent' } : {}); } });
  await f.engine.configure(config()); f.messages.push(mail());
  await f.engine.tick(); await f.engine.checkNow(); await f.engine.checkNow();
  assert.equal(calls, 2); assert.equal(f.engine.status().logs[0].status, 'uncertain');
});
