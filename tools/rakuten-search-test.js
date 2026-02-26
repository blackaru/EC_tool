/**
 * 楽天商品検索API 疎通確認用スクリプト
 *
 * 型番 or JAN をキーワードに1回検索し、レスポンスを表示する。
 * .env ファイル（プロジェクト直下）があれば読み込む。なければ環境変数を使用。
 *
 * Usage:
 *   1. .env.example をコピーして .env を作成し、値を入力
 *   2. node tools/rakuten-search-test.js
 *   3. または node tools/rakuten-search-test.js "M-XGM30BBSKABK"
 *
 * キーワードを省略した場合は "マウス" で検索します。
 */

const fs = require("node:fs");
const path = require("node:path");

// プロジェクト直下の .env を読み込み（あれば）
const envPath = path.join(__dirname, "..", ".env");
if (fs.existsSync(envPath)) {
  let content = fs.readFileSync(envPath, "utf8");
  content = content.replace(/^\uFEFF/, ""); // BOM 除去
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq > 0) {
      const key = trimmed.slice(0, eq).trim();
      let value = trimmed.slice(eq + 1).trim();
      value = value.replace(/^["']|["']$/g, ""); // 前後の " または ' を除去
      if (value && !process.env[key]) process.env[key] = value;
    }
  }
}

const APPLICATION_ID = process.env.RAKUTEN_APPLICATION_ID;
const ACCESS_KEY = process.env.RAKUTEN_ACCESS_KEY;
// 許可されたWebサイトに登録したURL（403 REFERRER_MISSING 対策）。例: https://blackaru.github.io/
const REFERER = process.env.RAKUTEN_REFERER || "";

// デバッグ: 読み込み状況のみ表示（キーの中身は出さない）
console.log(".env 読み込み: APPLICATION_ID", APPLICATION_ID ? `設定済み (${String(APPLICATION_ID).length}文字)` : "未設定");
console.log(".env 読み込み: ACCESS_KEY", ACCESS_KEY ? `設定済み (${String(ACCESS_KEY).length}文字)` : "未設定");
console.log(".env 読み込み: REFERER", REFERER ? "設定済み" : "未設定（403 になる場合は RAKUTEN_REFERER を設定）");
console.log("");

const keyword = process.argv[2] || "マウス";
// テストフォームと同じエンドポイント（openapi.rakuten.co.jp）
const baseUrl = "https://openapi.rakuten.co.jp/ichibams/api/IchibaItem/Search/20220601";

function buildUrl() {
  const params = new URLSearchParams({
    applicationId: APPLICATION_ID,
    accessKey: ACCESS_KEY,
    keyword: keyword,
    format: "json",
    formatVersion: "2",
    hits: "5",
  });
  return `${baseUrl}?${params.toString()}`;
}

async function main() {
  if (!APPLICATION_ID || !ACCESS_KEY) {
    console.error("環境変数を設定してください:");
    console.error("  RAKUTEN_APPLICATION_ID=あなたのアプリID");
    console.error("  RAKUTEN_ACCESS_KEY=あなたのアクセスキー");
    process.exitCode = 1;
    return;
  }

  const url = buildUrl();
  console.log("検索キーワード:", keyword);
  console.log("リクエストURL (applicationId/accessKey は伏せます):", url.replace(/applicationId=[^&]+/, "applicationId=***").replace(/accessKey=[^&]+/, "accessKey=***"));
  console.log("");

  try {
    const headers = {};
    if (REFERER) {
      headers.Referer = REFERER;
      // Origin はスキーム＋ホストのみ（パスなし）。楽天が両方見ている場合がある
      try {
        const u = new URL(REFERER);
        headers.Origin = `${u.protocol}//${u.host}`;
      } catch (_) {}
    }
    const res = await fetch(url, { headers });
    const data = await res.json();

    if (!res.ok) {
      console.error("HTTP", res.status, res.statusText);
      console.error(JSON.stringify(data, null, 2));
      if (res.status === 400 && data.error === "wrong_parameter") {
        console.error("");
        console.error("※ applicationId または accessKey が正しくありません。");
        console.error("  .env の値が楽天デベロッパーで表示されているものと一致するか、");
        console.error("  再発行した場合は新しいID・キーに更新しているか確認してください。");
      }
      if (res.status === 403 && data.errors?.errorMessage?.includes("REFERRER")) {
        console.error("");
        console.error("※ Referer が不足しています。.env に RAKUTEN_REFERER を追加してください。");
        console.error("  例: RAKUTEN_REFERER=https://blackaru.github.io/");
        console.error("  （楽天の「許可されたWebサイト」に登録したURLと一致させる）");
      }
      process.exitCode = 1;
      return;
    }

    if (data.error) {
      console.error("API エラー:", data.error);
      process.exitCode = 1;
      return;
    }

    const count = data.count ?? 0;
    const rawItems = data.Items ?? [];
    // formatVersion=2 なら itemName 直下、1 なら Item 内
    const items = rawItems.map((it) => it.Item ?? it);

    console.log("【疎通成功】");
    console.log("検索結果件数:", count);
    console.log("取得件数 (hits):", items.length);
    console.log("");

    items.forEach((item, i) => {
      console.log(`--- 商品 ${i + 1} ---`);
      console.log("  商品名:", item.itemName ?? "(なし)");
      console.log("  価格:", item.itemPrice != null ? `¥${Number(item.itemPrice).toLocaleString()}` : "(なし)");
      console.log("  URL:", item.itemUrl ?? "(なし)");
    });
  } catch (e) {
    console.error("リクエスト失敗:", e.message);
    process.exitCode = 1;
  }
}

main();
