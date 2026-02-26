/**
 * パソコン工房 検索ページ fetch テスト
 * 各種ヘッダーでリクエストし、search-result が含まれるか確認する
 *
 * 実行: node tools/pckoubou-fetch-test.js
 */
const https = require("https");

const url = "https://www.pc-koubou.jp/user_data/search.php?q=MMYC3J%2FA&cache_t=60";

const headerSets = {
  "1. 現状（拡張と同等）": {
    Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "ja,en;q=0.9",
    "User-Agent":
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    Referer: "https://www.pc-koubou.jp/",
  },
  "2. Sec-Fetch 追加": {
    Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
    "Accept-Language": "ja,en;q=0.9",
    "Sec-Fetch-Dest": "document",
    "Sec-Fetch-Mode": "navigate",
    "Sec-Fetch-Site": "none",
    "Sec-Fetch-User": "?1",
    "Upgrade-Insecure-Requests": "1",
    "User-Agent":
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    Referer: "https://www.pc-koubou.jp/",
  },
  "3. Origin 追加": {
    Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
    "Accept-Language": "ja,en;q=0.9",
    "Sec-Fetch-Dest": "document",
    "Sec-Fetch-Mode": "navigate",
    "Sec-Fetch-Site": "same-origin",
    "Sec-Fetch-User": "?1",
    "Upgrade-Insecure-Requests": "1",
    "User-Agent":
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    Referer: "https://www.pc-koubou.jp/",
    Origin: "https://www.pc-koubou.jp",
  },
};

function fetchWithHeaders(name, headers) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const opts = {
      hostname: u.hostname,
      path: u.pathname + u.search,
      method: "GET",
      headers,
    };
    const req = https.request(opts, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => {
        const html = Buffer.concat(chunks).toString("utf-8");
        const hasSearchResult = /search-result--\d+/.test(html);
        const hasProductId = /\/products\/detail\.php\?product_id=/.test(html);
        const hasPriceNum = /price--num/.test(html);
        const productIdMatches = html.match(/\/products\/detail\.php\?product_id=\d+/g);
        const priceNumMatches = html.match(/price--num">[\d,]+/g);
        const len = html.length;
        resolve({
          name,
          status: res.statusCode,
          len,
          hasSearchResult,
          hasProductId,
          hasPriceNum,
          productIdCount: productIdMatches ? productIdMatches.length : 0,
          priceNumCount: priceNumMatches ? priceNumMatches.length : 0,
          sample: html.slice(0, 500),
        });
      });
    });
    req.on("error", reject);
    req.end();
  });
}

(async () => {
  console.log("パソコン工房 fetch テスト:", url);
  console.log("---");
  for (const [name, headers] of Object.entries(headerSets)) {
    try {
      const r = await fetchWithHeaders(name, headers);
      console.log(r.name);
      console.log(
        `  status=${r.status} len=${r.len} search-result=${r.hasSearchResult} product_id=${r.hasProductId}(${r.productIdCount || 0}) price--num=${r.hasPriceNum}(${r.priceNumCount || 0})`
      );
      if (!r.hasSearchResult) {
        console.log("  (商品ブロックなし) 先頭:", r.sample.slice(0, 200) + "...");
      }
      console.log("");
    } catch (e) {
      console.log(name, "ERROR:", e.message, "\n");
    }
  }
})();
