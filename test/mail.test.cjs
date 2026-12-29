const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { unwrap, redact, createClient, resolveCli } = require('../electron/cli.cjs');
const { message, folder, list, attachments } = require('../electron/normalize.cjs');
const { createDemo } = require('../electron/demo.cjs');

test('CLI success envelopes and server errors are handled explicitly', () => {
  assert.deepEqual(unwrap('{"success":true,"data":[]}'), []);
  assert.deepEqual(unwrap('[{"id":"1"}]'), [{ id: '1' }]);
  assert.throws(() => unwrap('{"success":false,"error":{"message":"请先登录"}}'), /请先登录/);
  assert.throws(() => unwrap('diagnostic output'), /JSON/);
  assert.throws(() => list({ count: 3 }), /列表格式/);
});
test('actual Claw body format supports MIME part objects and optional empty content', () => {
  const m = message({ id: '55:abc', from: ['Alice <alice@example.com>'], to: ['me@example.com'], text: { id: '1', contentType: 'text/plain' }, html: { id: '2', contentType: 'text/html', content: '<p>Hello</p>' }, read: false });
  assert.equal(m.html, '<p>Hello</p>'); assert.equal(m.text, ''); assert.equal(m.read, false);
  assert.equal(m.from, 'Alice <alice@example.com>');
  assert.equal(message({ text: 'plain', html: '<b>formatted</b>', read: 'false' }).read, false);
  assert.equal(message({ flags: ['\\Seen'] }).read, true);
  assert.deepEqual(folder({ id: 1, name: '收件箱', unreadCount: 3 }), { id: '1', name: '收件箱', unread: 3 });
});
test('nested MIME attachments are flattened and deduplicated', () => {
  assert.deepEqual(attachments({ parts: [{ id: '2', filename: 'notes.pdf', size: 50 }, { children: [{ partId: '3', fileName: 'report.csv' }] }], attachments: [{ id: '2', filename: 'notes.pdf' }] }), [{ id: '2', name: 'notes.pdf', size: 0 }, { id: '3', name: 'report.csv', size: 0 }]);
});
test('credentials are redacted from surfaced CLI errors', () => {
  assert.equal(redact('Key ck_live_secret123 Bearer abc.def'), 'Key [已隐藏密钥] Bearer [已隐藏]');
});
function fakeClient(handler) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'claw-test-'));
  const exe = path.join(dir, 'mail-cli');
  fs.writeFileSync(exe, '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  return { client: createClient({ cliPath: exe, profile: 'work account' }, handler), cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}
test('CLI uses argument arrays without shell interpolation and includes profile/folder context', async () => {
  const calls = [];
  const { client, cleanup } = fakeClient((exe, args, options, cb) => {
    calls.push({ args, options });
    cb(null, '{"success":true,"data":[]}');
  });
  try {
    await client.messages({ folderId: 'INBOX', keyword: 'hello; $(touch x)', unread: true, offset: 0 });
    assert.deepEqual(calls[0].args, ['--profile', 'work account', '--json', 'mail', 'search', '--fid', 'INBOX', '--keyword', 'hello; $(touch x)', '--limit', '500', '--unread']);
    assert.equal(calls[0].options.shell, false);
    await client.mark({ id: '55:a', folderId: '1', read: false });
    assert.deepEqual(calls[1].args.slice(-7), ['mail', 'mark', '--ids', '55:a', '--fid', '1', '--unread']);
  } finally { cleanup(); }
});
test('search results paginate locally because mail search has no --start', async () => {
  const mails = Array.from({ length: 65 }, (_, i) => ({ id: String(i), date: '2026-10-27', subject: 'test' }));
  const { client, cleanup } = fakeClient((_exe, _args, _options, cb) => cb(null, JSON.stringify({ success: true, data: mails })));
  try {
    const page = await client.messages({ folderId: '1', keyword: 'test', offset: 60, limit: 30 });
    assert.equal(page.items.length, 5); assert.equal(page.hasMore, false); assert.equal(page.items[0].id, '60');
  } finally { cleanup(); }
});
test('body and metadata are combined without turning MIME objects into strings', async () => {
  const { client, cleanup } = fakeClient((_exe, args, _options, cb) => {
    const data = args.includes('get') ? [{ id: 'a', read: false, to: 'me@example.com' }] : { id: 'a', html: { content: '<p>Hi</p>' }, subject: 'Hi' };
    cb(null, JSON.stringify({ success: true, data }));
  });
  try { const m = await client.detail({ id: 'a', folderId: '1' }); assert.equal(m.read, false); assert.equal(m.html, '<p>Hi</p>'); assert.equal(m.to, 'me@example.com'); }
  finally { cleanup(); }
});
test('native CLI errors and timeout errors reach the UI without exposing keys', async () => {
  const { client, cleanup } = fakeClient((_exe, _args, _options, cb) => cb({ code: 1 }, '{"success":false,"error":{"message":"invalid ck_live_abc123"}}', ''));
  try { await assert.rejects(client.folders(), /invalid \[已隐藏密钥\]/); } finally { cleanup(); }
  const timed = fakeClient((_exe, _args, _options, cb) => cb({ killed: true }, '', ''));
  try { await assert.rejects(timed.client.folders(), /超时/); } finally { timed.cleanup(); }
});
test('a missing custom executable fails instead of falling back to another account', () => {
  assert.throws(() => resolveCli('/nonexistent/claw-mail-cli'), /找不到指定/);
});
test('demo mode filters and marks only in-memory messages', async () => {
  const demo = createDemo();
  const before = await demo.messages({ folderId: '1', unread: true });
  assert.equal(before.items.length, 3);
  await demo.mark({ id: 'welcome', folderId: '1', read: true });
  assert.equal((await demo.folders())[0].unread, 2);
  assert.equal((await demo.messages({ folderId: '1', keyword: '设计' })).items.length, 1);
  assert.equal((await createDemo().folders())[0].unread, 3);
});

test('HTML replies use a private temporary body file and staged attachment, then clean up', async () => {
  let bodyPath, stagedAttachment;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'claw-attach-'));
  const source = path.join(dir, 'fixture.jpg');
  fs.writeFileSync(source, 'attachment bytes');
  const { client, cleanup } = fakeClient((_exe, args, options, cb) => {
    bodyPath = args[args.indexOf('--body-file') + 1];
    assert.equal(fs.readFileSync(bodyPath, 'utf8'), '<p>template content</p>');
    assert.equal(options.shell, false);
    assert.ok(args.includes('--html'));
    assert.equal(args[args.indexOf('--to') + 1], 'alice@example.com');
    stagedAttachment = args[args.indexOf('--attach') + 1];
    assert.notEqual(stagedAttachment, source);
    assert.equal(path.dirname(stagedAttachment), path.dirname(bodyPath));
    assert.deepEqual(fs.readFileSync(stagedAttachment), fs.readFileSync(source));
    cb(null, '{"success":true,"data":{"sent":true}}');
  });
  try {
    await client.sendReply({ to: 'alice@example.com', subject: '[自动回复] 收到', html: '<p>template content</p>', attachmentPath: source });
    assert.equal(fs.existsSync(bodyPath), false);
    assert.equal(fs.existsSync(stagedAttachment), false);
  } finally { cleanup(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('missing source attachment fails before invoking the CLI', async () => {
  let invoked = false;
  const { client, cleanup } = fakeClient(() => { invoked = true; });
  try {
    await assert.rejects(client.sendReply({ to: 'alice@example.com', subject: 'test', html: '<p>test</p>', attachmentPath: '/nonexistent/qr.jpg' }), /ENOENT/);
    assert.equal(invoked, false);
  } finally { cleanup(); }
});
