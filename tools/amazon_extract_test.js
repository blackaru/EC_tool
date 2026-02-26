/**
 * Local extraction sanity-check using saved HTML files.
 *
 * This is a rough test harness (regex-based) to validate:
 * - ASIN can be extracted
 * - productTitle can be extracted
 * - model/reference can be extracted from the known tables
 *
 * Usage (PowerShell):
 *   node .\tools\amazon_extract_test.js
 *   node .\tools\amazon_extract_test.js .\some_page_html.txt
 */

const fs = require("node:fs");
const path = require("node:path");

function normalizeText(s) {
  return String(s ?? "")
    .replace(/\u200e|\u200f/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function extractAsin(html) {
  const m = html.match(/<input[^>]+id="ASIN"[^>]+value="([A-Z0-9]{10})"/i);
  return m ? m[1].toUpperCase() : null;
}

function extractProductTitle(html) {
  const m = html.match(/<input[^>]+name="productTitle"[^>]+value="([^"]+)"/i);
  return m ? normalizeText(m[1]) : null;
}

function extractTableValueByLabel(html, tableId, label) {
  // Find the table chunk (best-effort; html is huge).
  const tableRe = new RegExp(
    `<table[^>]+id="${tableId}"[\\s\\S]*?<\\/table>`,
    "i"
  );
  const t = html.match(tableRe);
  if (!t) return null;
  const tableHtml = t[0];

  // Find a <th>LABEL</th> followed by a <td>VALUE</td>
  const rowRe = new RegExp(
    `<th[^>]*>\\s*${label.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\$&")}\\s*<\\/th>[\\s\\S]*?<td[^>]*>([\\s\\S]*?)<\\/td>`,
    "i"
  );
  const m = tableHtml.match(rowRe);
  if (!m) return null;

  // Strip tags inside td
  const raw = m[1].replace(/<[^>]+>/g, " ");
  return normalizeText(raw);
}

function extractModel(html) {
  // Priority: 製品型番 > 商品モデル番号 > 製造元リファレンス
  const candidates = [
    ["productDetails_techSpec_section_1", "製品型番"],
    ["productDetails_detailBullets_sections1", "商品モデル番号"],
    ["productDetails_detailBullets_sections1", "製造元リファレンス"],
  ];
  for (const [tableId, label] of candidates) {
    const v = extractTableValueByLabel(html, tableId, label);
    if (v) return { label, value: v, tableId };
  }
  return null;
}

function main(paths) {
  if (!paths.length) {
    // Avoid PowerShell argument encoding issues with Japanese filenames by auto-discovery.
    const cwd = process.cwd();
    const discovered = fs
      .readdirSync(cwd)
      .filter((n) => /page_html\.txt$/i.test(n))
      .map((n) => path.join(cwd, n));

    if (!discovered.length) {
      console.error("No *page_html.txt files found in current directory.");
      process.exitCode = 2;
      return;
    }

    paths = discovered;
  }

  for (const p of paths) {
    const html = fs.readFileSync(p, "utf8");
    const asin = extractAsin(html);
    const title = extractProductTitle(html);
    const model = extractModel(html);

    console.log("===", p, "===");
    console.log({ asin, title, model });
    console.log();
  }
}

main(process.argv.slice(2));

