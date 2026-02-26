/**
 * Truth Layer - ビックカメラ.com 識別子抽出器（PoC）
 *
 * - ブラウザコンテキスト（コンテンツスクリプト / devtools コンソール）で動作
 * - ユーザー追跡は行わず、ネットワークアクセスも行わない
 *
 * 抽出優先順位（仕様参照）:
 *   JAN > モデル/型番 > 商品コード(GOODS_NO) > タイトル
 *
 * 想定DOM構造（sample/BC_*.txt に基づく）:
 *   - h1#PROD-CURRENT-NAME: 商品名（タイトル）
 *   - 「基本情報」h3 直後の table: th=商品名/型番/JAN 等の td 値
 *   - input[name="GOODS_NO"]: ビックカメラ商品コード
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

/** 「基本情報」の直後にある table から th/td の Key-Value を構築 */
function buildKeyValueFromBasicInfo(doc) {
  /** @type {Record<string, { value: string, source: string }>} */
  const map = {};
  const h3s = doc.querySelectorAll("h3");
  let basicTable = null;
  for (const h3 of h3s) {
    if (normalizeText(h3.textContent) === "基本情報") {
      let next = h3.nextElementSibling;
      while (next) {
        if (next.tagName === "TABLE") {
          basicTable = next;
          break;
        }
        next = next.nextElementSibling;
      }
      break;
    }
  }
  if (!basicTable) return map;

  const rows = basicTable.querySelectorAll("tbody tr, tr");
  for (const row of rows) {
    const th = row.querySelector("th");
    const td = row.querySelector("td");
    if (!th || !td) continue;
    const key = normalizeText(th.textContent);
    const value = normalizeText(td.textContent);
    if (!key || !value) continue;
    if (!map[key]) map[key] = { value, source: "基本情報テーブル" };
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
  const re = /\b(\d{13})\b/g;
  const out = new Set();
  let m;
  while ((m = re.exec(text)) !== null) out.add(m[1]);
  return [...out];
}

/** 商品名から末尾の型番らしき英数字を1件だけ返す（フォールバック用） */
function guessModelFromTitle(title) {
  if (!title || typeof title !== "string") return null;
  const t = normalizeText(title);
  const m = t.match(/\s+([A-Z0-9][A-Za-z0-9\-]{1,30})$/);
  return m ? m[1] : null;
}

function extractFromDocument(doc = document) {
  const startedAt = nowIso();
  const urlStr = String(doc.location?.href || location.href);

  // --- 商品名（タイトル）: h1#PROD-CURRENT-NAME 優先、基本情報の「商品名」で補完 ---
  const titleFromH1 = normalizeText(
    doc.querySelector("h1#PROD-CURRENT-NAME")?.textContent
  );
  const kv = buildKeyValueFromBasicInfo(doc);
  const titleFromTable = pickFirstValue(kv, ["商品名"]);
  const title = titleFromH1 || titleFromTable?.value || null;

  // --- 型番: 基本情報テーブル「型番」→ 商品名末尾推測 ---
  const modelHit = pickFirstValue(kv, ["型番", "モデル番号", "品番"]);
  const modelFromTitle = guessModelFromTitle(title);
  const model = modelHit?.value ?? modelFromTitle ?? null;
  const modelSource = modelHit ? modelHit.source : modelFromTitle ? "title:suffix" : null;
  const modelLabel = modelHit ? modelHit.key : (modelFromTitle ? "（商品名末尾より推測）" : null);

  // --- JAN: 基本情報に「JAN」行があれば採用、なければページ内13桁候補をスキャン（任意） ---
  const janHit = pickFirstValue(kv, ["JAN", "JANコード", "バーコード", "EAN"]);
  const janFromLabel = janHit ? findJanCandidates(janHit.value) : [];
  const bcsFeature = doc.getElementById("bcs_feature");
  const specText = bcsFeature ? normalizeText(bcsFeature.textContent) : "";
  const janFromSection = findJanCandidates(specText);
  const janCandidates = [...new Set([...janFromLabel, ...janFromSection])];
  const jan = janCandidates[0] ?? null;

  // --- ビックカメラ商品コード（サイト固有ID） ---
  const goodsNoInput = doc.querySelector('input[name="GOODS_NO"]');
  const goodsNo = goodsNoInput ? normalizeText(goodsNoInput.getAttribute("value")) : null;

  return {
    source: "biccamera",
    extractedAt: startedAt,
    url: urlStr,
    title: title || null,
    jan: jan || null,
    janCandidates,
    model: model || null,
    modelSource,
    modelLabel,
    goodsNo: goodsNo || null,
    evidence: {
      title: titleFromH1 ? "h1#PROD-CURRENT-NAME" : titleFromTable ? "基本情報.商品名" : null,
      specKeys: Object.keys(kv).slice(0, 20),
    },
  };
}

// devtools での手動テスト用に公開
window.TruthLayerBiccameraExtractor = {
  extract: () => extractFromDocument(document),
  _internal: { extractFromDocument },
};
