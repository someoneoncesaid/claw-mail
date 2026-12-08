// Check the real packaged adapter with a separate OS process, without sending mail.
const { _electron } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
async function main() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'claw-packaged-send-'));
  const stub = path.join(dir, 'mail-cli');
  await fs.writeFile(stub, '#!/bin/sh\nexit 1\n', { mode: 0o700 });
  let app;
  try {
    app = await _electron.launch({ executablePath: process.env.CLAW_ELECTRON_EXECUTABLE || path.resolve('release/mac-arm64/Claw Mail.app/Contents/MacOS/Claw Mail'), args: [], env: { ...process.env, CLAW_MAIL_DATA_DIR: dir } });
    await app.firstWindow();
    const result = await app.evaluate(async ({ app }, stub) => {
      const require = process.getBuiltinModule('node:module').createRequire(`${app.getAppPath()}/package.json`);
      const path = require('node:path');
      const fs = require('node:fs');
      const { execFile } = require('node:child_process');
      const crypto = require('node:crypto');
      const { createClient } = require(path.join(app.getAppPath(), 'electron/cli.cjs'));
      const { QR_PATH, renderTemplate } = require(path.join(app.getAppPath(), 'electron/reply-template.cjs'));
      let stagedPath, bodyPath;
      const client = createClient({ cliPath: stub, profile: '' }, (_file, args, _options, callback) => {
        stagedPath = args[args.indexOf('--attach') + 1];
        bodyPath = args[args.indexOf('--body-file') + 1];
        const script = `process.noAsar=true;const fs=require('node:fs'),crypto=require('node:crypto');const [attachment,body]=process.argv.slice(1);const bytes=fs.readFileSync(attachment);const html=fs.readFileSync(body,'utf8');console.log(JSON.stringify({success:true,data:{bytes:bytes.length,sha256:crypto.createHash('sha256').update(bytes).digest('hex'),html:html.includes('Someone Once Said'),external:!attachment.includes('app.asar')}}));`;
        // This child has ordinary Node filesystem access, just like the native mail-cli.
        execFile(process.execPath, ['-e', script, stagedPath, bodyPath], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, encoding: 'utf8' }, callback);
      });
      const data = await client.sendReply({ to: 'nobody@example.invalid', subject: 'Offline regression check', html: renderTemplate(), attachmentPath: QR_PATH });
      return { packaged: app.isPackaged, sourceInAsar: QR_PATH.includes('app.asar/'), expected: crypto.createHash('sha256').update(fs.readFileSync(QR_PATH)).digest('hex'), ...data, cleaned: !fs.existsSync(stagedPath) && !fs.existsSync(bodyPath) };
    }, stub);
    assert.equal(result.packaged, true);
    assert.equal(result.sourceInAsar, true);
    assert.equal(result.external, true);
    assert.equal(result.html, true);
    assert.equal(result.cleaned, true);
    assert.ok(result.bytes > 1000);
    assert.equal(result.sha256, result.expected);
    console.log('Packaged send regression passed: external process reads byte-identical QR and HTML outside app.asar; temporary files cleaned; no mail sent.');
  } finally {
    if (app) await app.close();
    await fs.rm(dir, { recursive: true, force: true });
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
