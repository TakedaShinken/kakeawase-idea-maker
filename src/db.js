import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Pool } from 'pg';

const VALID_MODES = new Set(['2words', '2words_verb']);
const VALID_STATUSES = new Set(['spark', 'warming', 'build', 'done']);

function normalizeTags(tags) {
  if (Array.isArray(tags)) {
    return [...new Set(tags.map((t) => String(t).trim()).filter(Boolean))].slice(0, 12);
  }
  if (typeof tags === 'string') {
    return [...new Set(tags.split(/[,、\s]+/).map((t) => t.trim()).filter(Boolean))].slice(0, 12);
  }
  return [];
}

function parseTags(raw) {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function normalizeIdeaRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    mode: row.mode,
    word1: row.word1,
    word1Category: row.word1_category || '',
    word2: row.word2,
    word2Category: row.word2_category || '',
    verb: row.verb || '',
    verbCategory: row.verb_category || '',
    title: row.title,
    description: row.description || '',
    tags: parseTags(row.tags),
    status: VALID_STATUSES.has(row.status) ? row.status : 'spark',
    rating: Number(row.rating) || 3,
    isFavorite: Boolean(row.is_favorite),
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function normalizeCustomWordRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    kind: row.kind,
    word: row.word,
    categoryId: row.category_id,
    categoryName: row.category_name,
    createdAt: row.created_at
  };
}

