// Builds the Rust addon and copies it to native/minimal_native.node
// Usage: npm run build:native   (needs Rust: https://rustup.rs)
const { spawnSync } = require('child_process');
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '..', 'native');
const r = spawnSync('cargo', ['build', '--release'], { cwd: dir, stdio: 'inherit', shell: process.platform === 'win32' });
if (r.status !== 0) {
  console.error('\nRust build failed or cargo not found. The browser still works: it falls back to the JS version.');
  process.exit(r.status || 1);
}
const lib = { win32: 'minimal_native.dll', darwin: 'libminimal_native.dylib' }[process.platform] || 'libminimal_native.so';
fs.copyFileSync(path.join(dir, 'target', 'release', lib), path.join(dir, 'minimal_native.node'));
console.log('✔ native/minimal_native.node ready');
