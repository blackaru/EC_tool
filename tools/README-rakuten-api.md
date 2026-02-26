# 楽天商品検索API 疎通確認

## 前提

- 楽天デベロッパーで **アプリID** と **アクセスキー** を取得済みであること。
- Node.js 18 以上（`fetch` 利用のため）。

## 実行方法

### 推奨: .env ファイルを使う

1. プロジェクト直下で `.env.example` をコピーして `.env` を作成する。
2. `.env` にアプリID・アクセスキー（必要ならアフィリエイトID）を入力して保存する。
3. **403 REFERRER_MISSING が出る場合**: `.env` に `RAKUTEN_REFERER=https://blackaru.github.io/` のように、楽天の「許可されたWebサイト」に登録したURLを追加する（末尾の `/` を含めてよい）。
4. 以下を実行する。

```powershell
node tools/rakuten-search-test.js
```

キーワードを指定する場合:

```powershell
node tools/rakuten-search-test.js "M-XGM30BBSKABK"
```

**注意**: `.env` は `.gitignore` に含まれており、コミットされません。キーをチャットやコードに貼らないでください。

### 環境変数で渡す場合（PowerShell）

```powershell
$env:RAKUTEN_APPLICATION_ID = "あなたのアプリID"
$env:RAKUTEN_ACCESS_KEY = "あなたのアクセスキー"
node tools/rakuten-search-test.js
```

## 成功時

- コンソールに「【疎通成功】」と表示され、検索結果件数と先頭数件の商品名・価格・URLが出力されます。

## 失敗時

- `環境変数を設定してください` → 上記の環境変数が未設定です。
- `HTTP 401` など → アプリID or アクセスキーが誤っているか、APIの認可が有効か確認してください。
- `HTTP 403` かつ `REFERRER_MISSING` → `.env` に `RAKUTEN_REFERER=` で許可したサイトのURL（例: `https://blackaru.github.io/`）を追加してください。

## .env とブラウザ拡張の違い

- **`.env` は Node 用です**  
  `node tools/rakuten-search-test.js` を実行するときだけ使います。ブラウザ拡張は `.env` を読みません。
- **拡張機能の楽天API**  
  キー・Referer は **拡張のオプション画面**（「拡張の設定」など）で入力し、`chrome.storage` に保存されます。オプション画面を実装する場合は、そこに「楽天アプリID」「アクセスキー」「Referer（許可されたWebサイトのURL）」を入れるようにしてください。
- **Origin について**  
  拡張の background では、Referer の URL から **Origin を自動で算出**しています（`Referer` のホスト部分をそのまま Origin に使う実装です）。そのため **Origin 用の設定を別で持つ必要はありません**。Referer だけ正しく設定すれば十分です。
