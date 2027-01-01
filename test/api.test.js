import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { createApp } from '../src/server.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function runTests() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'idea-maker-test-'));
  const sqlitePath = path.join(tmpDir, 'test.db');
  const { app, db } = await createApp({ dbOptions: { databaseUrl: '', sqlitePath } });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Health check
    const health = await fetch(`${baseUrl}/api/health`).then((r) => r.json());
    assert.equal(health.ok, true);
    assert.equal(health.mcpEndpoint, '/mcp');
    assert.ok(health.wordStats.nounCategoryCount >= 30);
    assert.ok(health.wordStats.verbCategoryCount >= 10);
    assert.ok(health.wordStats.nounCount >= 1200);
    assert.ok(health.wordStats.verbCount >= 250);
    console.log(
      `PASS: Health & WordBank (${health.wordStats.nounCategoryCount} noun cats / ${health.wordStats.nounCount} nouns, ${health.wordStats.verbCategoryCount} verb cats / ${health.wordStats.verbCount} verbs)`
    );

    // 2. Web UI roll & lock
    for (let i = 0; i < 10; i++) {
      const roll = await fetch(`${baseUrl}/api/words/roll`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: '2words', crossCategory: true })
      }).then((r) => r.json());
      assert.notEqual(roll.word1.word, roll.word2.word);
      assert.notEqual(roll.word1.categoryId, roll.word2.categoryId);
      assert.equal(roll.verb, null);
    }

    const lockedWord1 = { word: '銭湯', categoryId: 'city', categoryName: '街・建築・場所' };
    const rollVerb = await fetch(`${baseUrl}/api/words/roll`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: '2words_verb', crossCategory: true, locked: { word1: lockedWord1 } })
    }).then((r) => r.json());
    assert.equal(rollVerb.word1.word, '銭湯');
    assert.ok(rollVerb.verb.word);
    console.log('PASS: Web UI rolling & slot lock');

    // 3. Custom words & Idea CRUD
    const customRes = await fetch(`${baseUrl}/api/words/custom`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'noun', word: 'テスト専用ガジェット', categoryId: 'tech' })
    });
    assert.equal(customRes.status, 201);
    const customWord = await customRes.json();
    assert.equal((await fetch(`${baseUrl}/api/words/custom/${customWord.id}`, { method: 'DELETE' })).status, 200);

    const createRes = await fetch(`${baseUrl}/api/ideas`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: '2words_verb',
        word1: '銭湯',
        word1Category: '街・建築・場所',
        word2: 'ポッドキャスト',
        word2Category: 'メディア・SNS・通信',
        verb: '交換する',
        verbCategory: 'つなぐ・組み合わせる',
        title: '湯けむり音声交換ステーション',
        description: '番台で1分の音声メモを録音して次の入浴客へ届ける仕組み',
        tags: '音声, 地域, コミュニティ',
        status: 'warming',
        rating: 5,
        isFavorite: true
      })
    });
    assert.equal(createRes.status, 201);
    const created = await createRes.json();
    assert.equal((await fetch(`${baseUrl}/api/ideas?q=湯けむり&favorite=true`).then((r) => r.json())).ideas.length, 1);
    assert.equal((await fetch(`${baseUrl}/api/ideas/${created.id}`, { method: 'DELETE' })).status, 200);
    console.log('PASS: Custom word & Idea DB CRUD');

    // 4. Stateless AI JSON API, OpenAPI 3.1, and llms.txt (zero DB writes)
    const aiRollGet = await fetch(`${baseUrl}/api/roll?mode=2words_verb&count=5&crossCategory=true`).then((r) =>
      r.json()
    );
    assert.equal(aiRollGet.seeds.length, 5);
    assert.ok(aiRollGet.seeds[0].verb.word);

    const aiRollPost = await fetch(`${baseUrl}/api/ai/roll`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: '2words', count: 3, lockedWord1: 'AI', includePrompt: false })
    }).then((r) => r.json());
    assert.equal(aiRollPost.seeds.length, 3);
    assert.equal(aiRollPost.seeds[0].word1.word, 'AI');
    assert.equal(aiRollPost.seeds[0].prompt, undefined);

    const cats = await fetch(`${baseUrl}/api/categories`).then((r) => r.json());
    assert.equal(cats.nounCategories.length, 30);
    assert.equal(cats.verbCategories.length, 10);

    const aiWords = await fetch(`${baseUrl}/api/ai/words?kind=noun&category=tech&limit=10`).then((r) => r.json());
    assert.equal(aiWords.words.length, 10);

    const openapi = await fetch(`${baseUrl}/openapi.json`).then((r) => r.json());
    assert.equal(openapi.openapi, '3.1.0');
    assert.ok(openapi.paths['/api/roll']);
    assert.ok(openapi.paths['/api/ai/words']);

    const llmsTxt = await fetch(`${baseUrl}/llms.txt`).then((r) => r.text());
    assert.ok(llmsTxt.includes('/mcp'));
    console.log('PASS: Stateless JSON API, OpenAPI 3.1, and llms.txt');

    // 5. Real MCP Streamable HTTP Client on POST /mcp
    const httpClient = new Client({ name: 'test-http-client', version: '1.0.0' });
    const httpTransport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`));
    await httpClient.connect(httpTransport);

    const tools = await httpClient.listTools();
    assert.deepEqual(
      tools.tools.map((t) => t.name).sort(),
      ['get_brainstorm_prompts', 'list_word_categories', 'roll_idea_seeds', 'search_words']
    );

    const rollResult = await httpClient.callTool({
      name: 'roll_idea_seeds',
      arguments: { mode: '2words_verb', count: 3, crossCategory: true, lockedWord1: '銭湯' }
    });
    const parsedRoll = JSON.parse(rollResult.content[0].text);
    assert.equal(parsedRoll.seeds.length, 3);
    assert.equal(parsedRoll.seeds[0].word1.word, '銭湯');

    const statsRes = await httpClient.readResource({ uri: 'kakeawase://stats' });
    assert.equal(JSON.parse(statsRes.contents[0].text).storage, 'none');

    const promptRes = await httpClient.getPrompt({
      name: 'brainstorm_from_random_words',
      arguments: { mode: '2words_verb', theme: 'AIアプリ' }
    });
    assert.ok(promptRes.messages[0].content.text.includes('AIアプリ'));
    await httpClient.close();
    console.log('PASS: MCP Streamable HTTP (/mcp)');

    // 6. Real MCP stdio Client
    const stdioClient = new Client({ name: 'test-stdio-client', version: '1.0.0' });
    const stdioTransport = new StdioClientTransport({
      command: process.execPath,
      args: [path.resolve(__dirname, '..', 'src', 'stdio.js')]
    });
    await stdioClient.connect(stdioTransport);
    const stdioRoll = await stdioClient.callTool({
      name: 'roll_idea_seeds',
      arguments: { mode: '2words', count: 2 }
    });
    assert.equal(JSON.parse(stdioRoll.content[0].text).seeds.length, 2);
    await stdioClient.close();
    console.log('PASS: MCP stdio transport');

    // Confirm stateless AI/MCP calls wrote nothing to DB
    const dbAfter = await fetch(`${baseUrl}/api/ideas`).then((r) => r.json());
    assert.equal(dbAfter.meta.totalCount, 0);
    console.log('PASS: Confirmed MCP/AI JSON endpoints perform zero DB writes');

    console.log('\nALL UNIFIED TESTS PASSED!');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
