/**
 * Truth Layer - ヨドバシ.com 識別子抽出器（PoC）
 *
 * - ブラウザコンテキスト（コンテンツスクリプト / devtools コンソール）で動作
 * - ユーザー追跡は行わず、ネットワークアクセスも行わない
 *
 * 抽出優先順位（仕様参照）:
 *   JAN > モデル/型番 > ヨドバシSKU > タイトル
 */

function normalizeText(s) {
  return String(s ?? "")
    .replace(/\u200e|\u200f/g, "") // 左→右／右→左マーク（LRM/RLM）
    .replace(/\s+/g, " ")
    .trim();
}

function nowIso() {
  return new Date().toISOString();
}

/** ヨドバシの商品URLから SKU（商品コード）を取得 */
function getSkuFromUrl(urlStr) {
  try {
    const url = new URL(urlStr, location.origin);
    const m = url.pathname.match(/\/product\/(\d+)(?:\/|$)/);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

/** 商品スペックのテーブル群（.specTbl）から th/td の Key-Value を構築 */
function buildKeyValueMapFromSpecTables(doc) {
  /** @type {Record<string, { value: string, source: string }>} */
  const map = {};
  const specArea = doc.getElementById("js_specArea") || doc.querySelector(".pdContainer .specBox");
  if (!specArea) return map;

  const tables = specArea.querySelectorAll("table.specTbl");
  let tableIndex = 0;
  for (const table of tables) {
    const rows = table.querySelectorAll("tr");
    for (const row of rows) {
      const th = row.querySelector("th");
      const td = row.querySelector("td");
      if (!th || !td) continue;

      const key = normalizeText(th.textContent);
      const value = normalizeText(td.textContent);
      if (!key || !value) continue;

      if (!map[key]) map[key] = { value, source: `.specTbl[${tableIndex}]` };
    }
    tableIndex += 1;
  }
  return map;
}

function pickFirstValue(map, keys) {
  for (const k of keys) {
    if (map[k]?.value) return { key: k, ...map[k] };
  }
  return null;
}

/** 13桁数字（JAN候補）をテキストから抽出 */
function findJanCandidates(text) {
  const re = /\b(\d{13})\b/g;
  const out = new Set();
  let m;
  // eslint-disable-next-line no-cond-assign
  while ((m = re.exec(text)) !== null) out.add(m[1]);
  return [...out];
}

/** 商品名から末尾の型番らしき英数字を1件だけ返す（フォールバック用） */
function guessModelFromTitle(title) {
  if (!title || typeof title !== "string") return null;
  const t = normalizeText(title);
  // 末尾の英数字の塊（2文字以上、よくある型番パターン）
  const m = t.match(/\s+([A-Z0-9][A-Za-z0-9\-]{1,30})$/);
  return m ? m[1] : null;
}

function extractFromDocument(doc = document) {
  const startedAt = nowIso();
  const urlStr = String(doc.location?.href || location.href);

  // --- ヨドバシ SKU ---
  const skuFromInput = normalizeText(
    doc.querySelector('form#FavoriteProduct input[name="cartInSKU"]')?.value
  );
  const skuFromData = doc.querySelector("#pinfo_table [data-sku]")?.getAttribute("data-sku")?.trim();
  const skuFromUrl = getSkuFromUrl(urlStr);
  const sku = skuFromInput || skuFromData || skuFromUrl || null;

  // --- 商品名（タイトル） ---
  const titleFromP = normalizeText(
    doc.querySelector("#pinfo_table .variationBox .pTitle .pTitleText:not(.fontB)")?.textContent
  );
  const titleFromImg = normalizeText(doc.querySelector("#mainImg")?.getAttribute("alt"));
  const title = titleFromP || titleFromImg || null;

  // --- 商品スペック（仕様テーブル） ---
  const kv = buildKeyValueMapFromSpecTables(doc);

  // --- モデル／型番候補（仕様ラベルから） ---
  const modelHit = pickFirstValue(kv, [
    "型番",
    "製品型番",
    "モデル番号",
    "商品モデル番号",
    "品番",
    "製造元リファレンス",
  ]);

  // --- JAN 候補（ラベル優先、その後スペック全体をスキャン） ---
  const janHit = pickFirstValue(kv, ["JAN", "JANコード", "バーコード", "EAN", "UPC"]);
  const janFromLabel = janHit ? findJanCandidates(janHit.value) : [];

  const specAreaEl = doc.getElementById("js_specArea");
  const specSectionText = specAreaEl ? normalizeText(specAreaEl.textContent) : "";
  const janFromSection = findJanCandidates(specSectionText);

  const janCandidates = [...new Set([...janFromLabel, ...janFromSection])];
  const jan = janCandidates[0] ?? null;

  // 型番が仕様に無い場合は商品名末尾から推測（フォールバック）
  const modelFromTitle = guessModelFromTitle(title);
  const model = modelHit?.value ?? modelFromTitle ?? null;
  const modelSource = modelHit ? modelHit.source : modelFromTitle ? "title:suffix" : null;
  const modelLabel = modelHit?.key ?? (modelFromTitle ? "（商品名末尾より推測）" : null);

  return {
    source: "yodobashi",
    extractedAt: startedAt,
    url: urlStr,
    sku: sku || null,
    title: title || null,
    jan: jan || null,
    janCandidates,
    model: model || null,
    modelSource,
    modelLabel,
    evidence: {
      sku: skuFromInput ? "form#FavoriteProduct input[name=cartInSKU]" : skuFromData ? "#pinfo_table [data-sku]" : skuFromUrl ? "url:/product/<SKU>/" : null,
      title: titleFromP ? "#pinfo_table .pTitleText" : titleFromImg ? "#mainImg[alt]" : null,
      specKeys: Object.keys(kv).slice(0, 50),
    },
  };
}

// devtools での手動テスト用に公開
// 使用例: TruthLayerYodobashiExtractor.extract()
window.TruthLayerYodobashiExtractor = {
  extract: () => extractFromDocument(document),
  _internal: { extractFromDocument },
};
