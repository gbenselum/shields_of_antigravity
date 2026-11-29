import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(__dirname, 'dist');
fs.mkdirSync(outDir, { recursive: true });

function readDataUri(relPath, mime) {
  const full = path.join(__dirname, '..', 'assets', relPath);
  return fs.existsSync(full) ? `data:${mime};base64,${fs.readFileSync(full).toString('base64')}` : '';
}

function readSvg(relPath) {
  const full = path.join(__dirname, '..', 'assets', relPath);
  return fs.existsSync(full) ? fs.readFileSync(full, 'utf-8').trim() : '';
}

const iconDataUri = readDataUri('artifacts-icon.jpg', 'image/jpeg');
const wrenchDataUri = readDataUri('wrench.png', 'image/png');

const result = await esbuild.build({
  entryPoints: [path.join(__dirname, 'src', 'main.ts')],
  bundle: true,
  minify: true,
  format: 'esm',
  target: ['es2022'],
  define: {
    __GAUNTLET_ICON__: JSON.stringify(iconDataUri),
    __WRENCH_ICON__: JSON.stringify(wrenchDataUri),
    __SHIELD_LOGO__: JSON.stringify(readSvg('logo.svg')),
    __FORGEJO_LOGO__: JSON.stringify(readSvg('forgejo-logo.svg')),
    __FORGEJO_ACTIONS_ICON__: JSON.stringify(readSvg('forgejo-actions.svg')),
    __PR_ICON__: JSON.stringify(readSvg('icon-pr.svg')),
    __ISSUE_ICON__: JSON.stringify(readSvg('icon-issue.svg')),
    __BELL_ICON__: JSON.stringify(readSvg('icon-bell.svg')),
  },
  write: false,
});

const jsCode = result.outputFiles[0].text.replaceAll('</script>', '<\\/script>');
const template = fs.readFileSync(path.join(__dirname, 'src', 'template.html'), 'utf-8');
const html = template.replace('<!--__INLINE_SCRIPT__-->', () => `<script type="module">\n${jsCode}\n</script>`);

const outPath = path.join(outDir, 'app.html');
fs.writeFileSync(outPath, html, 'utf-8');
console.log(`Built ${outPath} (${(Buffer.byteLength(html) / 1024).toFixed(1)} KiB)`);
