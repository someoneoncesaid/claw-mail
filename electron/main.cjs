const { app, BrowserWindow, ipcMain, dialog, nativeTheme } = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');
const { createClient, redact } = require('./cli.cjs');
const { createDemo } = require('./demo.cjs');
const { AutoReply } = require('./auto-reply.cjs');
const { renderTemplate } = require('./reply-template.cjs');
if (process.env.CLAW_MAIL_DATA_DIR && path.isAbsolute(process.env.CLAW_MAIL_DATA_DIR)) app.setPath('userData', process.env.CLAW_MAIL_DATA_DIR);
const hasInstanceLock = app.requestSingleInstanceLock();
if (!hasInstanceLock) app.quit();
let win;
let settings = { mode: 'demo', cliPath: '', profile: '' };
const demo = createDemo();
const details = new Map();
let connectionRevision = 0;
let autoReply;
const settingsPath = () => path.join(app.getPath('userData'), 'connection.json');
const client = () => settings.mode === 'demo' ? demo : createClient({ ...settings });
const appIconPath = path.join(__dirname, '../assets/icon.png');
function text(value, name, max = 500, optional = false) {
  if (typeof value !== 'string' || value.length > max || (!optional && (!value.trim() || value.startsWith('-'))) || /[\0\r\n]/.test(value)) throw new Error(`${name}无效。`);
  return value;
}
function identity(payload) {
  if (!payload || typeof payload !== 'object') throw new Error('请求无效。');
  const id = text(payload.id, '邮件 ID');
  if (id.includes(',')) throw new Error('每次只能操作一封邮件。');
  return { id, folderId: text(payload.folderId, '文件夹 ID') };
}
function handle(channel, fn) {
  ipcMain.handle(channel, async (event, payload) => {
    if (!win || event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame) return { ok: false, error: '请求来源无效。' };
    try { return { ok: true, data: await fn(payload) }; }
    catch (error) { return { ok: false, error: redact(error.message || '操作失败，请重试。') }; }
  });
}
function registerHandlers() {
  handle('connection:get', () => settings);
  handle('connection:pick', async () => {
    const picked = await dialog.showOpenDialog(win, { title: '选择 mail-cli 可执行文件', properties: ['openFile'] });
    return picked.canceled ? null : picked.filePaths[0];
  });
  handle('connection:save', async payload => {
    if (!payload || !['demo', 'live'].includes(payload.mode)) throw new Error('连接模式无效。');
    const next = { mode: payload.mode, profile: text(payload.profile, 'Profile', 128, true).trim(), cliPath: text(payload.cliPath, 'CLI 路径', 4096, true).trim() };
    if (next.profile.startsWith('-')) throw new Error('Profile 不能以 - 开头。');
    if (next.cliPath && !path.isAbsolute(next.cliPath)) throw new Error('CLI 路径必须是绝对路径。');
    // Verify access before saving, so a failed connection preserves the previous account.
    const folders = await (next.mode === 'demo' ? demo : createClient(next)).folders();
    await autoReply.stop();
    await fs.mkdir(app.getPath('userData'), { recursive: true });
    const temp = `${settingsPath()}.tmp`;
    await fs.writeFile(temp, JSON.stringify(next), { mode: 0o600 });
    await fs.rename(temp, settingsPath());
    settings = next;
    ++connectionRevision;
    details.clear();
    return { settings, folders };
  });
  handle('folders:list', () => client().folders());
  handle('auto-reply:get', () => autoReply.status());
  handle('auto-reply:save', payload => autoReply.configure(payload));
  handle('auto-reply:stop', () => autoReply.stop());
  handle('auto-reply:check', () => autoReply.checkNow());
  handle('auto-reply:preview', payload => {
    if (!payload || typeof payload.subject !== 'string' || payload.subject.length > 200 || typeof payload.body !== 'string' || payload.body.length > 10000 || typeof payload.template !== 'string' || payload.template.length > 20000) throw new Error('模板内容无效。');
    return renderTemplate({ subject: payload.subject, body: payload.body, template: payload.template });
  });
  handle('auto-reply:demo', async () => {
    if (settings.mode !== 'demo') throw new Error('模拟来信仅在演示邮箱中可用。');
    if (!autoReply.status().running) throw new Error('请先在演示邮箱中开启并保存自动回复。');
    demo.inject(autoReply.status().config.selfEmail);
    return autoReply.tick();
  });
  handle('messages:list', payload => {
    if (!payload) throw new Error('请求无效。');
    const folderId = text(payload.folderId, '文件夹 ID');
    const keyword = text(payload.keyword ?? '', '搜索词', 300, true).trim();
    if (keyword.startsWith('-')) throw new Error('搜索词不能以 - 开头。');
    if (!Number.isInteger(payload.offset) || payload.offset < 0 || payload.offset > 1000000) throw new Error('分页位置无效。');
    return client().messages({ folderId, keyword, offset: payload.offset, unread: payload.unread === true, limit: 30 });
  });
  handle('message:get', async payload => {
    const request = identity(payload);
    const revision = connectionRevision;
    const result = await client().detail(request);
    if (revision !== connectionRevision) throw new Error('邮箱连接已切换，请重新打开邮件。');
    details.set(`${revision}:${request.folderId}:${request.id}`, result);
    if (details.size > 100) details.delete(details.keys().next().value);
    return result;
  });
  handle('message:mark', async payload => {
    const request = identity(payload);
    if (typeof payload.read !== 'boolean') throw new Error('已读状态无效。');
    await client().mark({ ...request, read: payload.read });
    return true;
  });
  handle('attachment:save', async payload => {
    const request = identity(payload);
    const partId = text(payload.partId, '附件 ID');
    if (settings.mode === 'demo') throw new Error('演示模式没有可下载的附件。');
    const detail = details.get(`${connectionRevision}:${request.folderId}:${request.id}`);
    const attachment = detail?.attachments.find(a => a.id === partId);
    if (!attachment) throw new Error('请重新打开邮件后下载附件。');
    const downloadClient = client();
    const picked = await dialog.showSaveDialog(win, { title: '保存附件', defaultPath: path.join(app.getPath('downloads'), path.basename(attachment.name.replace(/\\/g, '/'))) });
    if (picked.canceled || !picked.filePath) return false;
    await downloadClient.download({ ...request, partId, destination: picked.filePath });
    return true;
  });
}
function createWindow() {
  win = new BrowserWindow({ width: 1440, height: 940, minWidth: 1000, minHeight: 680, title: 'Claw Mail', icon: appIconPath, backgroundColor: nativeTheme.shouldUseDarkColors ? '#1f1f1f' : '#f7f8f5', titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 22, y: 22 }, webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true, webviewTag: false } });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', event => event.preventDefault());
  win.webContents.session.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  win.webContents.session.setPermissionCheckHandler(() => false);
  win.webContents.on('will-attach-webview', event => event.preventDefault());
  win.loadFile(
    path.join(__dirname, '../renderer/dist/index.html'),
    process.env.CLAW_MAIL_TEST === '1' ? { query: { test: '1' } } : undefined,
  );
  win.on('closed', () => { win = null; });
}
if (hasInstanceLock) app.whenReady().then(async () => {
  if (process.platform === 'darwin') app.dock.setIcon(appIconPath);
  try {
    const saved = JSON.parse(await fs.readFile(settingsPath(), 'utf8'));
    if (['demo', 'live'].includes(saved.mode) && typeof saved.profile === 'string' && typeof saved.cliPath === 'string') settings = { mode: saved.mode, profile: saved.profile, cliPath: saved.cliPath };
  } catch { /* first launch uses demo mode */ }
  autoReply = new AutoReply({ file: path.join(app.getPath('userData'), 'auto-reply.json'), getConnection: () => ({ ...settings }), getClient: client });
  await autoReply.initialize();
  // Email content must never make network requests, including tracking pixels.
  const session = require('electron').session.defaultSession;
  session.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (_details, callback) => callback({ cancel: true }));
  registerHandlers();
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('before-quit', () => autoReply?.dispose());
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } });
