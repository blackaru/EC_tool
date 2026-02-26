/**
 * Truth Layer - Amazon 識別子抽出器（PoC）
 *
 * - ブラウザコンテキスト（コンテンツスクリプト / devtools コンソール）で動作
 * - ユーザー追跡は行わず、ネットワークアクセスも行わない
 *
 * 抽出優先順位（仕様参照）:
 *   JAN > モデル/型番 > ASIN > タイトル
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

function getAsinFromUrl(urlStr) {
  try {
    const url = new URL(urlStr, location.origin);
    // /dp/ASIN または /gp/product/ASIN の形式に対応
    const m =
      url.pathname.match(/\/dp\/([A-Z0-9]{10})(?:[/?]|$)/i) ||
      url.pathname.match(/\/gp\/product\/([A-Z0-9]{10})(?:[/?]|$)/i);
    return m ? m[1].toUpperCase() : null;
  } catch {
    return null;
  }
}

function buildKeyValueMapFromTables(doc, tableIds) {
  /** @type {Record<string, { value: string, source: string }>} */
  const map = {};

  for (const id of tableIds) {
    const table = doc.getElementById(id);
    if (!table) continue;

    const rows = table.querySelectorAll("tr");
    for (const row of rows) {
      const th = row.querySelector("th");
      const td = row.querySelector("td");
      if (!th || !td) continue;

      const key = normalizeText(th.textContent);
      const value = normalizeText(td.textContent);
      if (!key || !value) continue;

      // 「ソースに近い」決定的な結果のため、最初の一致のみ採用
      if (!map[key]) map[key] = { value, source: `#${id}` };
    }
  }

  return map;
}

function pickFirstValue(map, keys) {
  for (const k of keys) {
    if (map[k]?.value) return { key: k, ...map[k] };
  }
  return null;
}

function findJanCandidates(text) {
  // 13桁の数字。前後のスペース・ハイフンは許容しつつ、生の桁のみをキャプチャ
  const re = /\b(\d{13})\b/g;
  const out = new Set();
  let m;
  // eslint-disable-next-line no-cond-assign
  while ((m = re.exec(text)) !== null) out.add(m[1]);
  return [...out];
}

/** 説明文っぽい値か（製品番号・モデル番号ではなく長い説明のとき true） */
function isDescriptiveModelValue(value) {
  if (!value || typeof value !== "string") return false;
  const t = value.trim();
  if (t.length <= 15) return false;
  if (/^[A-Z0-9\/\-]+$/i.test(t)) return false; // 英数字・スラッシュのみなら番号とみなす
  return true;
}

/** Apple モデル番号（A2782 等）または機種番号（MMYC3J/A）をテキストから1件抽出。イオシス等の検索用 */
function extractAppleModelNumber(text) {
  if (!text || typeof text !== "string") return null;
  const t = text.trim();
  // 機種番号: MMYC3J/A, MK2E3J/A 等（英字1-3 + 数字 + 英字0-1 + / + 英字）
  const part = t.match(/\b([A-Z]{1,3}\d{3,}[A-Z]?\/[A-Z])\b/i);
  if (part) return part[1].trim();
  // モデル番号: A2782, A2841 等（A + 4桁数字）
  const model = t.match(/\b(A\d{4})\b/i);
  if (model) return model[1].trim();
  return null;
}

function extractFromDocument(doc = document) {
  const startedAt = nowIso();

  // --- ASIN ---
  const asinFromHidden = normalizeText(doc.querySelector('input#ASIN[name="ASIN"]')?.value);
  const asinFromUrl = getAsinFromUrl(String(doc.location?.href || location.href));
  const asin = (asinFromHidden || asinFromUrl || null)?.toUpperCase?.() ?? null;

  // --- タイトル ---
  const titleFromHidden = normalizeText(doc.querySelector('input[name="productTitle"]')?.value);
  const titleFromSpan = normalizeText(doc.querySelector("#productTitle")?.textContent);
  const title = titleFromHidden || titleFromSpan || null;

  // --- 詳細テーブル ---
  const kv = buildKeyValueMapFromTables(doc, [
    "productDetails_detailBullets_sections1",
    "productDetails_techSpec_section_1",
    "productDetails_techSpec_section_2",
  ]);

  // --- モデル／参照候補（Apple: 機種番号 MMYC3J/A, モデル番号 A2782 等）---
  const modelHit = pickFirstValue(kv, [
    "機種番号",
    "モデル番号",
    "商品モデル番号",
    "製品型番",
    "型番",
    "Item model number",
    "Model Number",
    "製造元リファレンス",
    "Manufacturer Reference",
    "Manufacturer reference",
    "Part Number",
  ]);
  // 製造元リファレンス等が長文の場合、Appleモデル番号 A2782 / 機種番号 MMYC3J/A を抽出
  const appleModelFromValue = modelHit?.value && extractAppleModelNumber(modelHit.value);
  let modelResolved = (appleModelFromValue || modelHit?.value || null)?.trim() || null;
  // 説明文のみの値（例: "SIMフリー iPhone SE3 第3世代 64GB"）は model に使わない。タイトルからの製品番号照合に任せる
  if (modelResolved && !appleModelFromValue && isDescriptiveModelValue(modelResolved)) {
    modelResolved = null;
  }

  // --- JAN 候補（ラベル優先、その後セクション全体スキャン） ---
  const janHit = pickFirstValue(kv, ["JAN", "JANコード", "バーコード", "EAN", "UPC"]);
  const janFromLabel = janHit ? findJanCandidates(janHit.value) : [];

  // フォールバック: 該当セクションのテキストのみスキャン（高速化のため全文はスキャンしない）
  const detailsSectionText = normalizeText(
    [
      doc.getElementById("productDetails_detailBullets_sections1")?.textContent,
      doc.getElementById("productDetails_techSpec_section_1")?.textContent,
      doc.getElementById("productDetails_techSpec_section_2")?.textContent,
    ].filter(Boolean).join(" ")
  );
  const janFromSection = findJanCandidates(detailsSectionText);

  const janCandidates = [...new Set([...janFromLabel, ...janFromSection])];
  const jan = janCandidates[0] ?? null;

  // 詳細セクション全文から Apple モデル番号を探す（別ラベルで掲載されている場合のフォールバック）
  if (!modelResolved && detailsSectionText) {
    const fromSection = extractAppleModelNumber(detailsSectionText);
    if (fromSection) modelResolved = fromSection;
  }

  return {
    source: "amazon",
    extractedAt: startedAt,
    url: String(doc.location?.href || location.href),
    asin: asin || null,
    title,
    jan,
    janCandidates,
    model: modelResolved ?? null,
    modelSource: modelHit?.source ?? null,
    modelLabel: modelHit?.key ?? null,
    evidence: {
      asin: asinFromHidden ? "input#ASIN" : asinFromUrl ? "url:/dp/<ASIN>" : null,
      title: titleFromHidden ? 'input[name="productTitle"]' : titleFromSpan ? "#productTitle" : null,
      tables: Object.keys(kv).slice(0, 50), // 安全のため上限
    },
  };
}

// devtools での手動テスト用に公開
// 使用例: TruthLayerAmazonExtractor.extract()
window.TruthLayerAmazonExtractor = {
  extract: () => extractFromDocument(document),
  _internal: { extractFromDocument },
};

