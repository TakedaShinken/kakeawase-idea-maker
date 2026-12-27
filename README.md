# かけあわせ — アイデアメーカー & アイデアデータベース

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/TakedaShinken/kakeawase-idea-maker)

一見関係のない **2つの単語**、または **2つの単語＋1つの動詞** をランダムに組み合わせて新しい発想を生み出し、そのままアイデアデータベースとして蓄積・整理できる Web アプリケーションです。Render でのリリースに最適化されています。

## 主な機能

- **2つの発想モード**
  - `2つの単語`（単語1 × 単語2）
  - `2つの単語 ＋ 動詞`（単語1 × 単語2 を 動詞）
- **豊富な内蔵単語辞書**
  - **30分野・1,280語以上の名詞**（暮らし、食、テクノロジー、自然・宇宙、街・建築、旅、遊び、ビジネス、教育、健康、ファッション、感情、時間・季節、歴史・伝統、科学・素材、防災、音・音楽、動物、農業、文房具、メディア、住まい、SF・未来、金融、ものづくり、習慣、夜・夢、天気・水、色・光、子ども・記憶）
  - **10分野・260語以上の動詞**（つなぐ、変形する、届ける、可視化する、遊ぶ、守る・癒やす、減らす・自動化、贈る・伝える、育てる・つくる、逆転・制約）
  - **異分野ミックス**（デフォルト ON：必ず異なる分野から2語を抽選）
  - 分野ごとの絞り込み、スロット単位の **固定（ロック）＆引き直し**、`Space` キーでのシャッフル、20種類の **発想ヒント**
- **オリジナル単語の追加**
  - 自分だけの名詞・動詞をデータベースに追加・削除可能
- **アイデアデータベース**
  - タイトル、詳細メモ、タグ、ステータス（ひらめき／温め中／具体化したい／実現済み）、ワクワク度（★1〜5）、お気に入りで管理
  - 全文検索・ステータス／モード／お気に入り／タグ絞り込み・並び替え
  - **CSV（Excel対応 UTF-8 BOM）／JSON エクスポート & JSON インポート**
- **Render 永続化対応（自動切替）**
  - `DATABASE_URL` が設定されている場合：自動で **PostgreSQL**（Render PostgreSQL）を使用
  - `DATABASE_URL` が未設定の場合：自動でローカル **SQLite**（`data/ideas.db`）を使用

---

## Render へのリリース手順

### 方法 A：Blueprint（`render.yaml`）で一括デプロイ（おすすめ）

Web アプリと永続 PostgreSQL データベースが自動で連携されます。

1. このディレクトリを GitHub（または GitLab）リポジトリに push します。
2. [Render Dashboard](https://dashboard.render.com/) を開き、**New +** → **Blueprint** を選択します。
3. 作成したリポジトリを接続すると、`render.yaml` が自動検出されます。
4. **Apply** をクリックすると、Web Service（`kakeawase-idea-maker`）と PostgreSQL（`kakeawase-db`）が作成・接続され、公開 URL が発行されます。

> **ヒント**：Render の無料 PostgreSQL には有効期限（通常 30 日）があります。長期運用する場合は、アプリ内の **JSON出力** でバックアップを取るか、有料 PostgreSQL／外部 PostgreSQL（Neon・Supabase 等）の接続文字列を `DATABASE_URL` に設定してください。

### 方法 B：Web Service 単体で手動デプロイ

1. Render で **New +** → **Web Service** を選び、リポジトリを接続します。
2. 以下を設定します：
   - **Runtime**: `Node`
   - **Build Command**: `npm install`
   - **Start Command**: `npm start`
   - **Health Check Path**: `/api/health`
3. データベースを永続化する場合は、Render PostgreSQL（または外部 Postgres）を作成し、環境変数 `DATABASE_URL` に接続文字列を設定します。

---

## ローカルでの起動・テスト

Node.js 22 以上が必要です。

```bash
npm install
npm start
# => http://localhost:3000
```

開発モード（ファイル変更で自動再起動）：

```bash
npm run dev
```

API 自動テストの実行：

```bash
npm test
```
