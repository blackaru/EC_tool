/**
 * イオシス検索結果HTMLをパースして商品一覧を返す。
 * 検索結果ページ: ul#ajax-item-main > li.item 内の .name / .price / a[href^="/items/"]
 */
(function (global) {
  const BASE_URL = "https://iosys.co.jp";

  /**
   * @param {string} html - イオシス検索結果ページのHTML
   * @returns {{ items: Array<{ name: string, price: number|null, url: string }>, count: number }}
   */
  function parseSearchResultHtml(html) {
    const items = [];
    if (!html || typeof html !== "string") return { items, count: 0 };

    // 商品ブロック: <li class="... item"> で始まるブロックを分割（簡易: name/price/url の出現順で揃える）
    const nameRe = /<p\s+class="name">([^<]*)<\/p>/g;
    const priceRe = /<div\s+class="price">\s*<p>([\d,]+)/g;
    const linkRe = /<a\s+href="(\/items\/[^"]+)"/g;

    const names = [];
    let m;
    while ((m = nameRe.exec(html)) !== null) names.push(m[1].trim());
    const prices = [];
    while ((m = priceRe.exec(html)) !== null) {
      const num = parseInt(m[1].replace(/,/g, ""), 10);
      prices.push(Number.isNaN(num) ? null : num);
    }
    // 商品詳細リンクのみ（/items/.../数字 で終わる）。サイドバーの /items/tablet 等を除外
    const hrefs = [];
    while ((m = linkRe.exec(html)) !== null) {
      const href = m[1];
      if (href && href.startsWith("/items/") && /\/\d+$/.test(href)) hrefs.push(href);
    }

    const len = Math.min(names.length, prices.length, hrefs.length);
    for (let i = 0; i < len; i++) {
      items.push({
        name: names[i] || "",
        price: prices[i] != null ? prices[i] : null,
        url: hrefs[i] ? BASE_URL + hrefs[i] : "",
      });
    }

    return { items, count: items.length };
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { parseSearchResultHtml };
  } else {
    global.parseIosysSearchResultHtml = parseSearchResultHtml;
  }
})(typeof self !== "undefined" ? self : this);
