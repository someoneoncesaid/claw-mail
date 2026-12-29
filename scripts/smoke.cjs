const { _electron: electron } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

async function main() {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'claw-mail-ui-'));
  const errors = [], warnings = [];
  let app;
  try {
    app = await electron.launch({
      args: [path.join(__dirname, '..')],
      executablePath: process.env.CLAW_ELECTRON_EXECUTABLE || require('electron'),
      env: { ...process.env, CLAW_MAIL_DATA_DIR: dataDir, CLAW_MAIL_TEST: '1' },
      timeout: 30000,
    });
    const page = await app.firstWindow();
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') warnings.push(m.text()); });

    await page.locator('.mail-item').first().waitFor();
    await page.locator('iframe[title="邮件 HTML 正文"]').waitFor();
    assert.equal(await page.locator('.mail-item').count(), 7);
    assert.equal(await page.getByRole('heading', { name: '欢迎来到你的新收件箱' }).textContent(), '欢迎来到你的新收件箱');

    const security = await app.evaluate(({ BrowserWindow }) => {
      const prefs = BrowserWindow.getAllWindows()[0].webContents.getLastWebPreferences();
      return { sandbox: prefs.sandbox, nodeIntegration: prefs.nodeIntegration, contextIsolation: prefs.contextIsolation };
    });
    assert.deepEqual(security, { sandbox: true, nodeIntegration: false, contextIsolation: true });
    assert.equal(await page.evaluate(() => typeof window.require), 'undefined');
    assert.equal(await page.locator('iframe[title="邮件 HTML 正文"]').getAttribute('sandbox'), '');

    const mailFrame = page.frameLocator('iframe[title="邮件 HTML 正文"]');
    await mailFrame.locator('h1').waitFor();
    const style = await mailFrame.locator('body').evaluate(el => getComputedStyle(el).fontSize);
    assert.equal(style, '13px', 'email stylesheet must apply inside the sandbox');
    await page.screenshot({ path: path.join(__dirname, '../preview.png') });

    await page.getByRole('radio', { name: '纯文本', exact: true }).click();
    assert.match(await page.locator('.text-body').textContent(), /邮件，也可以轻一点/);

    await page.getByRole('radio', { name: '未读', exact: true }).click();
    await page.waitForFunction(() => document.querySelectorAll('.mail-item').length === 3);
    await page.getByRole('button', { name: '标为已读' }).click();
    await page.waitForFunction(() => document.querySelectorAll('.mail-item').length === 2);
    assert.match(await page.locator('[data-theme-part="page-header"]').innerText(), /2 封未读/);

    await page.getByRole('radio', { name: '全部', exact: true }).click();
    await page.waitForFunction(() => document.querySelectorAll('.mail-item').length === 7);

    const search = page.getByRole('searchbox', { name: '搜索当前文件夹' });
    await search.fill('设计');
    await search.press('Enter');
    await page.waitForFunction(() => document.querySelectorAll('.mail-item').length === 1);
    assert.match(await page.locator('.mail-subject').textContent(), /设计/);

    await search.fill('不存在的搜索结果');
    await search.press('Enter');
    await page.getByText('没有找到匹配的邮件', { exact: true }).waitFor();

    await page.getByRole('button', { name: /^已发送/ }).click();
    await page.getByRole('heading', { name: '很高兴认识你' }).last().waitFor();
    await page.getByRole('button', { name: '草稿箱', exact: true }).click();
    await page.getByText('这里暂时没有邮件', { exact: true }).waitFor();

    await page.getByRole('button', { name: '邮箱连接设置', exact: true }).click();
    const settings = page.getByRole('dialog', { name: '邮箱连接' });
    await settings.waitFor();
    await page.getByLabel(/mail-cli 路径/).fill('/nonexistent/mail-cli');
    await settings.getByRole('button', { name: '连接邮箱', exact: true }).click();
    await page.locator('.form-error').waitFor();
    assert.match(await page.locator('.form-error').textContent(), /找不到指定/);
    assert.equal((await page.evaluate(() => window.clawMail.getConnection())).mode, 'demo');
    await page.getByRole('button', { name: '关闭连接设置' }).click();

    const invalid = await page.evaluate(async () => { try { await window.clawMail.mark({ id: 'a,b', folderId: '1', read: true }); return 'accepted'; } catch (e) { return e.message; } });
    assert.match(invalid, /每次只能/);
    await page.getByRole('button', { name: /^自动回复/ }).click();
    const autoDialog = page.getByRole('dialog', { name: '自动回复' });
    await autoDialog.waitFor();
    const previewFrame = page.frameLocator('iframe[title="自动回复模板预览"]');
    await previewFrame.getByText('你的邮件已收到，我会尽快回复。', { exact: true }).waitFor();
    assert.equal(await previewFrame.locator('img').count(), 0);
    const templateField = autoDialog.getByLabel('邮件 HTML 模板');
    assert.match(await templateField.inputValue(), /\{\{body\}\}/);
    const originalTemplate = await templateField.inputValue();
    await templateField.fill('<section><h1>{{subject}}</h1>{{body}}</section>');
    await previewFrame.getByRole('heading', { name: '已收到你的邮件' }).waitFor();
    await templateField.fill(originalTemplate);
    const autoSwitch = page.getByRole('switch', { name: /开启自动回复/ });
    assert.equal(await autoSwitch.isChecked(), false);
    await autoSwitch.check();
    await autoDialog.getByRole('button', { name: '保存并开启', exact: true }).click();
    await page.waitForFunction(() => /已开启/.test(document.querySelector('.sidebar-footer').textContent));
    await autoDialog.getByRole('button', { name: '立即检查', exact: true }).click();
    await page.waitForFunction(() => /检查 \d+ 封，已回复 0 封.*启用前 \d+ 封/.test(document.querySelector('.auto-history-heading').textContent));
    assert.equal((await page.evaluate(() => window.clawMail.getAutoReply())).logs.length, 0, 'old messages must not get replies');
    await autoDialog.getByRole('button', { name: '模拟一封新来信', exact: true }).click();
    await page.getByText('演示已回复', { exact: true }).waitFor();
    let auto = await page.evaluate(() => window.clawMail.getAutoReply());
    assert.equal(auto.logs[0].status, 'sent');
    assert.equal(auto.demo, true);
    await autoDialog.getByRole('button', { name: '模拟一封新来信', exact: true }).click();
    await page.getByText('已跳过', { exact: true }).waitFor();
    auto = await page.evaluate(() => window.clawMail.getAutoReply());
    assert.equal(auto.logs.filter(l => l.status === 'sent').length, 1, 'sender cooldown must block repeated messages');
    await page.screenshot({ path: path.join(__dirname, '../preview-auto-reply.png') });
    await autoDialog.getByRole('button', { name: '立即关闭', exact: true }).click();
    await page.waitForFunction(() => /关闭/.test(document.querySelector('.sidebar-footer').textContent));
    assert.equal((await page.evaluate(() => window.clawMail.getAutoReply())).running, false);
    await page.getByRole('button', { name: '关闭自动回复设置' }).click();
    await page.getByRole('button', { name: /^已发送/ }).click();
    await page.getByRole('heading', { name: /\[自动回复\]/ }).waitFor();
    await page.frameLocator('iframe[title="邮件 HTML 正文"]').getByText('你的邮件已收到，我会尽快回复。', { exact: true }).waitFor();
    await page.getByRole('button', { name: /^收件箱/ }).click();
    await page.locator('.mail-item').filter({ hasText: 'onerror' }).click();
    const attackHeading = page.getByRole('heading', { name: '<img src=x onerror=alert(1)>' });
    await attackHeading.waitFor();
    assert.equal(await page.locator('.reader-subject img').count(), 0);
    const attackFrame = page.frameLocator('iframe[title="邮件 HTML 正文"]');
    await attackFrame.getByText('safe body').waitFor();
    const unsafe = await attackFrame.locator('body').evaluate(el => ({ scripts: el.querySelectorAll('script,iframe,form,input,img,a[href]').length, body: el.textContent }));
    assert.equal(unsafe.scripts, 0);
    assert.equal(await page.evaluate(() => window.__pwned), undefined);
    const snapshot = await page.evaluate(() => window.__clawAgent.snapshot());
    const visible = snapshot.filter(entry => !entry.offPage);
    assert.ok(visible.length > 0, 'agent snapshot should list components');
    for (const entry of visible) assert.ok(entry.label, `${entry.component} ${entry.ref} has no name`);
    const labels = visible.map(entry => entry.label);
    for (const label of ['刷新邮件', '邮箱连接设置', '搜索当前文件夹', '筛选邮件']) {
      assert.ok(labels.some(value => value.includes(label)), `${label} is missing from the snapshot`);
    }
    const acted = await page.evaluate(() => window.__clawAgent.act({ steps: [{ ref: '搜索当前文件夹', action: 'setValue', args: ['Mia'] }] }));
    assert.ok(acted.ok, acted.error?.message);
    assert.equal(await search.inputValue(), 'Mia');

    if (process.argv.includes('--live')) {
      await page.getByRole('button', { name: '邮箱连接设置', exact: true }).click();
      await page.getByLabel(/mail-cli 路径/).fill('');
      await page.getByRole('dialog', { name: '邮箱连接' }).getByRole('button', { name: '连接邮箱', exact: true }).click();
      await page.getByRole('dialog', { name: '邮箱连接' }).waitFor({ state: 'hidden', timeout: 40000 });
      await page.locator('.reader-subject').waitFor({ timeout: 40000 });
      assert.equal((await page.evaluate(() => window.clawMail.getConnection())).mode, 'live');
      const count = await page.locator('.mail-item').count();
      assert.ok(count > 0, 'live inbox should contain the previously verified mail');
      await page.locator('.reader-subject').waitFor({ timeout: 40000 });
      assert.equal(await page.locator('.reader-empty-wrap').count(), 0);
      console.log(`Live read-only check passed: ${count} messages; message body rendered. No mark/send/move calls made in live mode.`);
    }

    const layout = await page.evaluate(() => ({ body: document.body.scrollWidth, viewport: innerWidth }));
    assert.ok(layout.body <= layout.viewport, 'window must not overflow horizontally');
    assert.deepEqual(errors, []);
    const cspErrors = warnings.filter(w => /Content Security Policy|Refused to|violat.*directive/i.test(w));
    assert.deepEqual(cspErrors, [], 'no CSP errors while rendering safe mail');
    console.log('Electron UI checks passed: mail reader, auto-reply template preview and customization, demo send, history, cooldown, stop, IPC validation, HTML isolation, agent bridge.');
  } finally {
    if (app) await app.close();
    await fs.rm(dataDir, { recursive: true, force: true });
  }
}
main().catch(e => { console.error(e); process.exitCode = 1; });
