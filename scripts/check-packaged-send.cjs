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
      const { createClient } = require(path.join(app.getAppPath(), 'electron/cli.cjs'));
      const { renderTemplate } = require(path.join(app.getAppPath(), 'electron/reply-template.cjs'));
      let bodyPath;
      let attached = false;
      const client = createClient({ cliPath: stub, profile: '' }, (_file, args, _options, callback) => {
        bodyPath = args[args.indexOf('--body-file') + 1];
        attached = args.includes('--attach');
        const script = `process.noAsar=true;const fs=require('node:fs');const [body]=process.argv.slice(1);const html=fs.readFileSync(body,'utf8');console.log(JSON.stringify({success:true,data:{html:html.includes('你的邮件已收到，我会尽快回复。'),external:!body.includes('app.asar')}}));`;
        // This child has ordinary Node filesystem access, just like the native mail-cli.
        execFile(process.execPath, ['-e', script, bodyPath], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, encoding: 'utf8' }, callback);
      });
      const data = await client.sendReply({ to: 'nobody@example.invalid', subject: 'Offline regression check', html: renderTemplate() });
      return { packaged: app.isPackaged, attached, ...data, cleaned: !fs.existsSync(bodyPath) };
    }, stub);
    assert.equal(result.packaged, true);
    assert.equal(result.attached, false);
    assert.equal(result.external, true);
    assert.equal(result.html, true);
    assert.equal(result.cleaned, true);
    console.log('Packaged send regression passed: external process reads rendered HTML outside app.asar; temporary files cleaned; no mail sent.');
  } finally {
    if (app) await app.close();
    await fs.rm(dir, { recursive: true, force: true });
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
