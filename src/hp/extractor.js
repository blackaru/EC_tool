/**
 * Truth Layer - HP 識別子抽出器（PoC）
 *
 * HP 日本サイト（jp.ext.hp.com）の商品ページで
 * 製品番号（型番）・商品名を抽出する。
 *
 * 抽出優先順位:
 *   型番: URL パス > h1 から型番パターン
 *   商品名: h1 > og:title > document.title > img alt
 *
 * 対象URL:
 *   - https://jp.ext.hp.com/notebooks/personal/*
 *   - https://jp.ext.hp.com/gaming/personal/*
 *   - https://jp.ext.hp.com/desktops/*
 *
 * 検証サンプル: sample/HP_PCpage_html.txt (OmniBook 7 Aero 13-bg)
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

/** 型番らしい形式か（13-bg, OmniBook 7 Aero 13-bg 等） */
function looksLikeModel(value) {
  if (!value || typeof value !== "string") return false;
  const v = value.trim();
  if (v.length < 2 || v.length > 60) return false;
  return /^[A-Za-z0-9][A-Za-z0-9\s\-_]*$/.test(v);
}

/**
 * URL パスから製品スラッグを抽出し、型番に変換する。
 * 例: /notebooks/personal/omnibook_7_aero_13_bg/ → OmniBook 7 Aero 13-bg
 * 例: /gaming/personal/omen_16_ce0000/ → Omen 16 CE0000
 */
function extractModelFromUrl(urlStr) {
  try {
    const url = new URL(urlStr, location?.origin || "https://jp.ext.hp.com");
    const path = url.pathname || "";

    // /notebooks/personal/{slug}/, /gaming/personal/{slug}/, /desktops/{slug}/
    const match =
      path.match(/\/(notebooks|gaming)\/personal\/([^/]+)(?:\/|$)/) ||
      path.match(/\/desktops\/([^/]+)(?:\/|$)/);
    if (!match) return null;

    const slug = (match[2] != null ? match[2] : (match[1] || "")).trim();
    if (!slug || slug === "omnibook_7" || (/^[a-z_]+$/.test(slug) && slug.length < 5)) return null;

    // omnibook_7_aero_13_bg → OmniBook 7 Aero 13-bg
    const display = slugToDisplayModel(slug);
    if (display && looksLikeModel(display)) return display;

    return null;
  } catch {
    return null;
  }
}

/**
 * HP スラッグを表示用型番に変換。
 * omnibook_7_aero_13_bg → OmniBook 7 Aero 13-bg
 * omen_16_ce0000 → Omen 16 CE0000
 */
function slugToDisplayModel(slug) {
  if (!slug || typeof slug !== "string") return null;
  const parts = slug.split("_").filter(Boolean);
  if (parts.length < 2) return null;

  const result = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    // 13_bg → 13-bg のみ結合（短い型番サフィックス）。7_aero は「7 Aero」のまま（小売サイトの表記に合わせる）
    if (/^\d+$/.test(p) && i + 1 < parts.length && /^[a-z]{1,2}$/i.test(parts[i + 1])) {
      result.push(p + "-" + parts[i + 1].toLowerCase());
      i++;
      continue;
    }
    if (/^\d+[a-z]$/i.test(p)) {
      const num = p.match(/^(\d+)/)?.[1] ?? "";
      result.push(num + "-" + p.slice(num.length).toLowerCase());
      continue;
    }
    if (/^\d+$/.test(p)) {
      result.push(p);
      continue;
    }
    result.push(p.charAt(0).toUpperCase() + p.slice(1).toLowerCase());
  }
  return result.join(" ");
}

/** h1 から「製品詳細」等を除去して商品名を取得 */
function cleanH1Title(text) {
  if (!text || typeof text !== "string") return null;
  let t = normalizeText(text);
  t = t.replace(/\s*製品詳細\s*/i, " ").trim();
  t = t.replace(/\s*（旧[^）]*）\s*/g, " ").trim();
  t = t.replace(/\s*\([^)]*\)\s*/g, " ").trim();
  return normalizeText(t) || null;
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

  // --- 型番: URL > h1 から型番パターン ---
  let model = extractModelFromUrl(urlStr);
  let modelSource = model ? "url path" : null;

  if (!model && doc.body) {
    const h1 = doc.querySelector("h1.head_h1, h1");
    const h1Text = h1?.textContent ? normalizeText(h1.textContent) : "";
    const modelMatch = h1Text.match(/(?:HP\s+)?(OmniBook\s+\d+\s+Aero\s+[\d\-a-z]+|Omen\s+\d+\s+[A-Za-z0-9\-]+|Pavilion\s+[A-Za-z0-9\s\-]+)/i);
    if (modelMatch && looksLikeModel(modelMatch[1])) {
      model = normalizeText(modelMatch[1]);
      modelSource = "h1";
    }
  }

  // --- 商品名: h1 > og:title > document.title > img alt ---
  let title = null;
  let titleSource = null;

  const h1 = doc.querySelector("h1.head_h1, h1");
  if (h1?.textContent) {
    const t = cleanH1Title(h1.textContent);
    if (t && t.length > 2 && !/^選択|カート|購入手続き/i.test(t)) {
      title = t;
      titleSource = "h1";
    }
  }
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
    const img = doc.querySelector(".main_product_img img[alt], .product_gallery_v2--open img[alt]");
    if (img?.alt) {
      title = normalizeText(img.alt);
      titleSource = "img alt";
    }
  }
  if (!title && model) {
    title = "HP " + model;
    titleSource = "url (model)";
  }

  // --- JAN ---
  const bodyText = doc.body ? normalizeText(doc.body.textContent || "") : "";
  const janCandidates = findJanCandidates(bodyText);
  const jan = janCandidates[0] ?? null;

  return {
    source: "hp",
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

window.TruthLayerHPExtractor = {
  extract: () => extractFromDocument(document),
  _internal: { extractFromDocument, extractModelFromUrl },
};
