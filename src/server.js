import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createDatabase } from './db.js';
import {
  BUILTIN_NOUN_CATEGORIES,
  BUILTIN_VERB_CATEGORIES,
  BRAINSTORM_PROMPTS
} from './wordBank.js';
import {
  getStats as getStatelessStats,
  listCategories,
  searchWords,
  getPrompts,
  rollIdeaSeeds
} from './engine.js';
import { createKakeawaseMcpServer } from './mcp.js';
import { buildOpenApiSpec } from './openapi.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.resolve(__dirname, '..', 'public');

function pickRandom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function buildMergedWordBank(customWords) {
  const nounMap = new Map();
  for (const cat of BUILTIN_NOUN_CATEGORIES) {
    nounMap.set(cat.id, {
      id: cat.id,
      name: cat.name,
      words: cat.words.map((w) => ({ word: w, isCustom: false, id: null }))
    });
  }

  const verbMap = new Map();
  for (const cat of BUILTIN_VERB_CATEGORIES) {
    verbMap.set(cat.id, {
      id: cat.id,
      name: cat.name,
      words: cat.words.map((w) => ({ word: w, isCustom: false, id: null }))
    });
  }

  for (const cw of customWords) {
    const targetMap = cw.kind === 'verb' ? verbMap : nounMap;
    const catId = cw.categoryId || (cw.kind === 'verb' ? 'custom_verb' : 'custom_noun');
    const catName = cw.categoryName || (cw.kind === 'verb' ? 'カスタム動詞' : 'カスタム名詞');
    if (!targetMap.has(catId)) {
      targetMap.set(catId, { id: catId, name: catName, words: [] });
    }
    targetMap.get(catId).words.unshift({
      word: cw.word,
      isCustom: true,
      id: cw.id
    });
  }

  const nounCategories = [...nounMap.values()];
  const verbCategories = [...verbMap.values()];
  const nounCount = nounCategories.reduce((sum, c) => sum + c.words.length, 0);
  const verbCount = verbCategories.reduce((sum, c) => sum + c.words.length, 0);
  const twoWordCombinations = Math.floor((nounCount * (nounCount - 1)) / 2);
  const threePartCombinations = twoWordCombinations * verbCount;

  return {
    nounCategories,
    verbCategories,
    prompts: BRAINSTORM_PROMPTS,
    stats: {
      nounCategoryCount: nounCategories.length,
      verbCategoryCount: verbCategories.length,
      nounCount,
      verbCount,
      totalWords: nounCount + verbCount,
      customWordCount: customWords.length,
      twoWordCombinations,
      threePartCombinations
    }
  };
}

