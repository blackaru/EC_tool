/**
 * Apple 製品名（タイトル）→ 検索用製品番号（機種番号・部品番号）マッピング
 *
 * イオシス等で「機種名」だとヒットが曖昧なため、製品番号（例: MMYC3J/A）で検索する際に使用。
 * タイトルに含まれる製品名と照合し、該当する製品番号を返す。
 *
 * 並び順: 必ず「より具体的な機種」を先に（例: iPhone 16 Pro Max → iPhone 16 Pro → iPhone 16）
 * 出典: [iPhoneの製品番号/部品番号 モデル一覧](https://www.apollomaniacs.com/ipod/ifamily_partnumber_iphone.htm)
 * 同一機種で複数製品番号がある場合は日本向け(Jp)の代表1つを採用。
 * 海外向け(US/HK等)のマッピングは現状含めていない。日本EC・イオシス利用が主であればJpのみで十分。必要に応じて同一機種に複数 region を追加可能。
 */
(function (global) {
  "use strict";

  var APPLE_PRODUCT_MAP = [
    // --- iPhone 17 シリーズ ---
    { patterns: [/iPhone\s*17\s*Pro\s*Max/i], productNumber: "MFY84J/A" },
    { patterns: [/iPhone\s*17\s*Pro(?!\s*Max)/i], productNumber: "MG854J/A" },
    { patterns: [/iPhone\s*17(?!\s*Pro)/i], productNumber: "MG684J/A" },
    // --- iPhone Air ---
    { patterns: [/iPhone\s*Air\s*\(?2025\)?/i], productNumber: "MG284J/A" },
    // --- iPhone 16 シリーズ ---
    { patterns: [/iPhone\s*16\s*Pro\s*Max/i], productNumber: "MYWG3J/A" },
    { patterns: [/iPhone\s*16\s*Pro(?!\s*Max)/i], productNumber: "MYMV3J/A" },
    { patterns: [/iPhone\s*16\s*Plus/i], productNumber: "MXVA3J/A" },
    { patterns: [/iPhone\s*16\s*e\b/i], productNumber: "MD1Q4J/A" },
    { patterns: [/iPhone\s*16(?!\s*Pro|\s*Plus|\s*e\b)/i], productNumber: "MYDQ3J/A" },
    // --- iPhone 15 シリーズ ---
    { patterns: [/iPhone\s*15\s*Pro\s*Max/i], productNumber: "MU6P3J/A" },
    { patterns: [/iPhone\s*15\s*Pro(?!\s*Max)/i], productNumber: "MTU73J/A" },
    { patterns: [/iPhone\s*15\s*Plus/i], productNumber: "MU083J/A" },
    { patterns: [/iPhone\s*15(?!\s*Pro|\s*Plus)/i], productNumber: "MTMH3J/A" },
    // --- iPhone 14 シリーズ ---
    { patterns: [/iPhone\s*14\s*Pro\s*Max/i], productNumber: "MQ963J/A" },
    { patterns: [/iPhone\s*14\s*Pro(?!\s*Max)/i], productNumber: "MPXU3J/A" },
    { patterns: [/iPhone\s*14\s*Plus/i], productNumber: "MQ4A3J/A" },
    { patterns: [/iPhone\s*14(?!\s*Pro|\s*Plus)/i], productNumber: "MPUD3J/A" },
    // --- iPhone SE ---
    { patterns: [/iPhone\s*SE\s*[（(]?\s*第\s*3\s*世代\s*[)）]?/i, /iPhone\s*SE\s*3\b/i], productNumber: "MMYC3J/A" },
    { patterns: [/iPhone\s*SE\s*[（(]?\s*第\s*2\s*世代\s*[)）]?/i, /iPhone\s*SE\s*2\b/i], productNumber: "MX9R2J/A" },
    { patterns: [/iPhone\s*SE\s*[（(]?\s*第\s*1\s*世代\s*[)）]?/i, /iPhone\s*SE(?!\s*[23]|\s*[（(]\s*第)/i], productNumber: "MP822J/A" },
    // --- iPhone 13 シリーズ ---
    { patterns: [/iPhone\s*13\s*Pro\s*Max/i], productNumber: "MLJ43J/A" },
    { patterns: [/iPhone\s*13\s*Pro(?!\s*Max)/i], productNumber: "MLUE3J/A" },
    { patterns: [/iPhone\s*13\s*mini/i], productNumber: "MLJC3J/A" },
    { patterns: [/iPhone\s*13(?!\s*Pro|\s*mini)/i], productNumber: "MLNC3J/A" },
    // --- iPhone 12 シリーズ ---
    { patterns: [/iPhone\s*12\s*Pro\s*Max/i], productNumber: "MGCU3J/A" },
    { patterns: [/iPhone\s*12\s*Pro(?!\s*Max)/i], productNumber: "MGM53J/A" },
    { patterns: [/iPhone\s*12\s*mini/i], productNumber: "MGA03J/A" },
    { patterns: [/iPhone\s*12(?!\s*Pro|\s*mini)/i], productNumber: "MGHN3J/A" },
    // --- iPhone 11 シリーズ ---
    { patterns: [/iPhone\s*11\s*Pro\s*Max/i], productNumber: "MWHH2J/A" },
    { patterns: [/iPhone\s*11\s*Pro(?!\s*Max)/i], productNumber: "MWC22J/A" },
    { patterns: [/iPhone\s*11(?!\s*Pro)/i], productNumber: "MWLT2J/A" },
    // --- iPhone XS / XR / X ---
    { patterns: [/iPhone\s*XS\s*Max/i], productNumber: "MT6Q2J/A" },
    { patterns: [/iPhone\s*XS(?!\s*Max)/i], productNumber: "MTAW2J/A" },
    { patterns: [/iPhone\s*XR/i], productNumber: "MT002J/A" },
    { patterns: [/iPhone\s*X(?!\s*S|\s*R)/i], productNumber: "MQAX2J/A" },
    // --- iPhone 8 / 7 ---
    { patterns: [/iPhone\s*8\s*Plus/i], productNumber: "MQ9K2J/A" },
    { patterns: [/iPhone\s*8(?!\s*Plus)/i], productNumber: "MQ782J/A" },
    { patterns: [/iPhone\s*7\s*Plus/i], productNumber: "MNR92J/A" },
    { patterns: [/iPhone\s*7(?!\s*Plus)/i], productNumber: "MNCE2J/A" },
    // --- iPhone 6s / 6 ---
    { patterns: [/iPhone\s*6s\s*Plus/i], productNumber: "MKU12J/A" },
    { patterns: [/iPhone\s*6s(?!\s*Plus)/i], productNumber: "MKQJ2J/A" },
    { patterns: [/iPhone\s*6\s*Plus/i], productNumber: "MGA82J/A" },
    { patterns: [/iPhone\s*6(?!\s*s|\s*Plus)/i], productNumber: "MG472J/A" },
    // --- iPhone 5s / 5c / 5 ---
    { patterns: [/iPhone\s*5s/i], productNumber: "ME332J/A" },
    { patterns: [/iPhone\s*5c/i], productNumber: "ME544J/A" },
    { patterns: [/iPhone\s*5(?!\s*s|\s*c)/i], productNumber: "MD297J/A" },
    // --- iPhone 4S / 4 ---
    { patterns: [/iPhone\s*4s/i], productNumber: "MD235J/A" },
    { patterns: [/iPhone\s*4(?!\s*s)/i], productNumber: "MD128J/A" },
    // --- iPhone 3GS / 3G / 初代 ---
    { patterns: [/iPhone\s*3GS/i], productNumber: "MC637J/A" },
    { patterns: [/iPhone\s*3G/i], productNumber: "MB489J/A" },
    { patterns: [/iPhone(?!\s*\d)/i], productNumber: "MA712LL/A" },
  ];

  /**
   * タイトルから Apple 製品を判定し、検索用製品番号（例: MMYC3J/A）を1つ返す。
   * @param {string} title - 商品タイトル
   * @returns {string|null} 製品番号（例: "MMYC3J/A"）または null
   */
  function getAppleSearchProductNumberFromTitle(title) {
    if (!title || typeof title !== "string") return null;
    var t = title.replace(/\s+/g, " ").trim();
    if (!t) return null;
    for (var i = 0; i < APPLE_PRODUCT_MAP.length; i++) {
      var entry = APPLE_PRODUCT_MAP[i];
      for (var j = 0; j < entry.patterns.length; j++) {
        if (entry.patterns[j].test(t)) return entry.productNumber;
      }
    }
    return null;
  }

  global.APPLE_PRODUCT_MAP = APPLE_PRODUCT_MAP;
  global.getAppleSearchProductNumberFromTitle = getAppleSearchProductNumberFromTitle;
})(typeof window !== "undefined" ? window : typeof self !== "undefined" ? self : this);
