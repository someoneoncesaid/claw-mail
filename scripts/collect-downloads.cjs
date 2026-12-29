// Copy built installers into docs/downloads with stable filenames for the Pages site.
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const releaseDir = path.join(root, 'release');
const outDir = path.join(root, 'docs', 'downloads');

function repoSlug() {
  if (process.env.GITHUB_REPOSITORY) return process.env.GITHUB_REPOSITORY;
  try {
    const url = execFileSync('git', ['remote', 'get-url', 'origin'], { cwd: root, encoding: 'utf8' }).trim();
    const match = url.match(/github\.com[:/]([^/]+\/[^/]+?)(?:\.git)?$/);
    if (match) return match[1];
  } catch { /* no remote yet */ }
  return '';
}

const targets = [
  { key: 'mac-arm64', dest: 'claw-mail-mac-arm64.dmg', candidates: [`Claw-Mail-${pkg.version}-mac-arm64.dmg`] },
  { key: 'mac-x64', dest: 'claw-mail-mac-x64.dmg', candidates: [`Claw-Mail-${pkg.version}-mac-x64.dmg`] },
  { key: 'win-x64', dest: 'claw-mail-win-x64.exe', candidates: [`Claw-Mail-${pkg.version}-win-x64.exe`] },
  { key: 'linux-x64', dest: 'claw-mail-linux-x86_64.AppImage', candidates: [`Claw-Mail-${pkg.version}-linux-x86_64.AppImage`, `Claw-Mail-${pkg.version}-linux-x64.AppImage`] },
];

function sha256(file) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    fs.createReadStream(file).on('error', reject).on('data', chunk => hash.update(chunk)).on('end', () => resolve(hash.digest('hex')));
  });
}

async function main() {
  await fsp.mkdir(outDir, { recursive: true });
  for (const entry of await fsp.readdir(outDir)) {
    if (entry === 'manifest.json' || targetPending(entry)) await fsp.rm(path.join(outDir, entry), { force: true });
  }
  const slug = repoSlug();
  const files = [];
  for (const target of targets) {
    const sourceName = target.candidates.find(name => fs.existsSync(path.join(releaseDir, name)));
    if (!sourceName) throw new Error(`缺少安装包 ${target.candidates.join(' 或 ')}，请先运行 npm run dist。`);
    const source = path.join(releaseDir, sourceName);
    const dest = path.join(outDir, target.dest);
    await fsp.copyFile(source, dest);
    const stat = await fsp.stat(dest);
    files.push({
      key: target.key,
      name: target.dest,
      source: sourceName,
      size: stat.size,
      sha256: await sha256(dest),
      url: slug ? `https://github.com/${slug}/releases/download/v${pkg.version}/${sourceName}` : '',
    });
    console.log(`copied ${sourceName} -> docs/downloads/${target.dest} (${(stat.size / 1024 / 1024).toFixed(1)} MB)`);
  }
  await fsp.writeFile(path.join(outDir, 'manifest.json'), JSON.stringify({ version: pkg.version, files }, null, 2) + '\n');
}

function targetPending(entry) {
  return entry.startsWith('claw-mail-');
}

main().catch(error => { console.error(error.message || error); process.exitCode = 1; });
