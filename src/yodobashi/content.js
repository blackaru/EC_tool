/**
 * ヨドバシ.com 商品ページで extractor を実行し、結果をコンソールに出力する。
 * 開発時の動作確認用。
 */
(function () {
  console.log("[TruthLayer] ヨドバシ content script 読み込み完了");
  try {
    const result = window.TruthLayerYodobashiExtractor.extract();
    console.log("[TruthLayer] ヨドバシ 抽出結果:", result);
    if (result && typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
      chrome.runtime.sendMessage({ type: "EXTRACTED_DATA", data: result }, () => {
        if (chrome.runtime?.lastError) {
          console.warn("[TruthLayer] EXTRACTED_DATA 送信:", chrome.runtime.lastError.message);
        }
      });
    }
  } catch (e) {
    console.warn("[TruthLayer] ヨドバシ extractor 実行エラー:", e);
  }
})();
