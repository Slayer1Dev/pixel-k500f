// Servidor local só para testar. Uso: node serve.js  ->  http://localhost:5181
const http = require('http');
const fs = require('fs');
const path = require('path');
const files = { '/': 'index.html', '/core.js': 'core.js', '/app.js': 'app.js', '/style.css': 'style.css' };

http.createServer((req, res) => {
  const name = files[req.url.split('?')[0]];
  if (!name) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': ({ js: 'text/javascript', css: 'text/css', html: 'text/html' })[name.split('.').pop()] + '; charset=utf-8' });
  res.end(fs.readFileSync(path.join(__dirname, name)));
}).listen(5181, '127.0.0.1');
