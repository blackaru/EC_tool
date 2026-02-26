/**
 * Truth Layer - Sony Store 識別子抽出器（PoC）
 *
 * Sony 公式サイト（www.sony.jp, pur.store.sony.jp）の商品ページで
 * 製品番号（型番）・商品名を抽出する。
 *
 * 抽出優先順位（仕様参照）:
 *   型番（URL または DOM） > 商品名（タイトル）
 *   ※ JAN は Sony 公式では非掲載のことが多い
 *
 * 対象URL:
 *   - https://www.sony.jp/{category}/products/{product_id}/
 *   - https://pur.store.sony.jp/{category}/products/{product_id}/{product_id}_purchase/
 *   - https://pur.store.sony.jp/{category}/products/{path}/{model}_product/
 *
 * 検証サンプル: INZONE H5, ILCE-7M4, PlayStation 5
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

/** 型番らしい形式か（INZONE_H5, ILCE-7M4, CFI-2000B01 等） */
function looksLikeModel(value) {
  if (!value || typeof value !== "string") return false;
  const v = value.replace(/_purchase$|_product$/i, "").trim();
  if (v.length < 3 || v.length > 35) return false;
  return /^[A-Z0-9][A-Za-z0-9\-_]*$/.test(v);
}

/**
 * URL パスから製品番号（型番）を抽出する。
 * 例: /inzone/products/INZONE_H5/ → INZONE_H5
 * 例: /inzone/products/INZONE_H5/INZONE_H5_purchase/ → INZONE_H5
 * 例: /ps5/products/2025_shinseikatsu/CFI-2000B01_product/ → CFI-2000B01
 * 例: /xperia/xperia/xperia1m6/ → xperia1m6（Xperia 商品ページ）
 */
function extractModelFromUrl(urlStr) {
  try {
    const url = new URL(urlStr, location?.origin || "https://www.sony.jp");
    const path = url.pathname || "";

    // Xperia: /xperia/xperia/{model}/ または /xperia/xperia/{model}/spec.html 等
    const xperiaM = path.match(/\/xperia\/xperia\/([^/]+?)(?:\/|$)/);
    if (xperiaM && looksLikeModel(xperiaM[1])) {
      return xperiaM[1];
    }

    // /products/ 形式
    const m = path.match(/\/products\/([^/]+)(?:\/([^/]+))?\/?$/);
    if (!m) return null;

    const seg1 = m[1];
    const seg2 = m[2] || null;

    // seg1 が型番らしければ採用（INZONE_H5, ILCE-7M4 等）
    if (looksLikeModel(seg1)) {
      return seg1.replace(/_purchase$|_product$/i, "");
    }
    // seg2 があり型番らしければ採用（CFI-2000B01_product 等）
    if (seg2 && looksLikeModel(seg2)) {
      return seg2.replace(/_purchase$|_product$/i, "");
    }
    // seg1 をフォールバック（キャンペーン名等でない限り）
    if (seg1 && !/^\d{4}_/.test(seg1)) {
      return seg1.replace(/_purchase$|_product$/i, "");
    }
    return null;
  } catch {
    return null;
  }
}

function findJanCandidates(text) {
  const re = /\b(\d{13})\b/g;
  const out = new Set();
  let m;
  while ((m = re.exec(text)) !== null) out.add(m[1]);
  return [...out];
}

