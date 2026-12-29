const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { DEFAULT_SUBJECT, DEFAULT_BODY, DEFAULT_TEMPLATE, renderTemplate } = require('./reply-template.cjs');
const { redact } = require('./cli.cjs');
const DAY = 24 * 60 * 60 * 1000;
const defaults = () => ({ enabled: false, selfEmail: '', folderId: '1', intervalSeconds: 60, subject: DEFAULT_SUBJECT, body: DEFAULT_BODY, template: DEFAULT_TEMPLATE });
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
const accountKey = settings => hash(JSON.stringify([settings.mode, settings.cliPath, settings.profile]));
function recoverMissingQrFailures(data) {
  let changed = false;
  for (const log of data.logs) {
    // Only this explicit, pre-delivery error from the previous packaged version qualifies.
    if (log.status !== 'uncertain' || !/FILE_NOT_FOUND/.test(log.reason || '') || !/attachment not found:[^\r\n]*app\.asar[\\/]+assets[\\/]+someone-once-said-qr\.jpg/i.test(log.reason || '')) continue;
    const recipient = mailbox(log.to);
    const key = hash(`${log.account}:${recipient}`);
    const reservedAt = data.cooldowns[key];
    let released = false;
    if (recipient && Number.isFinite(reservedAt) && reservedAt <= log.at && log.at - reservedAt < 1000) {
      delete data.cooldowns[key]; released = true;
    }
    log.status = 'failed';
    log.reason = `旧版本二维码附件路径错误，邮件未发出；路径已修复${released ? '，已解除此回复地址的冷却' : ''}。原邮件不会自动重发，请发送新的测试来信。`;
    changed = true;
  }
  return changed;
}
const emailPattern = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$/i;
function mailbox(value) {
  if (typeof value !== 'string' || /[\r\n\0]/.test(value)) return '';
  const angles = [...value.matchAll(/<([^<>]+)>/g)];
  const result = (angles.length === 1 ? angles[0][1] : value).trim().toLowerCase();
  if (angles.length > 1 || !emailPattern.test(result)) return '';
  // Reject multiple From/Reply-To mailboxes, including a bare address preceding <...>.
  if (angles.length && /@/.test(value.replace(angles[0][0], ''))) return '';
  return result;
}
function headers(raw) {
  const map = new Map();
  for (const line of raw.replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/)) {
    const colon = line.indexOf(':');
    if (colon > 0) { const key = line.slice(0, colon).toLowerCase(); const value = line.slice(colon + 1).trim(); map.set(key, map.has(key) ? `${map.get(key)}, ${value}` : value); }
  }
  return map;
}
function eligibility(message, config) {
  const from = mailbox(message.from);
  if (!from) return { reason: '发件人不是单一有效地址' };
  if (!message.headerRaw) return { reason: '缺少邮件头，无法判断自动邮件' };
  const h = headers(message.headerRaw);
  if (!h.has('from')) return { reason: '缺少 From 邮件头' };
  const headerFrom = h.has('from') ? mailbox(h.get('from')) : from;
  if (headerFrom !== from) return { reason: '发件人信息不一致' };
  const recipient = h.has('reply-to') ? mailbox(h.get('reply-to')) : from;
  if (!recipient) return { reason: 'Reply-To 不是单一有效地址' };
  if ([from, recipient].includes(config.selfEmail.toLowerCase())) return { reason: '自己的邮件' };
  if (h.get('return-path') === '<>') return { reason: '退信或空回邮地址' };
  if ([from, recipient].some(v => /^(?:no[._-]?reply|do[._-]?not[._-]?reply|mailer-daemon|postmaster|bounce(?:s)?)(?:[+._-]|@)/i.test(v))) return { reason: '系统或免回复地址' };
  if (h.has('auto-submitted') && h.get('auto-submitted').toLowerCase() !== 'no') return { reason: '自动生成的邮件' };
  if (h.has('list-id') || h.has('list-unsubscribe') || /\b(?:bulk|list|junk)\b/i.test(h.get('precedence') || '') || h.has('x-auto-response-suppress')) return { reason: '订阅或批量邮件' };
  if (/(?:自动回[复信]|自动答复|auto[ -]?reply|auto[ -]?response|out of office|undeliver|delivery status|退信)/i.test(message.subject)) return { reason: '自动回复或退信主题' };
  const recipients = `${message.to || ''},${message.cc || ''}`.match(/[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@(?:[a-z0-9-]+\.)+[a-z]{2,63}/gi) || [];
  if (!recipients.some(v => v.toLowerCase() === config.selfEmail)) return { reason: '不是直接发送给当前邮箱的邮件' };
  return { recipient, from };
}
function validateConfig(value) {
  if (!value || typeof value.enabled !== 'boolean') throw new Error('自动回复开关无效。');
  const selfEmail = mailbox(value.selfEmail);
  if (!selfEmail && (value.enabled || value.selfEmail !== '')) throw new Error('请填写当前邮箱的完整地址。');
  if (typeof value.folderId !== 'string' || !value.folderId || value.folderId.length > 500 || /^[\s-]/.test(value.folderId) || /[\0\r\n]/.test(value.folderId)) throw new Error('收件文件夹无效。');
  if (![30, 60, 120, 300].includes(value.intervalSeconds)) throw new Error('检查间隔无效。');
  if (typeof value.subject !== 'string' || !value.subject.trim() || value.subject.length > 200 || /[\0\r\n]/.test(value.subject)) throw new Error('请填写 200 字以内的单行回复主题。');
  if (typeof value.body !== 'string' || !value.body.trim() || value.body.length > 10000 || /\0/.test(value.body)) throw new Error('请填写 10000 字以内的回复正文。');
  const template = value.template === undefined ? DEFAULT_TEMPLATE : value.template;
  if (typeof template !== 'string' || !template.trim() || template.length > 20000 || /\0/.test(template)) throw new Error('请填写 20000 字以内的回复模板。');
  if (!/\{\{\s*body\s*\}\}/i.test(template)) throw new Error('回复模板必须包含 {{body}} 占位符。');
  return { enabled: value.enabled, selfEmail, folderId: value.folderId, intervalSeconds: value.intervalSeconds, subject: value.subject.trim(), body: value.body, template };
}
class AutoReply {
  constructor({ file, getConnection, getClient, now = Date.now, schedule = true }) {
    Object.assign(this, { file, getConnection, getClient, now, schedule });
    this.data = { config: defaults(), account: '', startedAt: 0, attempts: {}, cooldowns: {}, logs: [] };
    this.generation = 0; this.active = null; this.timer = null; this.lastError = ''; this.lastCheckedAt = null; this.lastRun = null; this.changing = false;
  }
  async persist() {
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    const temp = `${this.file}.tmp`;
    await fs.writeFile(temp, JSON.stringify(this.data), { mode: 0o600 });
    await fs.rename(temp, this.file);
  }
  async initialize() {
    try {
      const data = JSON.parse(await fs.readFile(this.file, 'utf8'));
      data.config = validateConfig(data.config);
      if (!data.attempts || !data.cooldowns || !Array.isArray(data.logs) || !Number.isFinite(data.startedAt)) throw new Error('invalid state');
      this.data = data;
      for (const attempt of Object.values(this.data.attempts)) if (attempt.status === 'sending') attempt.status = 'uncertain';
      for (const log of this.data.logs) if (log.status === 'sending') { log.status = 'uncertain'; log.reason = '上次发送过程被中断，请核对已发送文件夹；不会自动重试'; }
      if (recoverMissingQrFailures(this.data)) await this.persist();
    } catch (e) {
      if (e.code !== 'ENOENT') { this.lastError = '自动回复记录无法读取，已停止。请检查配置文件后重启应用。'; this.storageBroken = true; }
    }
    if (this.data.account !== accountKey(this.getConnection())) this.data.config.enabled = false;
    this.arm();
  }
  status() {
    const matched = this.data.account === accountKey(this.getConnection());
    const config = matched ? this.data.config : { ...defaults(), selfEmail: this.getConnection().mode === 'demo' ? 'you@claw.163.com' : '' };
    return { config, running: matched && config.enabled && !this.storageBroken, busy: !!this.active, lastCheckedAt: this.lastCheckedAt, lastRun: this.lastRun, lastError: this.lastError, startedAt: matched ? this.data.startedAt : null, logs: this.data.logs.filter(l => l.account === accountKey(this.getConnection())).slice(-60).reverse(), demo: this.getConnection().mode === 'demo' };
  }
  arm() {
    clearInterval(this.timer);
    if (!this.schedule || !this.status().running) return;
    this.timer = setInterval(() => { this.tick().catch(() => {}); }, this.data.config.intervalSeconds * 1000);
    this.timer.unref?.();
  }
  async configure(value) {
    if (this.storageBroken) throw new Error(this.lastError);
    if (this.changing) throw new Error('正在更新自动回复设置，请稍后重试。');
    const config = validateConfig(value);
    this.changing = true;
    try {
      const folders = await this.getClient().folders();
      if (!folders.some(f => f.id === config.folderId && /^(?:收件箱|inbox)$/i.test(f.name))) throw new Error('自动回复仅支持收件箱。');
      ++this.generation; clearInterval(this.timer);
      if (this.active) await this.active;
      const account = accountKey(this.getConnection());
      const resetStart = !this.data.config.enabled || this.data.account !== account;
      const previous = this.data;
      this.data = { ...this.data, config, account, startedAt: resetStart ? this.now() : this.data.startedAt };
      try { await this.persist(); }
      catch (e) { this.data = previous; this.data.config.enabled = false; throw e; }
      this.lastError = ''; this.lastRun = null; this.arm();
      return this.status();
    } finally { this.changing = false; }
  }
  async stop() {
    if (this.changing) throw new Error('正在更新自动回复设置，请稍后重试。');
    this.changing = true;
    try {
      ++this.generation; clearInterval(this.timer);
      if (this.active) await this.active;
      this.data.config.enabled = false;
      await this.persist();
      return this.status();
    } finally { this.changing = false; }
  }
  log(entry) {
    this.data.logs.push({ ...entry, at: this.now(), account: this.data.account });
    this.data.logs = this.data.logs.slice(-200);
  }
  retryRecord(key, attempt, summary, account) {
    if (!attempt || !['failed', 'uncertain'].includes(attempt.status)) return null;
    return [...this.data.logs].reverse().find(log => log.account === account && log.status === 'failed'
      && (log.failureKind === 'preparation' || /^(?:旧版本二维码附件路径错误，邮件未发出|发送前准备失败，未发出邮件)/.test(log.reason || ''))
      && (attempt.attemptId ? log.attemptKey === key && log.attemptId === attempt.attemptId : log.at === attempt.at && log.subject === summary.subject && (!log.attemptKey || log.attemptKey === key))) || null;
  }
  async checkNow() {
    // A manual click during a scheduled check must still perform its retry pass.
    if (this.active) await this.active;
    return this.tick({ retryFailed: true });
  }
  tick({ retryFailed = false } = {}) {
    if (this.active) return this.active;
    if (!this.status().running || this.changing) return Promise.resolve(this.status());
    const generation = this.generation;
    const config = { ...this.data.config }, account = this.data.account, client = this.getClient();
    const alive = () => generation === this.generation && this.data.config.enabled;
    this.active = (async () => {
      try {
        this.lastError = ''; let sent = 0;
        const counts = this.lastRun = { scanned: 0, sent: 0, failed: 0, skipped: 0, duplicate: 0, beforeEnable: 0, invalidDate: 0, retried: 0 };
        for (let offset = 0; offset < 500 && alive(); offset += 50) {
          const page = await client.messages({ folderId: config.folderId, offset, limit: 50 });
          if (!alive()) break;
          for (const summary of page.items) {
            if (!alive() || sent >= 10) break;
            counts.scanned++;
            const timestamp = Date.parse(summary.date);
            // Missing or ambiguous dates cannot establish that a message arrived after enabling.
            if (!Number.isFinite(timestamp) || timestamp > this.now() + 300000) { counts.invalidDate++; continue; }
            if (timestamp < this.data.startedAt) { counts.beforeEnable++; continue; }
            const key = hash(`${account}:${config.folderId}:${summary.id}`);
            const previous = this.data.attempts[key];
            const retry = retryFailed ? this.retryRecord(key, previous, summary, account) : null;
            if (previous && !retry) { counts.duplicate++; continue; }
            const message = await client.detail({ id: summary.id, folderId: config.folderId });
            if (!alive()) break;
            const detailTime = Date.parse(message.date);
            const result = !Number.isFinite(detailTime) || detailTime < this.data.startedAt || detailTime > this.now() + 300000 ? { reason: '无法确认是启用后收到的邮件' } : eligibility(message, config);
            if (retry && (!result.recipient || mailbox(retry.to) !== result.recipient)) { counts.skipped++; continue; }
            const cooldownKey = hash(`${account}:${result.from || ''}`);
            const recipientKey = hash(`${account}:${result.recipient || ''}`);
            if (!result.reason && [cooldownKey, recipientKey].some(k => this.data.cooldowns[k] && this.now() - this.data.cooldowns[k] < DAY)) result.reason = '该发件人或回复地址在 24 小时内已处理';
            if (result.reason) {
              counts.skipped++;
              this.data.attempts[key] = { status: 'skipped', at: this.now() };
              this.log({ status: 'skipped', to: result.recipient || mailbox(message.from), subject: message.subject, reason: result.reason });
              await this.persist(); continue;
            }
            // Persist BEFORE sending. An ambiguous timeout or crash must never trigger automatic resend.
            const attemptId = crypto.randomUUID();
            this.data.attempts[key] = { status: 'sending', at: this.now(), attemptId };
            this.data.cooldowns[cooldownKey] = this.now(); this.data.cooldowns[recipientKey] = this.now();
            const log = { status: 'sending', to: result.recipient, subject: message.subject, attemptKey: key, attemptId, messageId: summary.id, folderId: config.folderId, reason: '正在发送；如应用中断，请人工核对已发送文件夹' };
            this.log(log);
            await this.persist();
            if (!alive()) { if (previous) this.data.attempts[key] = previous; else delete this.data.attempts[key]; delete this.data.cooldowns[cooldownKey]; delete this.data.cooldowns[recipientKey]; this.data.logs.pop(); await this.persist(); break; }
            sent++;
            if (retry) counts.retried++;
            try {
              await client.sendReply({ to: result.recipient, subject: `[自动回复] ${config.subject}`, html: renderTemplate(config) });
              this.data.attempts[key].status = 'sent';
              counts.sent++;
              Object.assign(this.data.logs[this.data.logs.length - 1], { status: 'sent', reason: this.getConnection().mode === 'demo' ? '演示回复，未发送真实邮件' : '发送成功' });
            } catch (e) {
              counts.failed++;
              const notSent = e.delivery === 'not-sent';
              if (notSent) { delete this.data.cooldowns[cooldownKey]; delete this.data.cooldowns[recipientKey]; }
              this.data.attempts[key].status = notSent ? 'failed' : 'uncertain';
              Object.assign(this.data.logs[this.data.logs.length - 1], { status: notSent ? 'failed' : 'uncertain', failureKind: notSent ? 'preparation' : 'uncertain', reason: notSent ? `发送前准备失败，未发出邮件：${redact(e.message)}；已解除冷却，此封不会自动重试` : `${redact(e.message)}；请核对已发送文件夹，不会自动重试` });
            }
            await this.persist();
          }
          if (sent >= 10 || !page.hasMore || page.items.every(m => Number.isFinite(Date.parse(m.date)) && Date.parse(m.date) < this.data.startedAt)) break;
        }
        this.lastCheckedAt = this.now();
      } catch (e) { this.lastError = redact(e.message); }
      finally { this.active = null; }
      return this.status();
    })();
    return this.active;
  }
  dispose() { ++this.generation; clearInterval(this.timer); }
}
module.exports = { AutoReply, defaults, validateConfig, eligibility, mailbox, accountKey, recoverMissingQrFailures };
