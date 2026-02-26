/**
 * Amazon 商品ページでのみ extractor を実行し、結果をコンソールに出力する。
 * URL の path に /dp/ または /gp/product/ が含まれるときだけ実行する。
 * 商品詳細が遅延読み込みされるため、少し待ってから抽出する。
 */
(function () {
  const path = window.location.pathname || "";
  const isProductPage = path.includes("/dp/") || path.includes("/gp/product/");
  if (!isProductPage) return;

  console.log("[TruthLayer] Amazon content script 読み込み完了（商品ページ）");
  function run() {
    try {
      const result = window.TruthLayerAmazonExtractor.extract();
      console.log("[TruthLayer] Amazon 抽出結果:", result);
      if (result && typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
        chrome.runtime.sendMessage({ type: "EXTRACTED_DATA", data: result }, () => {
          if (chrome.runtime?.lastError) {
            console.warn("[TruthLayer] EXTRACTED_DATA 送信:", chrome.runtime.lastError.message);
          }
        });
      }
    } catch (e) {
      console.warn("[TruthLayer] Amazon extractor 実行エラー:", e);
    }
  }
  run();
  setTimeout(run, 2500);
})();
