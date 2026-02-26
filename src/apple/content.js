/**
 * Apple 公式サイト 商品選択ページで extractor を実行し、結果を background に送る。
 * buy-iphone, buy-ipad, buy-watch, buy-mac 等の商品コンフィギュレータページで動作。
 */
(function () {
  const path = window.location.pathname || "";
  const isProductConfigPage = /\/jp\/shop\/buy-(?:iphone|ipad|watch|mac|homepod)\//.test(path);
  if (!isProductConfigPage) return;

  console.log("[TruthLayer] Apple content script 読み込み完了（商品選択ページ）");

  function run() {
    try {
      const result = window.TruthLayerAppleExtractor?.extract?.();
      if (!result) return;
      console.log("[TruthLayer] Apple 抽出結果:", result);
      // 製品番号またはタイトルのいずれかが取得できた場合に送信
      if ((result.model || result.title) && typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
        chrome.runtime.sendMessage({ type: "EXTRACTED_DATA", data: result }, () => {
          if (chrome.runtime?.lastError) {
            console.warn("[TruthLayer] EXTRACTED_DATA 送信:", chrome.runtime.lastError.message);
          }
        });
      }
    } catch (e) {
      console.warn("[TruthLayer] Apple extractor 実行エラー:", e);
    }
  }

  run();
  // 動的描画で form や pageLevelData が遅延読み込みされる場合に備え、少し待って再実行
  setTimeout(run, 1500);
})();
