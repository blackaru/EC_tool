/**
 * ビックカメラ.com 商品ページで extractor を実行し、結果を background に送る。
 */
(function () {
  console.log("[TruthLayer] ビックカメラ content script 読み込み完了");
  try {
    const result = window.TruthLayerBiccameraExtractor.extract();
    console.log("[TruthLayer] ビックカメラ 抽出結果:", result);
    // 商品ページ以外（タイトルなし）では送信しない
    if (result && (result.title || result.model) && typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
      chrome.runtime.sendMessage({ type: "EXTRACTED_DATA", data: result }, () => {
        if (chrome.runtime?.lastError) {
          console.warn("[TruthLayer] EXTRACTED_DATA 送信:", chrome.runtime.lastError.message);
        }
      });
    }
  } catch (e) {
    console.warn("[TruthLayer] ビックカメラ extractor 実行エラー:", e);
  }
})();
