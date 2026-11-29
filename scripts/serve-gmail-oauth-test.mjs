import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const pagePath = fileURLToPath(
  new URL('../dev/gmail-oauth-test.html', import.meta.url)
);
const page = await readFile(pagePath);

createServer((request, response) => {
  if (request.method !== 'GET' || request.url !== '/') {
    response.writeHead(404);
    response.end();
    return;
  }

  response.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  response.end(page);
}).listen(3000, 'localhost', () => {
  console.log('Google source OAuth test page: http://localhost:3000');
});
