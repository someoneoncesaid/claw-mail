const { execFile } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const normalize = require('./normalize.cjs');

function unwrap(output) {
  let parsed;
  try { parsed = JSON.parse(output.trim()); }
  catch { throw new Error('mail-cli 没有返回有效 JSON，请确认 CLI 版本支持 --json。'); }
  if (parsed?.success === false || parsed?.error) {
    throw new Error(parsed.error?.message || parsed.error?.code || 'mail-cli 请求失败');
  }
  return parsed?.success === true ? parsed.data : parsed;
}
function redact(message) {
  return String(message).replace(/ck_(?:live|test)_[\w-]+/gi, '[已隐藏密钥]').replace(/(Bearer\s+)[\w.\-]+/gi, '$1[已隐藏]').slice(0, 1200);
}
function resolveCli(configured = '') {
  const name = process.platform === 'win32' ? 'mail-cli.exe' : 'mail-cli';
  const candidates = configured ? [configured] : [
    path.join(os.homedir(), '.local', 'bin', name),
    '/opt/homebrew/bin/mail-cli', '/usr/local/bin/mail-cli',
    ...(process.env.PATH || '').split(path.delimiter).filter(Boolean).map(p => path.join(p, name)),
  ];
  for (const candidate of candidates) {
    if (!path.isAbsolute(candidate)) continue;
    try {
      const real = fs.realpathSync(candidate);
      if (!fs.statSync(real).isFile()) continue;
      const native = path.join(path.dirname(real), process.platform === 'win32' ? 'mail-cli-binary.exe' : 'mail-cli-binary');
      if (fs.existsSync(native)) return { file: native, prefix: [] };
      if (process.platform !== 'win32') fs.accessSync(real, fs.constants.X_OK);
      const fd = fs.openSync(real, 'r');
      const buf = Buffer.alloc(100);
      try { fs.readSync(fd, buf, 0, 100, 0); } finally { fs.closeSync(fd); }
      if (/^#!.*\bnode\b/.test(buf.toString())) return { file: process.execPath, prefix: [real], node: true };
      return { file: real, prefix: [] };
    } catch { /* try next standard install location */ }
  }
  throw new Error(configured ? '找不到指定的 CLI，请在连接设置中重新选择 mail-cli 可执行文件。' : '未找到 mail-cli。请先安装并登录，或在连接设置中指定可执行文件。');
}
function createClient(settings, execute = execFile) {
  async function run(args, { json = true } = {}) {
    const cli = resolveCli(settings.cliPath);
    const fullArgs = [...cli.prefix, ...(settings.profile ? ['--profile', settings.profile] : []), ...(json ? ['--json'] : []), ...args];
    return new Promise((resolve, reject) => {
      execute(cli.file, fullArgs, { shell: false, encoding: 'utf8', timeout: 30000, maxBuffer: 16 * 1024 * 1024, windowsHide: true, env: { ...process.env, ...(cli.node ? { ELECTRON_RUN_AS_NODE: '1' } : {}) } }, (error, stdout, stderr) => {
        if (error) {
          let reason = error.killed ? '邮件请求超时，请检查网络连接后重试。' : '邮件请求失败。';
          try { unwrap(stdout); } catch (e) { if (stdout.trim()) reason = e.message; }
          if (error.code === 'ENOENT') reason = '无法启动 mail-cli，请检查连接设置中的路径。';
          else if (reason === '邮件请求失败。' && stderr) reason = stderr;
          reject(new Error(redact(reason)));
          return;
        }
        try { resolve(json ? unwrap(stdout) : stdout); } catch (e) { reject(new Error(redact(e.message))); }
      });
    });
  }
  return {
    async folders() { return normalize.list(await run(['folder', 'list'])).map(normalize.folder).filter(f => f.id); },
    async messages({ folderId, keyword = '', unread = false, offset = 0, limit = 30 }) {
      // Search does not support --start: fetch a bounded set and paginate it locally.
      const args = keyword ? ['mail', 'search', '--fid', folderId, '--keyword', keyword, '--limit', '500'] : ['mail', 'list', '--fid', folderId, '--limit', String(limit), '--start', String(offset), '--order', 'date', '--desc'];
      if (unread) args.push('--unread');
      let items = normalize.list(await run(args)).map(normalize.message).filter(m => m.id);
      if (keyword) {
        const truncated = items.length === 500;
        items.sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0));
        return { items: items.slice(offset, offset + limit), hasMore: items.length > offset + limit, truncated };
      }
      return { items, hasMore: items.length === limit, truncated: false };
    },
    async detail({ id, folderId }) {
      const [body, metadata] = await Promise.all([
        run(['read', 'body', '--id', id, '--fid', folderId]),
        run(['mail', 'get', '--ids', id, '--fid', folderId]),
      ]);
      const meta = normalize.list(metadata)[0] || {};
      return normalize.message({ ...meta, ...body, id });
    },
    async mark({ id, folderId, read }) { await run(['mail', 'mark', '--ids', id, '--fid', folderId, read ? '--read' : '--unread']); },
    async download({ id, folderId, partId, destination }) {
      await run(['read', 'attachment', '--id', id, '--fid', folderId, '--part', partId, '--out-file', destination], { json: false });
    },
    async sendReply({ to, subject, html, attachmentPath }) {
      const promises = require('node:fs/promises');
      const dir = await promises.mkdtemp(path.join(os.tmpdir(), 'claw-reply-'));
      let submitted = false;
      try {
        const file = path.join(dir, 'reply.html');
        await promises.writeFile(file, html, { mode: 0o600 });
        const args = ['compose', 'send', '--to', to, '--subject', subject, '--body-file', file, '--html'];
        if (attachmentPath) {
          // Electron can read virtual app.asar paths; the external mail-cli cannot.
          // Materialize attachments next to the body before starting the CLI.
          const attachment = path.join(dir, path.basename(attachmentPath) === 'reply.html' ? 'attachment.html' : path.basename(attachmentPath));
          const bytes = await promises.readFile(attachmentPath);
          await promises.writeFile(attachment, bytes, { mode: 0o600 });
          args.push('--attach', attachment);
        }
        submitted = true;
        return await run(args);
      } catch (error) {
        if (!submitted) error.delivery = 'not-sent';
        throw error;
      } finally { await promises.rm(dir, { recursive: true, force: true }); }
    },
  };
}
module.exports = { createClient, resolveCli, unwrap, redact };