function extractFromDocument(doc = document) {
  const startedAt = nowIso();
  const urlStr = String(doc.location?.href || location?.href || "");

  // --- 型番: URL から優先、DOM に「型番」「モデル番号」等があれば採用 ---
  let model = extractModelFromUrl(urlStr);
  let modelSource = model ? "url path" : null;

  // DOM から型番を探す（pur.store 購入ページ、仕様テーブル、data 属性等）
  if (!model && doc.body) {
    // pur.store 購入ページ: .s5-ACTFOCUSPurchaseProductIntro__modelName span, data-owner-review-model-name
    const modelSpan = doc.querySelector(".s5-ACTFOCUSPurchaseProductIntro__modelName span");
    if (modelSpan?.textContent) {
      const v = normalizeText(modelSpan.textContent).replace(/\s+/g, "_");
      if (looksLikeModel(v)) {
        model = v;
        modelSource = ".s5-ACTFOCUSPurchaseProductIntro__modelName";
      }
    }
    if (!model) {
      const reviewEl = doc.querySelector("[data-owner-review-model-name]");
      const reviewModel = reviewEl?.getAttribute("data-owner-review-model-name");
      if (reviewModel) {
        const v = normalizeText(reviewModel).replace(/\s+/g, "_");
        if (looksLikeModel(v)) {
          model = v;
          modelSource = "data-owner-review-model-name";
        }
      }
    }
    if (!model) {
      const bodyText = normalizeText(doc.body.textContent || "");
      const kvPatterns = [
        { key: /型番[：:]\s*([A-Za-z0-9\-_\s]+)/i, source: "型番" },
        { key: /モデル番号[：:]\s*([A-Za-z0-9\-_\s]+)/i, source: "モデル番号" },
        { key: /品番[：:]\s*([A-Za-z0-9\-_\s]+)/i, source: "品番" },
      ];
      for (const { key, source } of kvPatterns) {
        const hit = bodyText.match(key);
        if (hit) {
          const v = normalizeText(hit[1]).replace(/\s+/g, "_");
          if (looksLikeModel(v)) {
            model = v;
            modelSource = source;
            break;
          }
        }
      }
    }
  }

  // --- 商品名（タイトル）---
  let title = null;
  let titleSource = null;

  // 1. h1（メイン見出し）
  const h1 = doc.querySelector("h1");
  if (h1?.textContent) {
    let t = normalizeText(h1.textContent);
    if (t && t.length > 2 && !/^選択|カート|購入手続き/i.test(t)) {
      t = t.replace(/\s*を購入\s*$/, "").trim();
      if (t) {
        title = t;
        titleSource = "h1";
      }
    }
  }
  // pur.store: .s5-ACTFOCUSPurchaseProductIntro__productName + __modelName
  if (!title) {
    const productName = doc.querySelector(".s5-ACTFOCUSPurchaseProductIntro__productName");
    const modelName = doc.querySelector(".s5-ACTFOCUSPurchaseProductIntro__modelName span");
    if (productName?.textContent && modelName?.textContent) {
      const pn = normalizeText(productName.textContent);
      const mn = normalizeText(modelName.textContent).replace(/\s*を購入\s*$/, "").trim();
      title = pn && mn ? pn + " " + mn : (mn || pn);
      titleSource = ".s5-ACTFOCUSPurchaseProductIntro";
    } else if (modelName?.textContent) {
      title = normalizeText(modelName.textContent).replace(/\s*を購入\s*$/, "").trim();
      titleSource = ".s5-ACTFOCUSPurchaseProductIntro__modelName";
    }
  }

  // 2. og:title
  if (!title) {
    const ogTitle = doc.querySelector('meta[property="og:title"]');
    if (ogTitle?.content) {
      title = normalizeText(ogTitle.content);
      titleSource = "og:title";
    }
  }

  // 3. document.title
  if (!title && doc.title) {
    title = normalizeText(doc.title);
    titleSource = "document.title";
  }

  // 4. URL パスから推測（INZONE_H5 → INZONE H5）
  if (!title && model) {
    title = model.replace(/_/g, " ");
    titleSource = "url (model)";
  }

  // --- JAN: ページ内に13桁があれば候補（Sony 公式では非掲載のことが多い） ---
  const bodyText = doc.body ? normalizeText(doc.body.textContent || "") : "";
  const janCandidates = findJanCandidates(bodyText);
  const jan = janCandidates[0] ?? null;

  return {
    source: "sony",
    extractedAt: startedAt,
    url: urlStr,
    asin: null,
    title: title || null,
    jan: jan || null,
    janCandidates,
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
window.TruthLayerSonyExtractor = {
  extract: () => extractFromDocument(document),
  _internal: { extractFromDocument, extractModelFromUrl },
};