function csvEscape(val) {
  const str = String(val ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function getBaseUrl(req) {
  const proto = req.get('x-forwarded-proto') || req.protocol || 'http';
  const host = req.get('x-forwarded-host') || req.get('host') || 'localhost:3000';
  return `${proto}://${host}`;
}

function buildLlmsTxt(baseUrl) {
  const stats = getStatelessStats();
  return [
    '# かけあわせ Idea Maker — MCP & Stateless JSON API',
    '',
    `Stateless Japanese random word combination generator (${stats.nounCount} nouns in ${stats.nounCategoryCount} categories, ${stats.verbCount} verbs in ${stats.verbCategoryCount} categories). MCP & AI JSON endpoints are completely stateless and do not save to any database.`,
    '',
    '## Remote MCP Endpoint (Streamable HTTP, No DB)',
    `- URL: ${baseUrl}/mcp`,
    '- Tools: roll_idea_seeds, list_word_categories, search_words, get_brainstorm_prompts',
    '- Resources: kakeawase://stats, kakeawase://categories',
    '- Prompt: brainstorm_from_random_words',
    '',
    '## Stateless JSON REST Endpoints (No DB)',
    `- GET/POST ${baseUrl}/api/roll?mode=2words_verb&count=3&crossCategory=true`,
    `- GET ${baseUrl}/api/categories`,
    `- GET ${baseUrl}/api/ai/words?kind=noun&category=tech&limit=30`,
    `- GET ${baseUrl}/api/prompts?random=true&count=3`,
    `- GET ${baseUrl}/openapi.json`,
    `- GET ${baseUrl}/api/health`
  ].join('\n');
}

export async function createApp(options = {}) {
  const db = options.db || (await createDatabase(options.dbOptions));
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  // Open CORS for AI agents, MCP clients, and external JSON consumers
  app.use((req, res, next) => {
    const p = req.path;
    if (
      p === '/mcp' ||
      p === '/openapi.json' ||
      p === '/llms.txt' ||
      p === '/api/roll' ||
      p === '/api/categories' ||
      p === '/api/prompts' ||
      p === '/api/health' ||
      p.startsWith('/api/ai/')
    ) {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept, Mcp-Session-Id, Last-Event-ID');
      res.setHeader('Access-Control-Expose-Headers', 'Mcp-Session-Id');
      if (req.method === 'OPTIONS') {
        return res.status(204).end();
      }
    }
    next();
  });

  app.get('/api/health', async (_req, res) => {
    try {
      const [ideas, customWords] = await Promise.all([db.listIdeas(), db.listCustomWords()]);
      const bank = buildMergedWordBank(customWords);
      res.json({
        ok: true,
        driver: db.driver,
        ideaCount: ideas.length,
        mcpEndpoint: '/mcp',
        statelessJsonEndpoints: ['/api/roll', '/api/categories', '/api/ai/words', '/api/prompts', '/openapi.json', '/llms.txt'],
        wordStats: bank.stats
      });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  app.get('/api/words', async (_req, res) => {
    try {
      const customWords = await db.listCustomWords();
      res.json(buildMergedWordBank(customWords));
    } catch (err) {
      res.status(500).json({ error: '単語データの取得に失敗しました', detail: err.message });
    }
  });

  app.post('/api/words/roll', async (req, res) => {
    try {
      const {
        mode = '2words',
        nounCategories: selectedNounIds = [],
        verbCategories: selectedVerbIds = [],
        crossCategory = true,
        locked = {}
      } = req.body || {};

      const customWords = await db.listCustomWords();
      const bank = buildMergedWordBank(customWords);

      const allowedNounCats =
        Array.isArray(selectedNounIds) && selectedNounIds.length > 0
          ? bank.nounCategories.filter((c) => selectedNounIds.includes(c.id) && c.words.length > 0)
          : bank.nounCategories.filter((c) => c.words.length > 0);

      const effectiveNounCats = allowedNounCats.length > 0 ? allowedNounCats : bank.nounCategories;

      const flatNouns = effectiveNounCats.flatMap((c) =>
        c.words.map((w) => ({ word: w.word, categoryId: c.id, categoryName: c.name }))
      );

      if (flatNouns.length < 2) {
        return res.status(400).json({ error: '組み合わせを作るには2つ以上の名詞が必要です' });
      }

      // Pick word1 (or keep locked)
      let word1 = locked?.word1?.word ? locked.word1 : null;
      if (!word1) {
        const excludedWord = locked?.word2?.word || null;
        const excludedCat = crossCategory && effectiveNounCats.length > 1 ? locked?.word2?.categoryId : null;
        let pool = flatNouns.filter(
          (n) => n.word !== excludedWord && (!excludedCat || n.categoryId !== excludedCat)
        );
        if (pool.length === 0) pool = flatNouns.filter((n) => n.word !== excludedWord);
        word1 = pickRandom(pool);
      }

      // Pick word2 (or keep locked)
      let word2 = locked?.word2?.word ? locked.word2 : null;
      if (!word2) {
        let pool = flatNouns.filter((n) => n.word !== word1.word);
        if (crossCategory && effectiveNounCats.length > 1) {
          const crossPool = pool.filter((n) => n.categoryId !== word1.categoryId);
          if (crossPool.length > 0) pool = crossPool;
        }
        word2 = pickRandom(pool);
      }

      // Pick verb when in 2words_verb mode
      let verb = null;
      if (mode === '2words_verb') {
        if (locked?.verb?.word) {
          verb = locked.verb;
        } else {
          const allowedVerbCats =
            Array.isArray(selectedVerbIds) && selectedVerbIds.length > 0
              ? bank.verbCategories.filter((c) => selectedVerbIds.includes(c.id) && c.words.length > 0)
              : bank.verbCategories.filter((c) => c.words.length > 0);
          const effectiveVerbCats = allowedVerbCats.length > 0 ? allowedVerbCats : bank.verbCategories;
          const flatVerbs = effectiveVerbCats.flatMap((c) =>
            c.words.map((w) => ({ word: w.word, categoryId: c.id, categoryName: c.name }))
          );
          verb = pickRandom(flatVerbs);
        }
      }

      res.json({
        mode: mode === '2words_verb' ? '2words_verb' : '2words',
        word1,
        word2,
        verb,
        prompt: pickRandom(BRAINSTORM_PROMPTS)
      });
    } catch (err) {
      res.status(500).json({ error: '組み合わせの生成に失敗しました', detail: err.message });
    }
  });

  app.post('/api/words/custom', async (req, res) => {
    try {
      const kind = req.body?.kind === 'verb' ? 'verb' : 'noun';
      const word = String(req.body?.word || '').trim();
      if (!word) {
        return res.status(400).json({ error: '単語を入力してください' });
      }
      if (word.length > 40) {
        return res.status(400).json({ error: '単語は40文字以内で入力してください' });
      }

      const builtinList = kind === 'verb' ? BUILTIN_VERB_CATEGORIES : BUILTIN_NOUN_CATEGORIES;
      const existsInBuiltin = builtinList.some((c) => c.words.includes(word));
      if (existsInBuiltin) {
        return res.status(409).json({ error: `「${word}」はすでに内蔵辞書に登録されています` });
      }

      let categoryId = String(req.body?.categoryId || '').trim();
      let categoryName = String(req.body?.categoryName || '').trim();

      const matchedBuiltin = builtinList.find((c) => c.id === categoryId);
      if (matchedBuiltin) {
        categoryName = matchedBuiltin.name;
      } else if (categoryName) {
        categoryId = categoryId || `custom_${Buffer.from(categoryName).toString('hex').slice(0, 12)}`;
      } else {
        categoryId = kind === 'verb' ? 'custom_verb' : 'custom_noun';
        categoryName = kind === 'verb' ? 'カスタム動詞' : 'カスタム名詞';
      }

      const created = await db.addCustomWord({ kind, word, categoryId, categoryName });
      res.status(201).json(created);
    } catch (err) {
      if (err?.code === '23505' || String(err?.message).includes('UNIQUE')) {
        return res.status(409).json({ error: 'この単語はすでに登録されています' });
      }
      res.status(500).json({ error: '単語の追加に失敗しました', detail: err.message });
    }
  });

  app.delete('/api/words/custom/:id', async (req, res) => {
    try {
      const ok = await db.deleteCustomWord(req.params.id);
      if (!ok) return res.status(404).json({ error: '指定されたカスタム単語が見つかりません' });
      res.json({ deleted: true });
    } catch (err) {
      res.status(500).json({ error: '単語の削除に失敗しました', detail: err.message });
    }
  });

  app.get('/api/ideas', async (req, res) => {
    try {
      const [allIdeas, filtered] = await Promise.all([
        db.listIdeas(),
        db.listIdeas({
          q: req.query.q,
          status: req.query.status,
          mode: req.query.mode,
          favorite: req.query.favorite,
          tag: req.query.tag,
          category: req.query.category,
          sort: req.query.sort
        })
      ]);

      const tagCounts = new Map();
      const statusCounts = { spark: 0, warming: 0, build: 0, done: 0 };
      let favoriteCount = 0;

      for (const idea of allIdeas) {
        if (statusCounts[idea.status] !== undefined) statusCounts[idea.status] += 1;
        if (idea.isFavorite) favoriteCount += 1;
        for (const tag of idea.tags) {
          tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
        }
      }

      const tags = [...tagCounts.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([name, count]) => ({ name, count }));

      res.json({
        ideas: filtered,
        meta: {
          totalCount: allIdeas.length,
          filteredCount: filtered.length,
          favoriteCount,
          statusCounts,
          tags,
          driver: db.driver
        }
      });
    } catch (err) {
      res.status(500).json({ error: 'アイデア一覧の取得に失敗しました', detail: err.message });
    }
  });

  app.get('/api/ideas/export', async (req, res) => {
    try {
      const format = req.query.format === 'csv' ? 'csv' : 'json';
      const ideas = await db.listIdeas();

      if (format === 'csv') {
        const header = [
          'ID', 'モード', '単語1', '単語1カテゴリ', '単語2', '単語2カテゴリ',
          '動詞', '動詞カテゴリ', 'タイトル', '詳細メモ', 'タグ',
          'ステータス', 'ワクワク度', 'お気に入り', '作成日時', '更新日時'
        ];
        const lines = [header.map(csvEscape).join(',')];
        for (const i of ideas) {
          lines.push(
            [
              i.id,
              i.mode === '2words_verb' ? '2語＋動詞' : '2語',
              i.word1,
              i.word1Category,
              i.word2,
              i.word2Category,
              i.verb,
              i.verbCategory,
              i.title,
              i.description,
              i.tags.join(' '),
              i.status,
              i.rating,
              i.isFavorite ? '★' : '',
              i.createdAt,
              i.updatedAt
            ]
              .map(csvEscape)
              .join(',')
          );
        }
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', 'attachment; filename="kakeawase-ideas.csv"');
        return res.send(`\uFEFF${lines.join('\r\n')}`);
      }

      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="kakeawase-ideas.json"');
      return res.send(JSON.stringify({ exportedAt: new Date().toISOString(), ideas }, null, 2));
    } catch (err) {
      res.status(500).json({ error: 'エクスポートに失敗しました', detail: err.message });
    }
  });

  app.post('/api/ideas/import', async (req, res) => {
    try {
      const list = Array.isArray(req.body) ? req.body : req.body?.ideas;
      if (!Array.isArray(list)) {
        return res.status(400).json({ error: '有効なJSONデータ（ideas配列）を指定してください' });
      }

      let imported = 0;
      let skipped = 0;
      for (const item of list) {
        if (!item?.title || !item?.word1 || !item?.word2) {
          skipped += 1;
          continue;
        }
        if (item.id) {
          const exists = await db.getIdea(item.id);
          if (exists) {
            skipped += 1;
            continue;
          }
        }
        await db.createIdea(item);
        imported += 1;
      }

      res.json({ imported, skipped });
    } catch (err) {
      res.status(500).json({ error: 'インポートに失敗しました', detail: err.message });
    }
  });

  app.post('/api/ideas', async (req, res) => {
    try {
      const { word1, word2, title } = req.body || {};
      if (!String(word1 || '').trim() || !String(word2 || '').trim()) {
        return res.status(400).json({ error: '組み合わせの2つの単語が必要です' });
      }
      if (!String(title || '').trim()) {
        return res.status(400).json({ error: 'アイデアのタイトルを入力してください' });
      }

      const created = await db.createIdea(req.body);
      res.status(201).json(created);
    } catch (err) {
      res.status(500).json({ error: 'アイデアの保存に失敗しました', detail: err.message });
    }
  });

  app.patch('/api/ideas/:id', async (req, res) => {
    try {
      if (req.body?.title !== undefined && !String(req.body.title).trim()) {
        return res.status(400).json({ error: 'タイトルは空にできません' });
      }
      const updated = await db.updateIdea(req.params.id, req.body || {});
      if (!updated) return res.status(404).json({ error: 'アイデアが見つかりません' });
      res.json(updated);
    } catch (err) {
      res.status(500).json({ error: 'アイデアの更新に失敗しました', detail: err.message });
    }
  });

  app.delete('/api/ideas/:id', async (req, res) => {
    try {
      const ok = await db.deleteIdea(req.params.id);
      if (!ok) return res.status(404).json({ error: 'アイデアが見つかりません' });
      res.json({ deleted: true });
    } catch (err) {
      res.status(500).json({ error: 'アイデアの削除に失敗しました', detail: err.message });
    }
  });

  // ============================================================================
  // Stateless AI / MCP Endpoints (Zero DB reads/writes)
  // ============================================================================

  app.get('/llms.txt', (req, res) => {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.send(buildLlmsTxt(getBaseUrl(req)));
  });

  app.get('/openapi.json', (req, res) => {
    res.json(buildOpenApiSpec(getBaseUrl(req)));
  });

  const handleStatelessRollGet = (req, res) => {
    res.json(
      rollIdeaSeeds({
        mode: req.query.mode,
        count: req.query.count,
        crossCategory: req.query.crossCategory,
        nounCategories: req.query.nounCategories,
        verbCategories: req.query.verbCategories,
        lockedWord1: req.query.lockedWord1,
        lockedWord2: req.query.lockedWord2,
        lockedVerb: req.query.lockedVerb,
        includePrompt: req.query.includePrompt
      })
    );
  };

  const handleStatelessRollPost = (req, res) => {
    res.json(rollIdeaSeeds(req.body || {}));
  };

  app.get('/api/roll', handleStatelessRollGet);
  app.post('/api/roll', handleStatelessRollPost);
  app.get('/api/ai/roll', handleStatelessRollGet);
  app.post('/api/ai/roll', handleStatelessRollPost);

  const handleStatelessCategories = (req, res) => {
    const kind = ['all', 'noun', 'verb'].includes(req.query.kind) ? req.query.kind : 'all';
    res.json(listCategories({ kind }));
  };

  app.get('/api/categories', handleStatelessCategories);
  app.get('/api/ai/categories', handleStatelessCategories);

  app.get('/api/ai/words', (req, res) => {
    const kind = ['all', 'noun', 'verb'].includes(req.query.kind) ? req.query.kind : 'all';
    res.json(
      searchWords({
        kind,
        category: req.query.category,
        q: req.query.q,
        limit: req.query.limit,
        offset: req.query.offset
      })
    );
  });

  const handleStatelessPrompts = (req, res) => {
    res.json(
      getPrompts({
        random: req.query.random === 'true' || req.query.random === '1',
        count: req.query.count
      })
    );
  };

  app.get('/api/prompts', handleStatelessPrompts);
  app.get('/api/ai/prompts', handleStatelessPrompts);

  // Stateless Streamable HTTP MCP Endpoint (zero DB, zero session state)
  app.post('/mcp', async (req, res) => {
    const server = createKakeawaseMcpServer();
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true
    });

    res.on('close', () => {
      transport.close().catch(() => {});
      server.close().catch(() => {});
    });

    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (err) {
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: '2.0',
          error: { code: -32603, message: 'Internal server error', data: err.message },
          id: null
        });
      }
    }
  });

  app.get('/mcp', (_req, res) => {
    res.status(405).json({
      jsonrpc: '2.0',
      error: {
        code: -32000,
        message: 'Method not allowed. This stateless MCP server accepts POST /mcp requests.'
      },
      id: null
    });
  });

  app.delete('/mcp', (_req, res) => {
    res.status(405).json({
      jsonrpc: '2.0',
      error: {
        code: -32000,
        message: 'Method not allowed. Stateless MCP server has no persistent sessions to terminate.'
      },
      id: null
    });
  });

  app.use(express.static(PUBLIC_DIR));

  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
  });

  return { app, db };
}

// Start server when run directly
const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectRun) {
  const port = Number(process.env.PORT) || 3000;
  const host = '0.0.0.0';
  createApp()
    .then(({ app, db }) => {
      app.listen(port, host, () => {
        console.log(`かけあわせ アイデアメーカー起動: http://${host}:${port} (DB: ${db.driver})`);
      });
    })
    .catch((err) => {
      console.error('Failed to start server:', err);
      process.exit(1);
    });
}
