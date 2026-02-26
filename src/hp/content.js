/**
 * HP 日本サイト 商品ページで extractor を実行し、結果を background に送る。
 * jp.ext.hp.com の製品詳細ページで動作。
 */
(function () {
  const url = window.location.href || "";
  const isHPProductPage =
    /^https:\/\/jp\.ext\.hp\.com\/(notebooks|gaming)\/personal\/[^/]+\/?/.test(url) ||
    /^https:\/\/jp\.ext\.hp\.com\/desktops\/[^/]+\/?/.test(url);

  if (!isHPProductPage) return;

  console.log("[TruthLayer] HP content script 読み込み完了（商品ページ）");

  function run() {
    try {
      const result = window.TruthLayerHPExtractor?.extract?.();
      if (!result) return;
      console.log("[TruthLayer] HP 抽出結果:", result);
      if ((result.model || result.title) && typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
        chrome.runtime.sendMessage({ type: "EXTRACTED_DATA", data: result }, () => {
          if (chrome.runtime.lastError) {
            console.warn("[TruthLayer] EXTRACTED_DATA 送信:", chrome.runtime.lastError.message);
          }
        });
      }
    } catch (e) {
      console.warn("[TruthLayer] HP extractor 実行エラー:", e);
    }
  }

  run();
  setTimeout(run, 1500);
})();
