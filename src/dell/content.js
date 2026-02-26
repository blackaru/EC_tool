/**
 * Dell 日本サイト 商品ページで extractor を実行し、結果を background に送る。
 * www.dell.com/ja-jp/shop の /spd/ 商品ページで動作。
 */
(function () {
  const url = window.location.href || "";
  const isDellProductPage =
    /^https:\/\/www\.dell\.com\/ja-jp\/shop\/.+\/spd\/[^/]+/.test(url) ||
    /^https:\/\/www\.dell\.com\/ja-jp\/work\/shop\/.+\/spd\/[^/]+/.test(url);

  if (!isDellProductPage) return;

  console.log("[TruthLayer] Dell content script 読み込み完了（商品ページ）");

  function run() {
    try {
      const result = window.TruthLayerDellExtractor?.extract?.();
      if (!result) return;
      console.log("[TruthLayer] Dell 抽出結果:", result);
      if ((result.model || result.title) && typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
        chrome.runtime.sendMessage({ type: "EXTRACTED_DATA", data: result }, () => {
          if (chrome.runtime.lastError) {
            console.warn("[TruthLayer] EXTRACTED_DATA 送信:", chrome.runtime.lastError.message);
          }
        });
      }
    } catch (e) {
      console.warn("[TruthLayer] Dell extractor 実行エラー:", e);
    }
  }

  run();
  setTimeout(run, 1500);
})();
