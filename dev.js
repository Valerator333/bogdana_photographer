// Локальний перегляд: node dev.js → http://localhost:8080 (перезбирає сайт при змінах)
const http = require('http'), fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const ROOT = __dirname, DIST = path.join(ROOT, 'dist');
const rebuild = () => { try { execFileSync('node', ['build.js'], { cwd: ROOT, stdio: 'inherit' }); } catch (e) { /* помилку вже видно */ } };
rebuild();
let t; for (const d of ['content', 'src', 'static', 'build.js']) {
  try { fs.watch(path.join(ROOT, d), { recursive: true }, () => { clearTimeout(t); t = setTimeout(rebuild, 150); }); } catch (e) { /* ignore */ }
}
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.xml': 'application/xml', '.txt': 'text/plain', '.yml': 'text/yaml' };
http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  let f = path.join(DIST, p);
  if (!f.startsWith(DIST)) { res.writeHead(403); return res.end(); }
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
  if (!fs.existsSync(f)) { res.writeHead(404, { 'Content-Type': types['.html'] }); return res.end(fs.readFileSync(path.join(DIST, '404.html'))); }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
}).listen(8080, () => console.log('→ http://localhost:8080  (адмінка: /admin/, локально через npx decap-server)'));
