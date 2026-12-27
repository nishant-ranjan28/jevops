import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import { after, before, test } from 'node:test';
import { backtest } from '../src/lib/github/backtest';

let github: Server;
const calls: string[] = [];

before(async () => {
  for (const name of ['OPENROUTER_API_KEY', 'GROQ_API_KEY', 'OLLAMA_MODEL']) delete process.env[name];
  github = createServer((req, res) => {
    calls.push(`${req.method} ${req.url}`);
    const url = req.url ?? '';
    const body = url.includes('state=closed')
      ? [{ number: 2, merged_at: null }, { number: 3, merged_at: '2026-01-01T00:00:00Z' }]
      : url.includes('/files')
        ? [{ filename: 'db/migrations/1.sql', status: 'added' }]
        : { number: 3, title: 'Drop a column', body: 'Cannot be rolled back.' };
    res.writeHead(url.includes('/contents/') ? 404 : 200);
    res.end(JSON.stringify(body));
  });
  await new Promise<void>((resolve) => github.listen(0, '127.0.0.1', resolve));
  process.env.GITHUB_API_URL = `http://127.0.0.1:${(github.address() as { port: number }).port}`;
});

after(() => {
  delete process.env.GITHUB_API_URL;
  github.close();
});

test('only merged pull requests are reviewed, and nothing is written', async () => {
  process.env.JEVOPS_POST_PR_COMMENTS = '1';
  const report = await backtest('acme/payments', 5, () => {});
  assert.match(report, /\| #3 \| .+ \(mock\) \|/);
  assert.doesNotMatch(report, /#2 /);
  assert.ok(calls.every((c) => c.startsWith('GET ')));
});

test('bad arguments are rejected before any request', async () => {
  await assert.rejects(backtest('nope', 5, () => {}), /owner\/name/);
  await assert.rejects(backtest('a/b', 500, () => {}), /1 to 50/);
});
