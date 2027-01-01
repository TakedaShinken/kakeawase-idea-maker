# かけあわせ — アイデアメーカー & アイデアデータベース & AI向け MCP/JSON API

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/TakedaShinken/kakeawase-idea-maker)

一見関係のない **2つの単語**、または **2つの単語＋1つの動詞** をランダムに組み合わせて新しい発想を生み出し、そのままアイデアデータベースとして蓄積・整理できる Web アプリケーションです。

さらに **AI エージェント・LLM 向けのステートレス（DB保存なし）MCP サーバー（Streamable HTTP / stdio）＆ JSON REST API** を一体化しているため、1つの Render サービスで人間向け Web アプリと AI 連携の両方を同時に提供できます。

## 主な機能

### 1. Web アプリ & アイデアデータベース
- **2つの発想モード**：`2つの単語` / `2つの単語 ＋ 動詞`
- **豊富な内蔵単語辞書**：**30分野・1,310語の名詞** ＋ **10分野・260語の動詞** ＋ **20種の発想ヒント**
- **異分野ミックス**（デフォルト ON）、分野ごとの絞り込み、スロット単位の **固定＆引き直し**、`Space` キーでのシャッフル
- **オリジナル単語の追加**：カスタム名詞・動詞を DB に追加・削除可能
- **アイデアデータベース**：タイトル・詳細メモ・タグ・ステータス・ワクワク度（★1〜5）・お気に入りで管理、検索・絞り込み・**CSV（UTF-8 BOM）/ JSON エクスポート & インポート**
- **Render 永続化自動切替**：`DATABASE_URL` があれば PostgreSQL、なければローカル SQLite を自動使用

### 2. AI 向け MCP サーバー & ステートレス JSON API（DB保存なし）
Web アプリ内の **「AI・MCP」タブ** から接続設定のコピーやライブ JSON テストができます。以下のエンドポイントは **DB への読み書きを一切行わない完全ステートレス動作** です。

- **リモート MCP エンドポイント（Streamable HTTP）**：`POST /mcp`
  - **Tools**：`roll_idea_seeds` / `list_word_categories` / `search_words` / `get_brainstorm_prompts`
  - **Resources**：`kakeawase://stats` / `kakeawase://categories`
  - **Prompt**：`brainstorm_from_random_words`
- **MCP クライアント設定例（Claude / Cursor / Antigravity など）**：
  ```json
  {
    "mcpServers": {
      "kakeawase-idea": {
        "url": "https://<your-service>.onrender.com/mcp"
      }
    }
  }
  ```
- **ローカル stdio MCP**：`npm run stdio`（`node src/stdio.js`）
- **ステートレス JSON REST API**：
  - `GET /api/roll` / `POST /api/roll`（例：`?mode=2words_verb&count=3&crossCategory=true`）
  - `GET /api/categories` — 名詞30分野・動詞10分野の一覧
  - `GET /api/ai/words` — 内蔵1,570語の検索・閲覧
  - `GET /api/prompts` — 発想ヒント20種
  - `GET /openapi.json` — OpenAPI 3.1.0 スキーマ（GPT Actions 等へ読込可能）
  - `GET /llms.txt` — LLM 向けプレーンテキスト仕様

---

## Render へのリリース手順

### Blueprint（`render.yaml`）で一括デプロイ（おすすめ）

1. 上部の **Deploy to Render** ボタンを開く（または Render Dashboard → **New +** → **Blueprint** からこのリポジトリを接続）。
2. `render.yaml` が自動認識されるので **Apply** をクリックすると、Web Service（`kakeawase-idea-maker`）と PostgreSQL（`kakeawase-db`）が自動連携して公開されます。

---

## ローカルでの起動・テスト

Node.js 22 以上が必要です。

```bash
npm install
npm test
npm start
# => http://localhost:3000 (Web UI)
# => http://localhost:3000/mcp (MCP Streamable HTTP)
# => http://localhost:3000/api/roll (Stateless JSON API)
```