function applyIdeaFilters(ideas, filters = {}) {
  let result = [...ideas];

  if (filters.status && VALID_STATUSES.has(filters.status)) {
    result = result.filter((i) => i.status === filters.status);
  }
  if (filters.mode && VALID_MODES.has(filters.mode)) {
    result = result.filter((i) => i.mode === filters.mode);
  }
  if (filters.favorite === true || filters.favorite === 'true' || filters.favorite === '1') {
    result = result.filter((i) => i.isFavorite);
  }
  if (filters.tag) {
    const tagLower = String(filters.tag).trim().toLowerCase();
    result = result.filter((i) => i.tags.some((t) => t.toLowerCase() === tagLower));
  }
  if (filters.category) {
    const cat = String(filters.category).trim();
    result = result.filter(
      (i) => i.word1Category === cat || i.word2Category === cat || i.verbCategory === cat
    );
  }
  if (filters.q) {
    const q = String(filters.q).trim().toLowerCase();
    if (q) {
      result = result.filter((i) => {
        const haystack = [
          i.title,
          i.description,
          i.word1,
          i.word1Category,
          i.word2,
          i.word2Category,
          i.verb,
          i.verbCategory,
          ...i.tags
        ]
          .join(' ')
          .toLowerCase();
        return haystack.includes(q);
      });
    }
  }

  const sort = filters.sort || 'newest';
  if (sort === 'oldest') {
    result.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  } else if (sort === 'rating') {
    result.sort((a, b) => b.rating - a.rating || b.createdAt.localeCompare(a.createdAt));
  } else if (sort === 'updated') {
    result.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } else {
    result.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  return result;
}

class PostgresAdapter {
  constructor(databaseUrl) {
    const needsSsl =
      process.env.DATABASE_SSL === 'true' ||
      (process.env.DATABASE_SSL !== 'false' &&
        (databaseUrl.includes('.render.com') || databaseUrl.includes('sslmode=require')));

    this.pool = new Pool({
      connectionString: databaseUrl,
      ssl: needsSsl ? { rejectUnauthorized: false } : false
    });
    this.driver = 'postgres';
  }

  async init() {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS ideas (
        id TEXT PRIMARY KEY,
        mode TEXT NOT NULL,
        word1 TEXT NOT NULL,
        word1_category TEXT NOT NULL DEFAULT '',
        word2 TEXT NOT NULL,
        word2_category TEXT NOT NULL DEFAULT '',
        verb TEXT NOT NULL DEFAULT '',
        verb_category TEXT NOT NULL DEFAULT '',
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        tags TEXT NOT NULL DEFAULT '[]',
        status TEXT NOT NULL DEFAULT 'spark',
        rating INTEGER NOT NULL DEFAULT 3,
        is_favorite BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);

    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS custom_words (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL,
        word TEXT NOT NULL,
        category_id TEXT NOT NULL,
        category_name TEXT NOT NULL,
        created_at TEXT NOT NULL,
        UNIQUE(kind, word)
      );
    `);
  }

  async listIdeas(filters = {}) {
    const { rows } = await this.pool.query('SELECT * FROM ideas ORDER BY created_at DESC');
    return applyIdeaFilters(rows.map(normalizeIdeaRow), filters);
  }

  async getIdea(id) {
    const { rows } = await this.pool.query('SELECT * FROM ideas WHERE id = $1', [id]);
    return normalizeIdeaRow(rows[0]);
  }

  async createIdea(payload) {
    const now = new Date().toISOString();
    const id = payload.id || crypto.randomUUID();
    const tags = normalizeTags(payload.tags);
    const mode = VALID_MODES.has(payload.mode) ? payload.mode : payload.verb ? '2words_verb' : '2words';
    const status = VALID_STATUSES.has(payload.status) ? payload.status : 'spark';
    const rating = Math.min(5, Math.max(1, Number(payload.rating) || 3));
    const isFavorite = Boolean(payload.isFavorite);

    const { rows } = await this.pool.query(
      `INSERT INTO ideas (
        id, mode, word1, word1_category, word2, word2_category, verb, verb_category,
        title, description, tags, status, rating, is_favorite, created_at, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
      RETURNING *`,
      [
        id,
        mode,
        String(payload.word1 || '').trim(),
        String(payload.word1Category || '').trim(),
        String(payload.word2 || '').trim(),
        String(payload.word2Category || '').trim(),
        mode === '2words_verb' ? String(payload.verb || '').trim() : '',
        mode === '2words_verb' ? String(payload.verbCategory || '').trim() : '',
        String(payload.title || '').trim(),
        String(payload.description || '').trim(),
        JSON.stringify(tags),
        status,
        rating,
        isFavorite,
        payload.createdAt || now,
        now
      ]
    );
    return normalizeIdeaRow(rows[0]);
  }

  async updateIdea(id, patch) {
    const existing = await this.getIdea(id);
    if (!existing) return null;

    const now = new Date().toISOString();
    const next = {
      title: patch.title !== undefined ? String(patch.title).trim() : existing.title,
      description: patch.description !== undefined ? String(patch.description).trim() : existing.description,
      tags: patch.tags !== undefined ? normalizeTags(patch.tags) : existing.tags,
      status: patch.status !== undefined && VALID_STATUSES.has(patch.status) ? patch.status : existing.status,
      rating: patch.rating !== undefined ? Math.min(5, Math.max(1, Number(patch.rating) || 3)) : existing.rating,
      isFavorite: patch.isFavorite !== undefined ? Boolean(patch.isFavorite) : existing.isFavorite
    };

    const { rows } = await this.pool.query(
      `UPDATE ideas
       SET title = $2, description = $3, tags = $4, status = $5, rating = $6, is_favorite = $7, updated_at = $8
       WHERE id = $1
       RETURNING *`,
      [id, next.title, next.description, JSON.stringify(next.tags), next.status, next.rating, next.isFavorite, now]
    );
    return normalizeIdeaRow(rows[0]);
  }

  async deleteIdea(id) {
    const { rowCount } = await this.pool.query('DELETE FROM ideas WHERE id = $1', [id]);
    return rowCount > 0;
  }

  async listCustomWords() {
    const { rows } = await this.pool.query('SELECT * FROM custom_words ORDER BY created_at DESC');
    return rows.map(normalizeCustomWordRow);
  }

  async addCustomWord({ kind, word, categoryId, categoryName }) {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const { rows } = await this.pool.query(
      `INSERT INTO custom_words (id, kind, word, category_id, category_name, created_at)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [id, kind, word, categoryId, categoryName, now]
    );
    return normalizeCustomWordRow(rows[0]);
  }

  async deleteCustomWord(id) {
    const { rowCount } = await this.pool.query('DELETE FROM custom_words WHERE id = $1', [id]);
    return rowCount > 0;
  }

  async close() {
    await this.pool.end();
  }
}

class SqliteAdapter {
  constructor(dbPath, DatabaseSync) {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    this.db = new DatabaseSync(dbPath);
    this.driver = 'sqlite';
  }

  async init() {
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS ideas (
        id TEXT PRIMARY KEY,
        mode TEXT NOT NULL,
        word1 TEXT NOT NULL,
        word1_category TEXT NOT NULL DEFAULT '',
        word2 TEXT NOT NULL,
        word2_category TEXT NOT NULL DEFAULT '',
        verb TEXT NOT NULL DEFAULT '',
        verb_category TEXT NOT NULL DEFAULT '',
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        tags TEXT NOT NULL DEFAULT '[]',
        status TEXT NOT NULL DEFAULT 'spark',
        rating INTEGER NOT NULL DEFAULT 3,
        is_favorite INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS custom_words (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL,
        word TEXT NOT NULL,
        category_id TEXT NOT NULL,
        category_name TEXT NOT NULL,
        created_at TEXT NOT NULL,
        UNIQUE(kind, word)
      );
    `);
  }

  async listIdeas(filters = {}) {
    const rows = this.db.prepare('SELECT * FROM ideas ORDER BY created_at DESC').all();
    return applyIdeaFilters(rows.map(normalizeIdeaRow), filters);
  }

  async getIdea(id) {
    const row = this.db.prepare('SELECT * FROM ideas WHERE id = ?').get(id);
    return normalizeIdeaRow(row);
  }

  async createIdea(payload) {
    const now = new Date().toISOString();
    const id = payload.id || crypto.randomUUID();
    const tags = normalizeTags(payload.tags);
    const mode = VALID_MODES.has(payload.mode) ? payload.mode : payload.verb ? '2words_verb' : '2words';
    const status = VALID_STATUSES.has(payload.status) ? payload.status : 'spark';
    const rating = Math.min(5, Math.max(1, Number(payload.rating) || 3));
    const isFavorite = payload.isFavorite ? 1 : 0;

    this.db
      .prepare(
        `INSERT INTO ideas (
          id, mode, word1, word1_category, word2, word2_category, verb, verb_category,
          title, description, tags, status, rating, is_favorite, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        mode,
        String(payload.word1 || '').trim(),
        String(payload.word1Category || '').trim(),
        String(payload.word2 || '').trim(),
        String(payload.word2Category || '').trim(),
        mode === '2words_verb' ? String(payload.verb || '').trim() : '',
        mode === '2words_verb' ? String(payload.verbCategory || '').trim() : '',
        String(payload.title || '').trim(),
        String(payload.description || '').trim(),
        JSON.stringify(tags),
        status,
        rating,
        isFavorite,
        payload.createdAt || now,
        now
      );

    return this.getIdea(id);
  }

  async updateIdea(id, patch) {
    const existing = await this.getIdea(id);
    if (!existing) return null;

    const now = new Date().toISOString();
    const next = {
      title: patch.title !== undefined ? String(patch.title).trim() : existing.title,
      description: patch.description !== undefined ? String(patch.description).trim() : existing.description,
      tags: patch.tags !== undefined ? normalizeTags(patch.tags) : existing.tags,
      status: patch.status !== undefined && VALID_STATUSES.has(patch.status) ? patch.status : existing.status,
      rating: patch.rating !== undefined ? Math.min(5, Math.max(1, Number(patch.rating) || 3)) : existing.rating,
      isFavorite: patch.isFavorite !== undefined ? (patch.isFavorite ? 1 : 0) : existing.isFavorite ? 1 : 0
    };

    this.db
      .prepare(
        `UPDATE ideas
         SET title = ?, description = ?, tags = ?, status = ?, rating = ?, is_favorite = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(next.title, next.description, JSON.stringify(next.tags), next.status, next.rating, next.isFavorite, now, id);

    return this.getIdea(id);
  }

  async deleteIdea(id) {
    const res = this.db.prepare('DELETE FROM ideas WHERE id = ?').run(id);
    return res.changes > 0;
  }

  async listCustomWords() {
    const rows = this.db.prepare('SELECT * FROM custom_words ORDER BY created_at DESC').all();
    return rows.map(normalizeCustomWordRow);
  }

  async addCustomWord({ kind, word, categoryId, categoryName }) {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO custom_words (id, kind, word, category_id, category_name, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(id, kind, word, categoryId, categoryName, now);
    const row = this.db.prepare('SELECT * FROM custom_words WHERE id = ?').get(id);
    return normalizeCustomWordRow(row);
  }

  async deleteCustomWord(id) {
    const res = this.db.prepare('DELETE FROM custom_words WHERE id = ?').run(id);
    return res.changes > 0;
  }

  async close() {
    this.db.close();
  }
}

class JsonFileAdapter {
  constructor(filePath) {
    this.filePath = filePath;
    this.driver = 'json';
    this.state = { ideas: [], customWords: [] };
  }

  async init() {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    if (fs.existsSync(this.filePath)) {
      const raw = fs.readFileSync(this.filePath, 'utf8');
      this.state = JSON.parse(raw);
    } else {
      this._save();
    }
  }

  _save() {
    const tmp = `${this.filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), 'utf8');
    fs.renameSync(tmp, this.filePath);
  }

  async listIdeas(filters = {}) {
    return applyIdeaFilters(this.state.ideas, filters);
  }

  async getIdea(id) {
    return this.state.ideas.find((i) => i.id === id) || null;
  }

  async createIdea(payload) {
    const now = new Date().toISOString();
    const mode = VALID_MODES.has(payload.mode) ? payload.mode : payload.verb ? '2words_verb' : '2words';
    const idea = {
      id: payload.id || crypto.randomUUID(),
      mode,
      word1: String(payload.word1 || '').trim(),
      word1Category: String(payload.word1Category || '').trim(),
      word2: String(payload.word2 || '').trim(),
      word2Category: String(payload.word2Category || '').trim(),
      verb: mode === '2words_verb' ? String(payload.verb || '').trim() : '',
      verbCategory: mode === '2words_verb' ? String(payload.verbCategory || '').trim() : '',
      title: String(payload.title || '').trim(),
      description: String(payload.description || '').trim(),
      tags: normalizeTags(payload.tags),
      status: VALID_STATUSES.has(payload.status) ? payload.status : 'spark',
      rating: Math.min(5, Math.max(1, Number(payload.rating) || 3)),
      isFavorite: Boolean(payload.isFavorite),
      createdAt: payload.createdAt || now,
      updatedAt: now
    };
    this.state.ideas.unshift(idea);
    this._save();
    return idea;
  }

  async updateIdea(id, patch) {
    const idx = this.state.ideas.findIndex((i) => i.id === id);
    if (idx === -1) return null;
    const existing = this.state.ideas[idx];
    const updated = {
      ...existing,
      title: patch.title !== undefined ? String(patch.title).trim() : existing.title,
      description: patch.description !== undefined ? String(patch.description).trim() : existing.description,
      tags: patch.tags !== undefined ? normalizeTags(patch.tags) : existing.tags,
      status: patch.status !== undefined && VALID_STATUSES.has(patch.status) ? patch.status : existing.status,
      rating: patch.rating !== undefined ? Math.min(5, Math.max(1, Number(patch.rating) || 3)) : existing.rating,
      isFavorite: patch.isFavorite !== undefined ? Boolean(patch.isFavorite) : existing.isFavorite,
      updatedAt: new Date().toISOString()
    };
    this.state.ideas[idx] = updated;
    this._save();
    return updated;
  }

  async deleteIdea(id) {
    const before = this.state.ideas.length;
    this.state.ideas = this.state.ideas.filter((i) => i.id !== id);
    if (this.state.ideas.length !== before) {
      this._save();
      return true;
    }
    return false;
  }

  async listCustomWords() {
    return [...this.state.customWords];
  }

  async addCustomWord({ kind, word, categoryId, categoryName }) {
    if (this.state.customWords.some((w) => w.kind === kind && w.word === word)) {
      const err = new Error('DUPLICATE_WORD');
      err.code = '23505';
      throw err;
    }
    const item = {
      id: crypto.randomUUID(),
      kind,
      word,
      categoryId,
      categoryName,
      createdAt: new Date().toISOString()
    };
    this.state.customWords.unshift(item);
    this._save();
    return item;
  }

  async deleteCustomWord(id) {
    const before = this.state.customWords.length;
    this.state.customWords = this.state.customWords.filter((w) => w.id !== id);
    if (this.state.customWords.length !== before) {
      this._save();
      return true;
    }
    return false;
  }

  async close() {}
}

export async function createDatabase(options = {}) {
  const databaseUrl = options.databaseUrl ?? process.env.DATABASE_URL;
  if (databaseUrl) {
    const pg = new PostgresAdapter(databaseUrl);
    await pg.init();
    return pg;
  }

  const sqlitePath = options.sqlitePath ?? process.env.SQLITE_PATH ?? path.resolve(process.cwd(), 'data', 'ideas.db');
  try {
    const sqliteModule = await import('node:sqlite');
    const sqlite = new SqliteAdapter(sqlitePath, sqliteModule.DatabaseSync);
    await sqlite.init();
    return sqlite;
  } catch {
    const jsonPath = path.resolve(process.cwd(), 'data', 'ideas.json');
    const jsonDb = new JsonFileAdapter(jsonPath);
    await jsonDb.init();
    return jsonDb;
  }
}
