/**
 * Truth Layer - Dell 識別子抽出器（PoC）
 *
 * Dell 日本サイト（www.dell.com/ja-jp/shop）の商品ページで
 * 製品番号（型番）・商品名を抽出する。
 *
 * 抽出優先順位:
 *   型番: URL > MarketingUdo.PRODUCT > data-product-variant > DOM「モデル」
 *   商品名: data-rewards.productName > og:title > document.title > h1
 *
 * 対象URL:
 *   - https://www.dell.com/ja-jp/shop/.../spd/{model}-laptop
 *   - https://www.dell.com/ja-jp/shop/.../spd/alienware-aurora-ac16250-gaming-laptop
 *
 * 検証サンプル: sample/DELL_PCpage_html.txt (Alienware Aurora AC16250)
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

/** 型番らしい形式か（DC14250, XPS-13-9345, xd8960npndp001 等） */
function looksLikeModel(value) {
  if (!value || typeof value !== "string") return false;
  const v = value.trim();
  if (v.length < 3 || v.length > 40) return false;
  return /^[A-Za-z0-9][A-Za-z0-9\-_]*$/.test(v);
}

/**
 * URL パスから製品番号（型番）を抽出する。
 * 例: /spd/dell-dc14250-laptop → DC14250
 * 例: /spd/xps-13-9345-laptop → XPS-13-9345
 * 例: /spd/alienware-aurora-ac16250-gaming-laptop → AC16250
 */
function extractModelFromUrl(urlStr) {
  try {
    const url = new URL(urlStr, location?.origin || "https://www.dell.com");
    const path = url.pathname || "";

    const spdMatch = path.match(/\/spd\/([^/]+)(?:\/|$)/);
    if (!spdMatch) return null;

    let slug = spdMatch[1];
    const suffix = slug.replace(/-laptop$|-desktop$|-monitor$|-all-in-one$|-workstation$|-gaming-laptop$/i, "");
    if (!suffix) return null;

    // dell-dc14250 → DC14250
    const dellPrefix = suffix.match(/^dell-(.+)$/i);
    if (dellPrefix && looksLikeModel(dellPrefix[1])) {
      return dellPrefix[1].toUpperCase();
    }

    // alienware-aurora-ac16250 → AC16250
    const alienwareMatch = suffix.match(/^alienware-[a-z]+-([a-z0-9]+)$/i);
    if (alienwareMatch && looksLikeModel(alienwareMatch[1])) {
      return alienwareMatch[1].toUpperCase();
    }

    // xps-13-9345, xps-16-9640, xps-8960 → XPS-13-9345
    if (looksLikeModel(suffix)) {
      return suffix.replace(/^xps-/i, "XPS-");
    }

    return null;
  } catch {
    return null;
  }
}

/** MarketingUdo スクリプトから PRODUCT を抽出 */
function extractProductFromMarketingUdo(doc) {
  const html = doc.documentElement?.outerHTML ?? doc.body?.innerHTML ?? "";
  const m = html.match(/"PRODUCT"\s*:\s*"([^"]+)"/);
  if (m && m[1]) return m[1].trim();
  const scripts = doc.querySelectorAll("script:not([src])");
  for (const s of scripts) {
    const m2 = s.textContent?.match(/"PRODUCT"\s*:\s*"([^"]+)"/);
    if (m2 && m2[1]) return m2[1].trim();
  }
  return null;
}

/** PRODUCT slug から型番を導出（alienware-aurora-ac16250-gaming-laptop → AC16250） */
function slugToModel(slug) {
  if (!slug || typeof slug !== "string") return null;
  const s = slug.trim();
  const suffix = s.replace(/-laptop$|-desktop$|-monitor$|-all-in-one$|-workstation$|-gaming-laptop$/i, "");
  const alienwareMatch = suffix.match(/^alienware-[a-z]+-([a-z0-9]+)$/i);
  if (alienwareMatch && looksLikeModel(alienwareMatch[1])) return alienwareMatch[1].toUpperCase();
  const dellMatch = suffix.match(/^dell-(.+)$/i);
  if (dellMatch && looksLikeModel(dellMatch[1])) return dellMatch[1].toUpperCase();
  if (looksLikeModel(suffix)) return suffix.replace(/^xps-/i, "XPS-");
  return null;
}

