import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/server.js';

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
    assert.ok(health.wordStats.nounCategoryCount >= 30, 'Should have at least 30 noun categories');
    assert.ok(health.wordStats.verbCategoryCount >= 10, 'Should have at least 10 verb categories');
    assert.ok(health.wordStats.nounCount >= 1200, 'Should have 1200+ nouns');
    assert.ok(health.wordStats.verbCount >= 250, 'Should have 250+ verbs');
    console.log(
      `PASS: Health & WordBank (${health.wordStats.nounCategoryCount} noun cats / ${health.wordStats.nounCount} nouns, ${health.wordStats.verbCategoryCount} verb cats / ${health.wordStats.verbCount} verbs)`
    );

    // 2. Roll 2 words with crossCategory=true
    for (let i = 0; i < 15; i++) {
      const roll = await fetch(`${baseUrl}/api/words/roll`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: '2words', crossCategory: true })
      }).then((r) => r.json());
      assert.ok(roll.word1.word && roll.word2.word);
      assert.notEqual(roll.word1.word, roll.word2.word);
      assert.notEqual(roll.word1.categoryId, roll.word2.categoryId);
      assert.equal(roll.verb, null);
    }
    console.log('PASS: 2-word cross-category rolling');

    // 3. Roll 2 words + verb with lock
    const lockedWord1 = { word: '銭湯', categoryId: 'city', categoryName: '街・建築・場所' };
    const rollVerb = await fetch(`${baseUrl}/api/words/roll`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: '2words_verb',
        crossCategory: true,
        locked: { word1: lockedWord1 }
      })
    }).then((r) => r.json());
    assert.equal(rollVerb.word1.word, '銭湯');
    assert.ok(rollVerb.word2.word);
    assert.ok(rollVerb.verb.word);
    console.log('PASS: 2-word + verb rolling with slot lock');

    // 4. Add and delete custom word
    const customRes = await fetch(`${baseUrl}/api/words/custom`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'noun', word: 'テスト専用ガジェット', categoryId: 'tech' })
    });
    assert.equal(customRes.status, 201);
    const customWord = await customRes.json();
    assert.equal(customWord.word, 'テスト専用ガジェット');

    const delWordRes = await fetch(`${baseUrl}/api/words/custom/${customWord.id}`, { method: 'DELETE' });
    assert.equal(delWordRes.status, 200);
    console.log('PASS: Custom word create & delete');

    // 5. Idea CRUD, search, export CSV/JSON, import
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
    assert.equal(created.tags.length, 3);
    assert.equal(created.isFavorite, true);

    const listRes = await fetch(`${baseUrl}/api/ideas?q=湯けむり&favorite=true`).then((r) => r.json());
    assert.equal(listRes.ideas.length, 1);
    assert.equal(listRes.ideas[0].id, created.id);

    const patchRes = await fetch(`${baseUrl}/api/ideas/${created.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'build', rating: 4 })
    }).then((r) => r.json());
    assert.equal(patchRes.status, 'build');
    assert.equal(patchRes.rating, 4);

    const csvText = await fetch(`${baseUrl}/api/ideas/export?format=csv`).then((r) => r.text());
    assert.ok(csvText.includes('湯けむり音声交換ステーション'));

    const delRes = await fetch(`${baseUrl}/api/ideas/${created.id}`, { method: 'DELETE' });
    assert.equal(delRes.status, 200);

    const afterDel = await fetch(`${baseUrl}/api/ideas`).then((r) => r.json());
    assert.equal(afterDel.meta.totalCount, 0);
    console.log('PASS: Idea CRUD, search, CSV export & delete');

    console.log('\nALL TESTS PASSED!');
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
