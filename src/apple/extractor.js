/**
 * Truth Layer - Apple 公式サイト 識別子抽出器（メイン）
 *
 * Apple Store の商品選択ページ（buy-iphone, buy-ipad, buy-watch, buy-mac 等）で
 * 製品番号（例: MYDU3J/A）・商品名を抽出する。
 *
 * 抽出優先順位（仕様参照）:
 *   製品番号（型番） > 商品名（タイトル）
 *   ※ JAN は Apple 公式では非掲載のため対象外
 *
 * 検証サンプル: iPhone 16 選択ページ
 *   - 製品番号: input[name="product"] value / form[data-part-number] / third-party-product-selection
 *   - 商品名: pageLevelData.productHeader / h1 / stickyNavHeader
 */

function normalizeText(s) {
  return String(s ?? "")
    .replace(/\u200e|\u200f/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function nowIso() {
  return new Date().toISOString();
}

/** Apple 製品番号形式（MMYC3J/A, MYDU3J/A, MG684J/A 等）の正規表現 */
const APPLE_PART_NUMBER_RE = /^[A-Z]{1,4}\d{1,}[A-Z]?\/[A-Z]$/i;

function isValidApplePartNumber(value) {
  if (!value || typeof value !== "string") return false;
  return APPLE_PART_NUMBER_RE.test(value.trim());
}

function extractFromDocument(doc = document) {
  const startedAt = nowIso();
  const url = String(doc.location?.href || location?.href || "");

  // --- 製品番号（Part Number）---
  let model = null;
  let modelSource = null;

  // 1. input[name="product"] の value（選択中の製品）
  const productInput = doc.querySelector('input[name="product"][value]');
  if (productInput?.value && isValidApplePartNumber(productInput.value)) {
    model = normalizeText(productInput.value);
    modelSource = 'input[name="product"]';
  }

  // 2. form[data-part-number]（フォームの data 属性）
  if (!model) {
    const form = doc.querySelector('form[data-part-number]');
    const partNum = form?.getAttribute("data-part-number");
    if (partNum && isValidApplePartNumber(partNum)) {
      model = normalizeText(partNum);
      modelSource = 'form[data-part-number]';
    }
  }

  // 3. third-party-product-selection の JSON 内 part
  if (!model) {
    const thirdPartyInput = doc.getElementById("third-party-product-selection");
    if (thirdPartyInput?.value) {
      try {
        const parsed = JSON.parse(thirdPartyInput.value);
        const part = parsed?.part;
        if (part && typeof part === "string") {
          // "MYDU3J/A-UNLOCKED_JP" 形式の場合、前半のみ抽出
          const basePart = part.split("-")[0];
          if (isValidApplePartNumber(basePart)) {
            model = normalizeText(basePart);
            modelSource = "#third-party-product-selection";
          }
        }
      } catch {
        // JSON パース失敗は無視
      }
    }
  }

  // 4. window.pageLevelData 等のグローバル変数（スクリプト内に埋め込まれたデータ）
  if (!model && typeof window !== "undefined") {
    const pd = window.pageLevelData;
    if (pd?.productHeader?.productName && isValidApplePartNumber(pd.productHeader.productName)) {
      model = normalizeText(pd.productHeader.productName);
      modelSource = "window.pageLevelData.productHeader.productName";
    }
  }

  // --- 商品名（タイトル）---
  let title = null;
  let titleSource = null;

  // 1. pageLevelData.productHeader
  if (typeof window !== "undefined" && window.pageLevelData?.productHeader) {
    const ph = window.pageLevelData.productHeader;
    // header: "<h1 class=\"fwl\">iPhone 16 を購入</h1>"
    if (ph.header) {
      const div = doc.createElement("div");
      div.innerHTML = ph.header;
      const h1Text = div.querySelector("h1")?.textContent;
      if (h1Text) {
        title = normalizeText(h1Text);
        titleSource = "pageLevelData.productHeader.header";
      }
    }
    // productName が null でない場合（一部ページで使用）
    if (!title && ph.productName) {
      title = normalizeText(ph.productName);
      titleSource = "pageLevelData.productHeader.productName";
    }
  }

  // 2. stickyNavHeader の .title リンク
  if (!title) {
    const stickyTitle = doc.querySelector('[data-autom="stickynavHeader"].title, .rf-bfe-header-text-wrapper .title');
    if (stickyTitle?.textContent) {
      title = normalizeText(stickyTitle.textContent);
      titleSource = ".title (sticky)";
    }
  }

  // 3. h1.fwl または メイン h1
  if (!title) {
    const h1 = doc.querySelector("h1.fwl, h1");
    if (h1?.textContent) {
      title = normalizeText(h1.textContent);
      titleSource = "h1";
    }
  }

  // 4. APPLECARE_BOOTSTRAP.appleCareData[0].familyType（"iPhone 16" 等）
  if (!title && typeof window !== "undefined") {
    const acList = window.APPLECARE_BOOTSTRAP?.appleCareData;
    const acData = Array.isArray(acList) ? acList[0] : null;
    const familyType = acData?.familyType;
    if (familyType) {
      const decoded = String(familyType).replace(/&nbsp;/g, " ");
      title = normalizeText(decoded);
      titleSource = "APPLECARE_BOOTSTRAP.appleCareData.familyType";
    }
  }

  // 5. productSelectionUrl の node パラメータから推測（例: iphone_16 → "iPhone 16"）
  if (!title && typeof window !== "undefined") {
    const psUrl = window.pageLevelData?.productSelectionUrl?.url;
    const node = typeof psUrl === "string" ? psUrl.match(/[?&]node=([^&]+)/)?.[1]?.match(/family\/([^/&]+)/)?.[1] : "";
    if (node) {
      const label = node.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
      title = label;
      titleSource = "pageLevelData.productSelectionUrl.node";
    }
  }

  // 6. URL パスから推測（/buy-iphone/iphone-16 → "iPhone 16"）
  if (!title && url) {
    try {
      const path = new URL(url).pathname;
      const m = path.match(/\/buy-(?:iphone|ipad|watch|mac|homepod)\/([^/]+)/);
      if (m) {
        const slug = m[1];
        title = slug.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
        titleSource = "url path";
      }
    } catch {
      // ignore
    }
  }

  return {
    source: "apple",
    extractedAt: startedAt,
    url,
    asin: null,
    title: title || null,
    jan: null,
    janCandidates: [],
    model: model || null,
    modelSource: modelSource || null,
    modelLabel: model ? "製品番号" : null,
    evidence: {
      model: modelSource,
      title: titleSource,
    },
  };
}

// devtools での手動テスト用に公開
window.TruthLayerAppleExtractor = {
  extract: () => extractFromDocument(document),
  _internal: { extractFromDocument },
};