/** data-rewards 属性から productName を抽出 */
function extractProductNameFromDataRewards(doc) {
  const el = doc.querySelector(".upd-rewards-mfe[data-rewards], [data-rewards]");
  const raw = el?.getAttribute("data-rewards");
  if (!raw) return null;
  try {
    const obj = JSON.parse(raw.replace(/&quot;/g, '"'));
    const items = obj?.items;
    if (Array.isArray(items) && items[0]?.productName) {
      return normalizeText(items[0].productName);
    }
  } catch {
    /* ignore */
  }
  return null;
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

  // --- 型番: URL > MarketingUdo.PRODUCT > data-product-variant > DOM「モデル」---
  let model = extractModelFromUrl(urlStr);
  let modelSource = model ? "url path" : null;

  if (!model) {
    const productSlug = extractProductFromMarketingUdo(doc);
    if (productSlug) {
      const m = slugToModel(productSlug);
      if (m) {
        model = m;
        modelSource = "MarketingUdo.PRODUCT";
      }
    }
  }
  if (!model && doc.body) {
    const variantEl = doc.querySelector("[data-product-variant], [data-mediagalleryid]");
    const slug = variantEl?.getAttribute("data-product-variant") ?? variantEl?.getAttribute("data-mediagalleryid");
    if (slug) {
      const m = slugToModel(slug);
      if (m) {
        model = m;
        modelSource = "data-product-variant";
      }
    }
  }
  if (!model && doc.body) {
    const bodyText = normalizeText(doc.body.textContent || "");
    const modelMatch = bodyText.match(/モデル[：:]\s*([A-Za-z0-9\-_]+)/i);
    if (modelMatch && looksLikeModel(modelMatch[1])) {
      model = modelMatch[1].trim();
      modelSource = "モデル";
    }
  }
  if (!model && doc.body) {
    const bodyText = normalizeText(doc.body.textContent || "");
    const kvPatterns = [
      { key: /型番[：:]\s*([A-Za-z0-9\-_\s]+)/i, source: "型番" },
      { key: /製品番号[：:]\s*([A-Za-z0-9\-_\s]+)/i, source: "製品番号" },
    ];
    for (const { key, source } of kvPatterns) {
      const hit = bodyText.match(key);
      if (hit) {
        const v = normalizeText(hit[1]).replace(/\s+/g, "-");
        if (looksLikeModel(v)) {
          model = v;
          modelSource = source;
          break;
        }
      }
    }
  }

  // --- 商品名: data-rewards.productName > og:title > document.title > h1 ---
  let title = extractProductNameFromDataRewards(doc);
  let titleSource = title ? "data-rewards.productName" : null;

  if (!title) {
    const ogTitle = doc.querySelector('meta[property="og:title"]');
    if (ogTitle?.content) {
      title = normalizeText(ogTitle.content);
      titleSource = "og:title";
    }
  }
  if (!title && doc.title) {
    title = normalizeText(doc.title);
    titleSource = "document.title";
  }
  if (!title) {
    const h1 = doc.querySelector("h1");
    if (h1?.textContent) {
      const t = normalizeText(h1.textContent);
      if (t && t.length > 2 && !/^選択|カート|購入手続き|夢中になれる/i.test(t)) {
        title = t;
        titleSource = "h1";
      }
    }
  }
  if (!title && model) {
    title = model.replace(/-/g, " ");
    titleSource = "url (model)";
  }

  // --- JAN ---
  const bodyText = doc.body ? normalizeText(doc.body.textContent || "") : "";
  const janCandidates = findJanCandidates(bodyText);
  const jan = janCandidates[0] ?? null;

  return {
    source: "dell",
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

window.TruthLayerDellExtractor = {
  extract: () => extractFromDocument(document),
  _internal: { extractFromDocument, extractModelFromUrl },
};
