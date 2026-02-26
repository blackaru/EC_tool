# パソコン工房 取得改善の調査・検証メモ

## 現状
- `fetch()` で `user_data/search.php?q=KEYWORD` を取得すると、商品ブロック（search-result--, price--num）を含まないHTMLが返る
- タブ経由の fetch でも同様（items=0）
- サーバーがリクエスト元を判定して別HTMLを返している可能性

---

## D. リクエスト方法の工夫

### 試すヘッダー（ブラウザ同等化）
```javascript
{
  "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
  "Accept-Language": "ja,en;q=0.9",
  "Sec-Fetch-Dest": "document",
  "Sec-Fetch-Mode": "navigate",
  "Sec-Fetch-Site": "none",
  "Sec-Fetch-User": "?1",
  "Upgrade-Insecure-Requests": "1",
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  "Referer": "https://www.pc-koubou.jp/",
  "Origin": "https://www.pc-koubou.jp"
}
```

### タブ経由取得（chrome.tabs + scripting）
1. `chrome.tabs.create({ url, active: false })` で検索URLを開く
2. `chrome.tabs.onUpdated` で complete を待つ
3. `chrome.scripting.executeScript` で `document.querySelector('#list--display')?.innerHTML` を取得
4. パースして結果を返す
5. `chrome.tabs.remove(tabId)` でタブを閉じる

- メリット: ブラウザとしてページを開くため、サーバーが通常HTMLを返す可能性が高い
- デメリット: タブが一瞬表示される、読み込み待ちが必要

---

## E. API 調査

### 検索ページの挙動
- フォームは `GET /user_data/search.php` で送信 → フルページ遷移
- 商品一覧はサーバー描画（SSR）の想定
- AJAXで検索結果を取得しているかは要確認

### 確認手順
1. ブラウザで https://www.pc-koubou.jp/user_data/search.php?q=MMYC3J%2FA を開く
2. DevTools → Network タブで「Fetch/XHR」をフィルタ
3. ページ読み込み時のリクエストを確認
4. 商品一覧を遅延読み込みしているAPIがあれば、そのURL・パラメータを特定

### EC-CUBE 系の場合
- パソコン工房は EC-CUBE ベースの可能性あり
- 標準の EC-CUBE には検索用の公開APIはない（プラグイン導入店のみ）
- `/user_data/` は EC-CUBE のカスタムディレクトリ

---

## 検証用スクリプト
- `node tools/pckoubou-fetch-test.js` … ヘッダー違いの fetch を試す
- 拡張に実装済み: D のヘッダー改善 + 新規タブでページ読み込み→DOM抽出のフォールバック

## E. API 調査の手順（手動）
1. Chrome で https://www.pc-koubou.jp/user_data/search.php?q=MMYC3J%2FA を開く
2. F12 → Network → 「Fetch/XHR」でフィルタ
3. ページ読み込み時のリクエストを確認（商品一覧を別APIで取得していないか）
4. 見つかったAPIのURL・パラメータをメモ
