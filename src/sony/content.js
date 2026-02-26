/**
 * Sony 公式サイト 商品ページで extractor を実行し、結果を background に送る。
 * www.sony.jp, pur.store.sony.jp の商品・購入ページで動作。
 */
(function () {
  const url = window.location.href || "";
  const isSonyProductPage =
    /^https:\/\/(www\.sony\.jp|pur\.store\.sony\.jp)\/[\w-]+\/products\/[\w\-.]+\/?/.test(url) ||
    /^https:\/\/(www\.sony\.jp|pur\.store\.sony\.jp)\/[\w-]+\/products\/[\w\-.]+\/[\w\-.]+_(?:purchase|product)\/?/.test(url) ||
    /^https:\/\/www\.sony\.jp\/xperia\/xperia\/[\w\-]+\/?/.test(url);

  if (!isSonyProductPage) return;

  console.log("[TruthLayer] Sony content script 読み込み完了（商品ページ）");

  function run() {
    try {
      const result = window.TruthLayerSonyExtractor?.extract?.();
      if (!result) return;
      console.log("[TruthLayer] Sony 抽出結果:", result);
      if ((result.model || result.title) && typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
        chrome.runtime.sendMessage({ type: "EXTRACTED_DATA", data: result }, () => {
          if (chrome.runtime.lastError) {
            console.warn("[TruthLayer] EXTRACTED_DATA 送信:", chrome.runtime.lastError.message);
          }
        });
      }
    } catch (e) {
      console.warn("[TruthLayer] Sony extractor 実行エラー:", e);
    }
  }

  run();
  setTimeout(run, 1500);
})();
