const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const vendorFiles = ['vendor/qrcode-generator-2.0.4.js', 'vendor/qrcode-generator-LICENSE.txt'];

function isStaticAsset(name) {
  return /^[a-z][a-z0-9-]*\.(html|css|js|svg)$/.test(name) ||
    /^(questions|quotes)\.json$/.test(name) ||
    /^question-sets\/(listening|reading|writing|speaking)-[1-3]\.json$/.test(name) ||
    vendorFiles.includes(name);
}

function staticAssetPath(name) {
  if (!isStaticAsset(name)) return null;
  const file = path.join(root, name);
  if (!fs.existsSync(file) || !fs.lstatSync(file).isFile()) return null;
  return fs.realpathSync(file) === file ? file : null;
}

function stageStaticSite() {
  const os = require('node:os');
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'linguapath-static-'));
  const names = [
    ...fs.readdirSync(root),
    ...fs.readdirSync(path.join(root, 'question-sets')).map(name => 'question-sets/' + name),
    ...vendorFiles,
  ];
  for (const name of names) {
    const source = staticAssetPath(name);
    if (!source) continue;
    const destination = path.join(directory, name);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.copyFileSync(source, destination);
  }
  console.log(directory);
}

if (require.main === module) stageStaticSite();
module.exports = { staticAssetPath };
