// Render the source SVG with Electron, then create native icon containers.
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { _electron } = require('playwright');
const run = promisify(execFile);
async function main() {
  if (process.platform !== 'darwin') throw new Error('ICNS generation requires macOS sips and iconutil.');
  const assets = path.resolve(__dirname, '../assets');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'claw-icons-'));
  let app;
  try {
    const entry = path.join(dir, 'render.cjs');
    const svg = path.join(assets, 'icon.svg');
    await fs.writeFile(entry, `const {app,BrowserWindow}=require('electron');app.whenReady().then(()=>{const w=new BrowserWindow({width:1024,height:1024,useContentSize:true,frame:false,transparent:true,show:false,webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true}});w.loadFile(${JSON.stringify(svg)});});`);
    app = await _electron.launch({ args: [entry], executablePath: require('electron') });
    const page = await app.firstWindow();
    await page.locator('svg').waitFor({ state: 'attached' });
    await page.screenshot({ path: path.join(assets, 'icon.png'), omitBackground: true, scale: 'css' });
    await app.close(); app = null;
    const iconset = path.join(dir, 'ClawMail.iconset');
    await fs.mkdir(iconset);
    for (const base of [16, 32, 128, 256, 512]) {
      for (const density of [1, 2]) {
        const size = String(base * density);
        await run('/usr/bin/sips', ['-z', size, size, path.join(assets, 'icon.png'), '--out', path.join(iconset, `icon_${base}x${base}${density === 2 ? '@2x' : ''}.png`)]);
      }
    }
    await run('/usr/bin/iconutil', ['-c', 'icns', iconset, '-o', path.join(assets, 'icon.icns')]);
    // Modern Windows ICO files support PNG payloads at each resolution.
    const sizes = [16, 32, 48, 64, 128, 256], images = [];
    for (const size of sizes) {
      const png = path.join(dir, `windows-${size}.png`);
      await run('/usr/bin/sips', ['-z', String(size), String(size), path.join(assets, 'icon.png'), '--out', png]);
      images.push(await fs.readFile(png));
    }
    const header = Buffer.alloc(6 + sizes.length * 16);
    header.writeUInt16LE(1, 2); header.writeUInt16LE(sizes.length, 4);
    let offset = header.length;
    sizes.forEach((size, i) => {
      const at = 6 + 16 * i;
      header[at] = size === 256 ? 0 : size; header[at + 1] = header[at];
      header.writeUInt16LE(1, at + 4); header.writeUInt16LE(32, at + 6);
      header.writeUInt32LE(images[i].length, at + 8); header.writeUInt32LE(offset, at + 12);
      offset += images[i].length;
    });
    await fs.writeFile(path.join(assets, 'icon.ico'), Buffer.concat([header, ...images]));
    console.log('Generated assets/icon.png (1024px), icon.icns and icon.ico from icon.svg.');
  } finally { if (app) await app.close(); await fs.rm(dir, { recursive: true, force: true }); }
}
main().catch(e => { console.error(e); process.exitCode = 1; });
