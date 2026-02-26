/**
 * サイドパネル: 比較元商品情報の表示 ＋ 楽天検索結果の表示。
 * Shadow DOM でラップして描画する。
 */
(function () {
  "use strict";
  try {
    const root = document.getElementById("root");
    if (!root) return;

  const host = document.createElement("div");
  root.appendChild(host);
  const shadow = host.attachShadow({ mode: "closed" });

  const style = document.createElement("style");
  style.textContent = `
    .panel { padding: 12px 16px; font-family: sans-serif; font-size: 14px; }
    .title { font-size: 1.1rem; font-weight: bold; margin-bottom: 10px; }
    .section { margin-bottom: 14px; }
    .section h2 { font-size: 0.95rem; margin: 0 0 6px 0; color: #333; }
    .meta { color: #555; margin-bottom: 4px; }
    .meta strong { color: #111; }
    .error, .noData { color: #c00; margin: 8px 0; }
    .noKeys { margin: 8px 0; }
    .noKeys a { color: #06c; }
    .refreshBtn { margin-top: 10px; padding: 8px 14px; font-size: 14px; cursor: pointer; }
    ul.items { list-style: none; padding: 0; margin: 0; }
    ul.items li { border-bottom: 1px solid #eee; padding: 8px 0; }
    ul.items li:last-child { border-bottom: none; }
    .itemName { font-weight: 500; }
    .itemPrice { color: #b12704; margin: 2px 0; }
    .itemUrl { font-size: 12px; }
    .itemUrl a { color: #06c; text-decoration: none; }
    .itemUrl a:hover { text-decoration: underline; }
    a.extLink { color: #06c; text-decoration: none; }
    a.extLink:hover { text-decoration: underline; }
    .loading { color: #666; }
    .searchCondition { margin-bottom: 8px; padding: 6px 8px; background: #f5f5f5; border-radius: 4px; font-size: 13px; color: #333; }
    .metaNote { color: #666; font-size: 12px; margin-top: 2px; }
    .metaWarn { color: #b45300; background: #fff8e6; padding: 6px 8px; border-radius: 4px; margin-top: 8px; font-size: 13px; }
    .priceSummary { background: #f0f8f0; border: 1px solid #c8e6c9; border-radius: 6px; padding: 10px 12px; margin-bottom: 12px; }
    .priceSummary h3 { margin: 0 0 8px 0; font-size: 0.9rem; color: #2e7d32; }
    .overallMin { font-size: 1.15rem; font-weight: bold; color: #1b5e20; margin-bottom: 8px; }
    .perSiteMin { font-size: 13px; color: #555; }
    .perSiteMin span { margin-right: 10px; }
    .itemsLimit { font-size: 12px; color: #666; margin-top: 4px; }
  `;
  shadow.appendChild(style);

  const panel = document.createElement("div");
  panel.className = "panel";
  shadow.appendChild(panel);

  function setContent(html) {
    panel.innerHTML = html;
  }

  function showLoading() {
    setContent('<div class="title">中古・逆探知</div><div class="loading">読み込み中…</div>');
  }

  function showNoData() {
    setContent(
      '<div class="title">中古・逆探知</div>' +
      '<div class="noData">このタブでは商品情報を取得できませんでした。Amazon・ヨドバシ・ビックカメラ・Apple公式・Sony Store・Dell・HP の商品ページで開いてください。</div>' +
      '<p><button type="button" id="refreshTabDataBtn" class="refreshBtn">更新して再取得</button></p>'
    );
    const btn = panel.querySelector("#refreshTabDataBtn");
    if (btn) btn.addEventListener("click", function () { showLoading(); doGetTabData(0); });
  }

  /** Apple 製品: タイトル→検索用製品番号は apple-product-map.js の getAppleSearchProductNumberFromTitle を使用 */
  const getAppleSearchProductNumberFromTitle = typeof window.getAppleSearchProductNumberFromTitle === "function"
    ? window.getAppleSearchProductNumberFromTitle
    : function () { return null; };

  /** タイトルから型番らしいパターン（英数字・スラッシュ等）を1件抽出。楽天検索用。 */
  function guessModelFromTitle(title) {
    if (!title || typeof title !== "string") return null;
    const t = title.trim();
    if (!t) return null;
    // Apple 系: MG684J/A, A2841, MK2E3J/A（英字+数字3桁以上+任意の/英字）
    const apple = t.match(/\b([A-Z]{1,3}\d{3,}[A-Z]?(?:\/[A-Z])?)\b/i);
    if (apple) return apple[1].replace(/\//g, "");
    // 一般: 英数字とハイフン・スラッシュの塊（2〜25文字）例: M221RO, ABC-123
    const general = t.match(/\b([A-Z0-9][A-Za-z0-9\-/]{2,24})\b/g);
    if (general && general.length > 0) {
      const withSlash = general.find(function (m) { return m.indexOf("/") !== -1; });
      if (withSlash) return withSlash.replace(/\//g, "");
      const withDigit = general.find(function (m) { return /\d/.test(m) && /[A-Za-z]/.test(m); });
      if (withDigit) return withDigit;
      return general[0].replace(/\//g, "");
    }
    return null;
  }

  /** 短い・汎用的なキーワードのとき、タイトルから検索用フレーズを生成する（例: phantom-s → ファイナルマウス スターライト ファントム） */
  const SHORT_KEYWORD_MAX_LEN = 12;
  function buildSearchPhraseFromTitle(title) {
    if (!title || typeof title !== "string") return null;
    let t = title
      .replace(/\s*\([^)]*\)\s*/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!t) return null;
    const maxChars = 28;
    if (t.length <= maxChars) return t;
    return t.slice(0, maxChars).trim();
  }

  /**
   * タイトルからローマ字・型番トークン（英数字・ハイフン・スラッシュ等 2文字以上）を抽出して検索キーワードにする。
   * イオシス等では「INZONE MSE-G500」のように会社名を除くローマ字の方がヒットしやすい傾向がある。
   * 例: "ソニー(SONY) ゲーミングマウス INZONE Mouse-A :MSE-G500" → "SONY INZONE Mouse-A MSE-G500"
   */
  const ROMAN_PHRASE_MAX_CHARS = 50;
  const ROMAN_PHRASE_MIN_LEN = 2;
  function buildRomanSearchPhraseFromTitle(title) {
    if (!title || typeof title !== "string") return null;
    const tokens = title.match(/[A-Za-z0-9\-/.]{2,}/g);
    if (!tokens || tokens.length === 0) return null;
    const phrase = tokens.join(" ").trim();
    if (phrase.length < ROMAN_PHRASE_MIN_LEN) return null;
    if (phrase.length <= ROMAN_PHRASE_MAX_CHARS) return phrase;
    return phrase.slice(0, ROMAN_PHRASE_MAX_CHARS).trim();
  }

  /** 番号の正規化（スラッシュ除去）で一致判定用 */
  function normalizeCode(s) {
    if (!s || typeof s !== "string") return "";
    return s.replace(/\//g, "").trim().toUpperCase();
  }

  const ITEMS_PER_SITE = 3;

  /** アクセサリー判定用パターン（比較元商品・検索結果の両方で使用） */
  const ACCESSORY_PATTERNS = [
    /ケーブル/i, /コード/i, /オーディオコード/i, /ヘッドホンケーブル/i,
    /互換性/i, /互換/i, /適合する/i, /適合/i, /対応品/i,
    /カバー/i, /ケース/i, /保護フィルム/i, /スタンド/i,
  ];

  /**
   * 比較元の商品がアクセサリーかどうかを判定する。
   * 商品タイトルにアクセサリーを示す語が含まれる場合 true。
   * @param {string} productTitle - ページから取得した商品タイトル
   * @returns {boolean}
   */
  function isProductAccessory(productTitle) {
    if (!productTitle || typeof productTitle !== "string") return false;
    return ACCESSORY_PATTERNS.some((re) => re.test(productTitle));
  }

  /**
   * 型番が小売サイトの商品名に載りにくい「内部コード」かどうか。
   * 例: AC16250, DC14250 など Dell の内部 SKU は楽天・じゃんぱら等の商品名に含まれないことが多い。
   * この場合、関連性判定では型番を必須にしない（検索キーワードのみで判定）。
   */
  function isRetailerUnfriendlyModel(modelNumber) {
    if (!modelNumber || typeof modelNumber !== "string") return false;
    const m = modelNumber.trim();
    if (m.length < 5 || m.length > 12) return false;
    return /^[A-Za-z0-9]+$/.test(m) && !/\s/.test(m);
  }

  /**
   * 検索キーワード・型番と商品名の関連性をチェック。
   * ケーブル・互換品など、本商品と無関係な安価な商品を最安値候補から除外する。
   * @param {string} itemName - 楽天等の商品名
   * @param {string} searchKeyword - 検索に使用したキーワード
   * @param {string} [modelNumber] - ページから取得した型番（オプション）
   * @param {boolean} [skipAccessoryExclusion] - true の場合、アクセサリー除外をスキップ（比較元がアクセサリーのとき）
   * @returns {boolean} - 本商品に関連する場合 true
   */
  function isItemRelevantToKeyword(itemName, searchKeyword, modelNumber, skipAccessoryExclusion) {
    if (!itemName || typeof itemName !== "string") return false;
    const name = String(itemName);
    const nameUpper = name.toUpperCase();

    // 1. アクセサリー除外（比較元がアクセサリーの場合はスキップ）
    // 例: 本体ページ閲覧時 → ケーブル等を除外 / ケーブルページ閲覧時 → 除外しない
    if (!skipAccessoryExclusion && ACCESSORY_PATTERNS.some((re) => re.test(name))) {
      return false;
    }

    // 2. キーワード・型番のトークンが商品名に含まれるか
    const tokens = [];
    if (searchKeyword && typeof searchKeyword === "string") {
      const kw = searchKeyword.trim().replace(/_/g, " ");
      tokens.push(...kw.split(/\s+/).filter((t) => t.length >= 2));
    }
    if (modelNumber && typeof modelNumber === "string") {
      const m = modelNumber.trim().replace(/_/g, " ");
      const modelTokens = m.split(/\s+/).filter((t) => t.length >= 2);
      if (!isRetailerUnfriendlyModel(modelNumber)) {
        tokens.push(...modelTokens);
      }
    }
    const generic = ["SONY", "APPLE", "FOR", "WITH", "THE", "AND", "USB", "HDMI"];
    const significant = [...new Set(tokens)].filter((t) => !generic.includes(t.toUpperCase()));
    if (significant.length === 0) return true;
    // 全トークン必須: INZONE H5 検索時に INZONE H7 を除外（H5 が含まれないため）
    return significant.every((t) => {
      const upper = t.toUpperCase();
      if (/^\d{2,4}$/.test(t)) {
        const escaped = t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        return new RegExp("(^|[^A-Za-z])" + escaped + "($|[^A-Za-z])", "i").test(name);
      }
      return nameUpper.includes(upper);
    });
  }

  function showProductAndRakuten(product, rakutenResult, searchKeyword, keywordSource, mappedProductNumber, iosysResult, janparaResult, pckoubouResult, sofmapResult) {
    const source = product.source === "amazon" ? "Amazon" : product.source === "yodobashi" ? "ヨドバシ" : product.source === "biccamera" ? "ビックカメラ" : product.source === "apple" ? "Apple" : product.source === "sony" ? "Sony Store" : product.source === "dell" ? "Dell" : product.source === "hp" ? "HP" : product.source || "—";
    const model = product.model || "—";
    const showAsin = !product.model && product.source === "amazon" && product.asin;
    const modelLabel = showAsin ? "型番 (ASIN)" : "型番";
    const modelValue = product.model || (showAsin ? product.asin : "") || "—";
    const title = product.title || "—";
    const jan = product.jan || "—";

    const pageModel = (product.model || "").trim();
    const mappedNumber = (mappedProductNumber || "").trim();
    const pageAndMappedMismatch = pageModel && mappedNumber && normalizeCode(pageModel) !== normalizeCode(mappedNumber);

    let productHtml =
      '<div class="title">中古・逆探知</div>' +
      '<div class="section">' +
      '<h2>比較元の商品</h2>' +
      '<div class="meta"><strong>' + escapeHtml(modelLabel) + ':</strong> ' + escapeHtml(modelValue) + '</div>' +
      '<div class="meta"><strong>JAN:</strong> ' + escapeHtml(String(jan)) + '</div>' +
      '<div class="meta"><strong>取得元:</strong> ' + escapeHtml(source) + '</div>' +
      '<div class="meta" style="margin-top:6px;">' + escapeHtml(truncate(title, 60)) + '</div>' +
      '</div>' +
      '<div class="section"><h2>楽天の検索結果</h2>';

    if (rakutenResult.noSearch) {
      productHtml += '<div class="meta">型番・JANが取得できなかったため、楽天検索は行っていません。製品番号を照合できませんでした。</div>';
    } else if (searchKeyword) {
      productHtml += '<div class="searchCondition"><strong>検索キーワード:</strong> ' + escapeHtml(searchKeyword) + '</div>';
      if (keywordSource === "guess") {
        productHtml += '<div class="meta metaNote">製品番号を照合できませんでした。</div>';
      } else if (keywordSource === "title_phrase") {
        productHtml += '<div class="meta metaNote">型番が短いため、商品名で検索しています。</div>';
      } else if (keywordSource === "roman_phrase") {
        productHtml += '<div class="meta metaNote">型番が短いため、タイトルのローマ字・型番で検索しています。</div>';
      }
    }

    if (pageAndMappedMismatch) {
      productHtml += '<div class="meta metaWarn">ページで取得した番号（' + escapeHtml(pageModel) + '）と、タイトルから照合した製品番号（' + escapeHtml(mappedNumber) + '）が一致していません。</div>';
    }

    // 各サイトの結果を集約（楽天・イオシス・じゃんぱら・パソコン工房・ソフマップ）
    const modelNum = (product.model || "").trim() || null;
    const viewingAccessory = isProductAccessory(product.title || "");
    const filterRelevant = (items) => {
      if (!items || items.length === 0) return items;
      if (!searchKeyword && !modelNum) return items;
      return items.filter((it) => isItemRelevantToKeyword(it.name, searchKeyword, modelNum, viewingAccessory));
    };
    const siteResults = [];
    if (!rakutenResult.noSearch && !rakutenResult.error && rakutenResult.items && rakutenResult.items.length > 0) {
      const relevantItems = filterRelevant(rakutenResult.items);
      const prices = relevantItems.map((it) => it.price).filter((p) => p != null && Number(p) >= 0);
      const minPrice = prices.length > 0 ? Math.min.apply(null, prices) : null;
      siteResults.push({
        siteId: "rakuten",
        siteName: "楽天",
        minPrice: minPrice,
        count: relevantItems.length,
        totalCount: rakutenResult.count ?? rakutenResult.items.length,
        items: relevantItems,
      });
    }
    if (iosysResult && !iosysResult.error && iosysResult.items && iosysResult.items.length > 0) {
      const relevantItems = filterRelevant(iosysResult.items);
      const prices = relevantItems.map((it) => it.price).filter((p) => p != null && p >= 0);
      const minPrice = prices.length > 0 ? Math.min.apply(null, prices) : null;
      siteResults.push({
        siteId: "iosys",
        siteName: "イオシス",
        minPrice: minPrice,
        count: relevantItems.length,
        items: relevantItems,
      });
    }
    if (janparaResult && !janparaResult.error && janparaResult.items && janparaResult.items.length > 0) {
      const relevantItems = filterRelevant(janparaResult.items);
      const prices = relevantItems.map((it) => it.price).filter((p) => p != null && p >= 0);
      const minPrice = prices.length > 0 ? Math.min.apply(null, prices) : null;
      siteResults.push({
        siteId: "janpara",
        siteName: "じゃんぱら",
        minPrice: minPrice,
        count: relevantItems.length,
        items: relevantItems,
      });
    }
    if (pckoubouResult && !pckoubouResult.error && pckoubouResult.items && pckoubouResult.items.length > 0) {
      const relevantItems = filterRelevant(pckoubouResult.items);
      const prices = relevantItems.map((it) => it.price).filter((p) => p != null && p >= 0);
      const minPrice = prices.length > 0 ? Math.min.apply(null, prices) : null;
      siteResults.push({
        siteId: "pckoubou",
        siteName: "パソコン工房",
        minPrice: minPrice,
        count: relevantItems.length,
        items: relevantItems,
      });
    }
    if (sofmapResult && !sofmapResult.error && sofmapResult.items && sofmapResult.items.length > 0) {
      const relevantItems = filterRelevant(sofmapResult.items);
      const prices = relevantItems.map((it) => it.price).filter((p) => p != null && p >= 0);
      const minPrice = prices.length > 0 ? Math.min.apply(null, prices) : null;
      siteResults.push({
        siteId: "sofmap",
        siteName: "ソフマップ",
        minPrice: minPrice,
        count: relevantItems.length,
        items: relevantItems,
      });
    }
    const overallMin = siteResults.length > 0 ? Math.min.apply(null, siteResults.map((s) => s.minPrice).filter((p) => p != null)) : null;
    const overallMinSite = overallMin != null ? siteResults.find((s) => s.minPrice === overallMin) : null;

    if (siteResults.length > 0 && overallMin != null) {
      productHtml += '<div class="priceSummary">';
      productHtml += '<h3>最安値</h3>';
      productHtml += '<div class="overallMin">全サイトの最安値: ¥' + Number(overallMin).toLocaleString() + '（' + escapeHtml(overallMinSite ? overallMinSite.siteName : "") + '）</div>';
      productHtml += '<div class="perSiteMin">各サイトの最安値: ';
      productHtml += siteResults.map(function (s) {
        return escapeHtml(s.siteName) + ' ¥' + (s.minPrice != null ? Number(s.minPrice).toLocaleString() : "—") + '（' + (s.count ?? 0) + '件）';
      }).join(' / ');
      productHtml += "</div></div>";
    }

    if (!rakutenResult.noSearch && rakutenResult.error === "NO_KEYS") {
      productHtml += '<div class="noKeys">楽天APIキーが未設定です。<a href="#" id="openOptions">拡張の設定</a>からキーを入力してください。</div>';
    } else if (!rakutenResult.noSearch && rakutenResult.error === "NO_REFERER_TAB") {
      const openUrl = (rakutenResult.message && rakutenResult.message.match(/https:\/\/[^\s)]+/)) ? rakutenResult.message.match(/https:\/\/[^\s)]+/)[0] : "";
      productHtml += '<div class="noKeys">' + escapeHtml(rakutenResult.message || "") + (openUrl ? ' <a href="' + escapeHtml(openUrl) + '" target="_blank" rel="noopener">このページを開く</a>' : "") + '</div>';
    } else if (!rakutenResult.noSearch && rakutenResult.error === "API_ERROR" && (rakutenResult.status === 503 || (rakutenResult.status >= 500 && rakutenResult.status < 600))) {
      const errorDetail = rakutenResult.body?.errors?.errorMessage || rakutenResult.body?.error_description || "";
      const detailMsg = errorDetail ? '<br><small style="color:#999;">詳細: ' + escapeHtml(String(errorDetail)) + '</small>' : "";
      productHtml += '<div class="error">楽天のサービスが一時的に利用できません。しばらく経ってからパネルを開き直すか、再読み込みしてください。' + detailMsg + '</div>';
    } else if (!rakutenResult.noSearch && rakutenResult.error) {
      productHtml += '<div class="error">' + escapeHtml(rakutenResult.message || "検索に失敗しました。") + '</div>';
    } else if (!rakutenResult.noSearch && (!rakutenResult.items || rakutenResult.items.length === 0)) {
      productHtml += '<div class="meta">該当する商品はありませんでした。（件数: ' + (rakutenResult.count || 0) + '）</div>';
    } else if (!rakutenResult.noSearch && rakutenResult.items && rakutenResult.items.length > 0) {
      const rakutenSite = siteResults.find((s) => s.siteId === "rakuten");
      const displayItems = rakutenSite && rakutenSite.items ? rakutenSite.items : rakutenResult.items;
      const totalHit = rakutenResult.count ?? rakutenResult.items.length;
      const maxItemsShow = ITEMS_PER_SITE;
      const sortedByPrice = displayItems.slice().sort(function (a, b) {
        const pa = a.price != null ? Number(a.price) : Infinity;
        const pb = b.price != null ? Number(b.price) : Infinity;
        return pa - pb;
      });
      const toShow = sortedByPrice.slice(0, maxItemsShow);
      const restCount = sortedByPrice.length - toShow.length;
      if (displayItems.length < totalHit) {
        productHtml += '<div class="meta">' + totalHit + ' 件中 ' + displayItems.length + ' 件が本商品と一致。価格順で上位 ' + toShow.length + ' 件を表示' + (restCount > 0 ? '（他' + restCount + '件）' : '') + '</div>';
      } else {
        productHtml += '<div class="meta">' + totalHit + ' 件中 価格順で上位 ' + toShow.length + ' 件を表示' + (restCount > 0 ? '（他' + restCount + '件）' : '') + '</div>';
      }
      productHtml += '<ul class="items">';
      toShow.forEach((item) => {
        const price = item.price != null ? "¥" + Number(item.price).toLocaleString() : "—";
        productHtml +=
          '<li>' +
          '<div class="itemName">' + escapeHtml(truncate(item.name, 80)) + '</div>' +
          '<div class="itemPrice">' + price + '</div>' +
          '<div class="itemUrl">' + (item.url ? '<a href="' + escapeHtml(item.url) + '" target="_blank" rel="noopener">楽天で詳細・価格を確認</a>' : '') + '</div>' +
          '</li>';
      });
      productHtml += "</ul>";
    }
    if (iosysResult && !iosysResult.error && iosysResult.items && iosysResult.items.length > 0) {
      const iosysSite = siteResults.find((s) => s.siteId === "iosys");
      const displayItems = iosysSite && iosysSite.items ? iosysSite.items : iosysResult.items;
      const totalHit = iosysResult.count ?? iosysResult.items.length;
      const maxItemsShow = ITEMS_PER_SITE;
      const sortedByPrice = displayItems.slice().sort(function (a, b) {
        const pa = a.price != null ? Number(a.price) : Infinity;
        const pb = b.price != null ? Number(b.price) : Infinity;
        return pa - pb;
      });
      const toShow = sortedByPrice.slice(0, maxItemsShow);
      const restCount = sortedByPrice.length - toShow.length;
      productHtml += '<div class="section" style="margin-top:14px;"><h2>イオシスの検索結果</h2>';
      if (displayItems.length < totalHit) {
        productHtml += '<div class="meta">' + totalHit + ' 件中 ' + displayItems.length + ' 件が本商品と一致。価格順で上位 ' + toShow.length + ' 件を表示' + (restCount > 0 ? '（他' + restCount + '件）' : '') + '</div>';
      } else {
        productHtml += '<div class="meta">' + totalHit + ' 件中 価格順で上位 ' + toShow.length + ' 件を表示' + (restCount > 0 ? '（他' + restCount + '件）' : '') + '</div>';
      }
      productHtml += '<ul class="items">';
      toShow.forEach((item) => {
        const price = item.price != null ? "¥" + Number(item.price).toLocaleString() : "—";
        productHtml +=
          '<li>' +
          '<div class="itemName">' + escapeHtml(truncate(item.name, 80)) + '</div>' +
          '<div class="itemPrice">' + price + '</div>' +
          '<div class="itemUrl">' + (item.url ? '<a href="' + escapeHtml(item.url) + '" target="_blank" rel="noopener">イオシスで詳細・価格を確認</a>' : '') + '</div>' +
          '</li>';
      });
      productHtml += "</ul></div>";
    }
    if (janparaResult && !janparaResult.error && janparaResult.items && janparaResult.items.length > 0) {
      const janparaSite = siteResults.find((s) => s.siteId === "janpara");
      const displayItems = janparaSite && janparaSite.items ? janparaSite.items : janparaResult.items;
      const totalHit = janparaResult.count ?? janparaResult.items.length;
      const maxItemsShow = ITEMS_PER_SITE;
      const sortedByPrice = displayItems.slice().sort(function (a, b) {
        const pa = a.price != null ? Number(a.price) : Infinity;
        const pb = b.price != null ? Number(b.price) : Infinity;
        return pa - pb;
      });
      const toShow = sortedByPrice.slice(0, maxItemsShow);
      const restCount = sortedByPrice.length - toShow.length;
      productHtml += '<div class="section" style="margin-top:14px;"><h2>じゃんぱらの検索結果</h2>';
      if (displayItems.length < totalHit) {
        productHtml += '<div class="meta">' + totalHit + ' 件中 ' + displayItems.length + ' 件が本商品と一致。価格順で上位 ' + toShow.length + ' 件を表示' + (restCount > 0 ? '（他' + restCount + '件）' : '') + '</div>';
      } else {
        productHtml += '<div class="meta">' + totalHit + ' 件中 価格順で上位 ' + toShow.length + ' 件を表示' + (restCount > 0 ? '（他' + restCount + '件）' : '') + '</div>';
      }
      productHtml += '<ul class="items">';
      toShow.forEach((item) => {
        const price = item.price != null ? "¥" + Number(item.price).toLocaleString() : "—";
        productHtml +=
          '<li>' +
          '<div class="itemName">' + escapeHtml(truncate(item.name, 80)) + '</div>' +
          '<div class="itemPrice">' + price + '</div>' +
          '<div class="itemUrl">' + (item.url ? '<a href="' + escapeHtml(item.url) + '" target="_blank" rel="noopener">じゃんぱらで詳細・価格を確認</a>' : '') + '</div>' +
          '</li>';
      });
      productHtml += "</ul></div>";
    } else if (janparaResult && (janparaResult.error || !janparaResult.items || janparaResult.items.length === 0)) {
      productHtml += '<div class="section" style="margin-top:14px;"><h2>じゃんぱらの検索結果</h2>';
      productHtml += '<p class="meta">取得できませんでした。</p>';
      productHtml += '<p><a href="https://www.janpara.co.jp/sale/search/result/?KEYWORDS=' + encodeURIComponent(searchKeyword || "") + '" target="_blank" rel="noopener">じゃんぱらで検索</a></p></div>';
    }
    if (pckoubouResult && !pckoubouResult.error && pckoubouResult.items && pckoubouResult.items.length > 0) {
      const pckoubouSite = siteResults.find((s) => s.siteId === "pckoubou");
      const displayItems = pckoubouSite && pckoubouSite.items ? pckoubouSite.items : pckoubouResult.items;
      const totalHit = pckoubouResult.count ?? pckoubouResult.items.length;
      const maxItemsShow = ITEMS_PER_SITE;
      const sortedByPrice = displayItems.slice().sort(function (a, b) {
        const pa = a.price != null ? Number(a.price) : Infinity;
        const pb = b.price != null ? Number(b.price) : Infinity;
        return pa - pb;
      });
      const toShow = sortedByPrice.slice(0, maxItemsShow);
      const restCount = sortedByPrice.length - toShow.length;
      productHtml += '<div class="section" style="margin-top:14px;"><h2>パソコン工房の検索結果</h2>';
      if (displayItems.length < totalHit) {
        productHtml += '<div class="meta">' + totalHit + ' 件中 ' + displayItems.length + ' 件が本商品と一致。価格順で上位 ' + toShow.length + ' 件を表示' + (restCount > 0 ? '（他' + restCount + '件）' : '') + '</div>';
      } else {
        productHtml += '<div class="meta">' + totalHit + ' 件中 価格順で上位 ' + toShow.length + ' 件を表示' + (restCount > 0 ? '（他' + restCount + '件）' : '') + '</div>';
      }
      productHtml += '<ul class="items">';
      toShow.forEach((item) => {
        const price = item.price != null ? "¥" + Number(item.price).toLocaleString() : "—";
        productHtml +=
          '<li>' +
          '<div class="itemName">' + escapeHtml(truncate(item.name, 80)) + '</div>' +
          '<div class="itemPrice">' + price + '</div>' +
          '<div class="itemUrl">' + (item.url ? '<a href="' + escapeHtml(item.url) + '" target="_blank" rel="noopener">パソコン工房で詳細・価格を確認</a>' : '') + '</div>' +
          '</li>';
      });
      productHtml += "</ul></div>";
    } else if (pckoubouResult && (pckoubouResult.error || !pckoubouResult.items || pckoubouResult.items.length === 0)) {
      productHtml += '<div class="section" style="margin-top:14px;"><h2>パソコン工房の検索結果</h2>';
      productHtml += '<p class="meta">取得できませんでした。</p>';
      productHtml += '<p><a href="https://www.pc-koubou.jp/user_data/search.php?q=' + encodeURIComponent(searchKeyword || "") + '" target="_blank" rel="noopener">パソコン工房で検索</a></p></div>';
    }
    if (sofmapResult && !sofmapResult.error && sofmapResult.items && sofmapResult.items.length > 0) {
      const sofmapSite = siteResults.find((s) => s.siteId === "sofmap");
      const displayItems = sofmapSite && sofmapSite.items ? sofmapSite.items : sofmapResult.items;
      const totalHit = sofmapResult.count ?? sofmapResult.items.length;
      const maxItemsShow = ITEMS_PER_SITE;
      const sortedByPrice = displayItems.slice().sort(function (a, b) {
        const pa = a.price != null ? Number(a.price) : Infinity;
        const pb = b.price != null ? Number(b.price) : Infinity;
        return pa - pb;
      });
      const norm = (s) => (s || "").trim().replace(/\s+/g, " ");
      const allSameName = sortedByPrice.length > 1 && sortedByPrice.every((it, i, arr) => norm(it.name) === norm(arr[0].name));
      const toShow = allSameName ? sortedByPrice.slice(0, 1) : sortedByPrice.slice(0, maxItemsShow);
      const restCount = sortedByPrice.length - toShow.length;
      productHtml += '<div class="section" style="margin-top:14px;"><h2>ソフマップの検索結果</h2>';
      if (displayItems.length < totalHit) {
        productHtml += '<div class="meta">' + totalHit + ' 件中 ' + displayItems.length + ' 件が本商品と一致。価格順で上位 ' + toShow.length + ' 件を表示' + (restCount > 0 ? '（他' + restCount + '件）' : '') + '</div>';
      } else {
        productHtml += '<div class="meta">' + totalHit + ' 件中 価格順で上位 ' + toShow.length + ' 件を表示' + (restCount > 0 ? '（他' + restCount + '件）' : '') + '</div>';
      }
      productHtml += '<ul class="items">';
      toShow.forEach((item) => {
        const price = item.price != null ? "¥" + Number(item.price).toLocaleString() : "—";
        productHtml +=
          '<li>' +
          '<div class="itemName">' + escapeHtml(truncate(item.name, 80)) + '</div>' +
          '<div class="itemPrice">' + price + '</div>' +
          '<div class="itemUrl">' + (item.url ? '<a href="' + escapeHtml(item.url) + '" target="_blank" rel="noopener">ソフマップで詳細・価格を確認</a>' : '') + '</div>' +
          '</li>';
      });
      productHtml += "</ul></div>";
    } else if (sofmapResult && (sofmapResult.error || !sofmapResult.items || sofmapResult.items.length === 0)) {
      productHtml += '<div class="section" style="margin-top:14px;"><h2>ソフマップの検索結果</h2>';
      productHtml += '<p class="meta">取得できませんでした。</p>';
      productHtml += '<p><a href="https://www.sofmap.com/search_result.aspx?keyword=' + encodeURIComponent(searchKeyword || "") + '" target="_blank" rel="noopener">ソフマップで検索</a></p></div>';
    }
    productHtml += "</div>";
    setContent(productHtml);

    const openOptions = shadow.querySelector("#openOptions");
    if (openOptions) {
      openOptions.addEventListener("click", (e) => {
        e.preventDefault();
        chrome.runtime.openOptionsPage();
      });
    }
  }

  function escapeHtml(s) {
    if (s == null) return "";
    const str = String(s);
    const div = document.createElement("div");
    div.textContent = str;
    return div.innerHTML;
  }
  function truncate(s, len) {
    if (!s) return "";
    return s.length <= len ? s : s.slice(0, len) + "…";
  }

  showLoading();

  function doGetTabData(retryCount) {
    const maxRetries = 2;
    retryCount = retryCount ?? 0;
    chrome.runtime.sendMessage({ type: "GET_TAB_DATA" }, (res) => {
      if (chrome.runtime.lastError) {
        const msg = chrome.runtime.lastError.message || "";
        const isReceivingEnd = /Receiving end does not exist|receiving end/i.test(msg);
        if (isReceivingEnd && retryCount < maxRetries) {
          setTimeout(() => doGetTabData(retryCount + 1), 400);
          return;
        }
        console.error("[TruthLayer] GET_TAB_DATA error:", chrome.runtime.lastError);
        setContent(
          '<div class="title">中古・逆探知</div>' +
          '<div class="error">通信エラー: ' + escapeHtml(msg || "不明なエラー") + "</div>"
        );
        return;
      }
      const product = res?.data ?? null;
      if (!product) {
        console.log("[TruthLayer] 商品情報が見つかりませんでした。res:", res);
        if (retryCount < 1) {
          setTimeout(function () { doGetTabData(retryCount + 1); }, 600);
          return;
        }
        showNoData();
        return;
      }
      console.log("[TruthLayer] 商品情報を取得しました:", product);
      const mappedProductNumber = getAppleSearchProductNumberFromTitle(product.title || "") || null;
      const fromModel = (product.model || "").trim() || null;
      const fromJan = (product.jan || "").trim() || null;
      const fromAppleMap = mappedProductNumber;
      const fromGuess = guessModelFromTitle(product.title || "") || null;
      let keyword = fromModel || fromJan || fromAppleMap || fromGuess || null;
      let keywordSource = keyword === fromModel ? "model" : keyword === fromJan ? "jan" : keyword === fromAppleMap ? "apple_map" : keyword === fromGuess ? "guess" : null;
      if (keyword && (keywordSource === "model" || keywordSource === "guess") && keyword.length <= SHORT_KEYWORD_MAX_LEN) {
        const romanPhrase = buildRomanSearchPhraseFromTitle(product.title || "");
        const titlePhrase = buildSearchPhraseFromTitle(product.title || "");
        if (romanPhrase && romanPhrase.length >= ROMAN_PHRASE_MIN_LEN) {
          keyword = romanPhrase;
          keywordSource = "roman_phrase";
        } else if (titlePhrase && titlePhrase.length > keyword.length) {
          keyword = titlePhrase;
          keywordSource = "title_phrase";
        }
      }
      if (keyword) {
        const send = (type, kw) => new Promise((resolve) => {
          chrome.runtime.sendMessage({ type, keyword: kw }, (r) => {
            if (chrome.runtime.lastError) resolve({ error: "NETWORK", message: chrome.runtime.lastError.message });
            else resolve(r || { error: "UNKNOWN" });
          });
        });
        Promise.all([
          send("SEARCH_RAKUTEN", keyword),
          send("SEARCH_IOSYS", keyword),
          send("SEARCH_JANPARA", keyword),
          send("SEARCH_PCKOUBOU", keyword),
          send("SEARCH_SOFMAP", keyword),
        ]).then(([rakutenResult, iosysResult, janparaResult, pckoubouResult, sofmapResult]) => {
          showProductAndRakuten(product, rakutenResult, keyword, keywordSource, mappedProductNumber, iosysResult, janparaResult, pckoubouResult, sofmapResult);
        });
      } else {
        showProductAndRakuten(product, { noSearch: true }, null, null, mappedProductNumber, null, null, null, null);
      }
    });
  }
  doGetTabData(0);
  } catch (err) {
    console.error("[TruthLayer] sidepanel error:", err);
    const root = document.getElementById("root");
    if (root) {
      root.innerHTML = "<div style=\"padding:12px;color:#c00;font-family:sans-serif;\">エラーが発生しました: " + String(err.message || err) + "</div>";
    }
  }
})();
