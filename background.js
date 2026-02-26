/**
 * - 拡張アイコンクリックでサイドパネルを開く
 * - コンテンツスクリプトからの抽出データを tabId と URL で保持
 * - サイドパネルからの GET_TAB_DATA / SEARCH_RAKUTEN を処理
 *
 * 注意: RAKUTEN_ACCESS_KEY や Authorization は絶対に console.log に含めないこと。
 */

const tabDataStore = new Map();
const tabDataStoreByUrl = new Map();
const tabIdToUrlKey = new Map();

function normalizeUrlForKey(url) {
  if (!url || typeof url !== "string") return "";
  try {
    const u = url.replace(/#.*$/, "").replace(/\/+$/, "") || url;
    return u;
  } catch {
    return url;
  }
}

chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch((err) => console.error("[TruthLayer] setPanelBehavior:", err));

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "EXTRACTED_DATA") {
    const tabId = sender.tab?.id;
    const data = message.data;
    if (data) {
      const payload = { ...data, receivedAt: Date.now() };
      const urlKey = normalizeUrlForKey(data.url || sender.tab?.url || "");
      if (tabId != null) {
        tabDataStore.set(tabId, payload);
        if (urlKey) tabIdToUrlKey.set(tabId, urlKey);
      }
      if (urlKey) tabDataStoreByUrl.set(urlKey, payload);
      console.log("[TruthLayer] EXTRACTED_DATA 受信: tabId=" + tabId + ", url=" + (urlKey ? "あり" : "なし"));
    } else {
      console.warn("[TruthLayer] EXTRACTED_DATA 受信失敗: tabId=" + tabId + ", data存在=" + !!data);
    }
    sendResponse({ ok: true });
    return true;
  }

  if (message.type === "GET_TAB_DATA") {
    let responded = false;
    const safeSend = (payload) => {
      if (responded) return;
      responded = true;
      try {
        sendResponse(payload);
      } catch (e) {
        console.warn("[TruthLayer] GET_TAB_DATA sendResponse:", e?.message);
      }
    };
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tab = tabs[0];
      const tabId = tab?.id;
      let data = tabId != null ? tabDataStore.get(tabId) : null;
      if (!data && tab?.url) {
        data = tabDataStoreByUrl.get(normalizeUrlForKey(tab.url)) || null;
        if (data && tabId != null) tabDataStore.set(tabId, data);
      }
      console.log("[TruthLayer] GET_TAB_DATA: tabId=" + tabId + ", data=" + (data ? "あり" : "なし"));
      safeSend({ data: data ?? null });
    });
    return true;
  }

  if (message.type === "SEARCH_RAKUTEN") {
    const keyword = message.keyword || "";
    let responded = false;
    const safeSend = (payload) => {
      if (responded) return;
      responded = true;
      try {
        sendResponse(payload);
      } catch (e) {
        console.warn("[TruthLayer] SEARCH_RAKUTEN sendResponse:", e?.message);
      }
    };
    chrome.storage.local.get(
      ["RAKUTEN_APPLICATION_ID", "RAKUTEN_ACCESS_KEY", "RAKUTEN_REFERER"],
      async (keys) => {
        const appId = keys.RAKUTEN_APPLICATION_ID;
        const accessKey = keys.RAKUTEN_ACCESS_KEY;
        const referer = (keys.RAKUTEN_REFERER || "").trim();
        if (!appId || !accessKey) {
          safeSend({ error: "NO_KEYS", message: "楽天APIキーが未設定です。オプションで設定してください。" });
          return;
        }
        if (!referer) {
          safeSend({ error: "NO_REFERER", message: "オプションで「RAKUTEN_REFERER」を設定してください。" });
          return;
        }
        let refererOrigin = referer;
        try {
          const u = new URL(referer);
          refererOrigin = u.origin;
        } catch (_) { }
        const params = new URLSearchParams({
          applicationId: appId,
          accessKey: accessKey,
          keyword: keyword,
          format: "json",
          formatVersion: "2",
          hits: "10",
        });
        const url = `https://openapi.rakuten.co.jp/ichibams/api/IchibaItem/Search/20220601?${params.toString()}`;
        const logUrl = url.replace(/applicationId=[^&]+/, "applicationId=***").replace(/accessKey=[^&]+/, "accessKey=***");
        console.log("[TruthLayer] 楽天API: 許可サイトのタブで fetch します", { url: logUrl, keyword: keyword });

        const tabs = await new Promise((resolve) => chrome.tabs.query({ url: refererOrigin + "/*" }, resolve));
        const tab = tabs && tabs[0];
        if (!tab || !tab.id) {
          safeSend({
            error: "NO_REFERER_TAB",
            message: "楽天APIを利用するには、許可したWebサイト（" + refererOrigin + "）をいずれかのタブで開いてください。",
          });
          return;
        }
        try {
          const results = await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            func: (apiUrl) => fetch(apiUrl).then((r) => r.json()),
            args: [url],
          });
          const frameResult = results && results[0];
          if (!frameResult || frameResult.result === undefined) {
            const err = frameResult && frameResult.error && frameResult.error.message;
            safeSend({ error: "NETWORK", message: err || "許可サイトでの fetch に失敗しました。" });
            return;
          }
          const json = frameResult.result;
          console.log("[TruthLayer] 楽天APIレスポンス:", {
            status: json.errorCode ? "error" : "ok",
            errorBody: json.errors || json.error || null,
          });
          if (json.errorCode || json.error) {
            const status = json.errorCode || 0;
            let msg = json.errorMessage || json.error_description || "検索に失敗しました。";
            if (status === 403) msg = "Referer/Origin の設定を確認してください。";
            else if (status === 503 || (status >= 500 && status < 600)) msg = "楽天のサービスが一時的に利用できません。しばらく経ってからお試しください。";
            safeSend({ error: "API_ERROR", status: status, body: json, message: msg });
            return;
          }
          const count = json.count ?? 0;
          const rawItems = json.Items ?? [];
          const items = rawItems.map((it) => it.Item ?? it).map((item) => ({
            name: item.itemName ?? "",
            price: item.itemPrice != null ? Number(item.itemPrice) : null,
            url: item.itemUrl ?? "",
          }));
          safeSend({ count, items });
        } catch (e) {
          safeSend({ error: "NETWORK", message: e.message });
        }
      }
    );
    return true;
  }

  if (message.type === "SEARCH_IOSYS") {
    const keyword = (message.keyword || "").trim();
    let responded = false;
    const safeSend = (payload) => {
      if (responded) return;
      responded = true;
      try {
        sendResponse(payload);
      } catch (e) {
        console.warn("[TruthLayer] SEARCH_IOSYS sendResponse:", e?.message);
      }
    };
    if (!keyword) {
      safeSend({ error: "NO_KEYWORD", message: "検索キーワードがありません。" });
      return true;
    }
    const url = "https://iosys.co.jp/items?q=" + encodeURIComponent(keyword) + "&not=&min=0&max=&ryl=&rml=&ryh=&rmh=";
    (async () => {
      try {
        const res = await fetch(url, {
          method: "GET",
          credentials: "omit",
          headers: {
            Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "ja,en;q=0.9",
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
            Referer: "https://iosys.co.jp/",
          },
        });
        if (!res.ok) {
          safeSend({ error: "HTTP", status: res.status, message: "イオシスの検索に失敗しました。" });
          return;
        }
        const html = await res.text();
        const parsed = parseIosysSearchResultHtml(html);
        const prices = parsed.items.map((it) => it.price).filter((p) => p != null && p >= 0);
        const minPrice = prices.length > 0 ? Math.min(...prices) : null;
        safeSend({ count: parsed.count, items: parsed.items, minPrice });
      } catch (e) {
        safeSend({ error: "NETWORK", message: e?.message || "イオシスへの接続に失敗しました。" });
      }
    })();
    return true;
  }

  if (message.type === "SEARCH_JANPARA") {
    const keyword = (message.keyword || "").trim();
    let responded = false;
    const safeSend = (payload) => {
      if (responded) return;
      responded = true;
      try {
        sendResponse(payload);
      } catch (e) {
        console.warn("[TruthLayer] SEARCH_JANPARA sendResponse:", e?.message);
      }
    };
    if (!keyword) {
      safeSend({ error: "NO_KEYWORD", message: "検索キーワードがありません。" });
      return true;
    }
    const url = "https://www.janpara.co.jp/sale/search/result/?KEYWORDS=" + encodeURIComponent(keyword);
    (async () => {
      try {
        const res = await fetch(url, {
          method: "GET",
          credentials: "omit",
          headers: {
            Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "ja,en;q=0.9",
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
            Referer: "https://www.janpara.co.jp/",
          },
        });
        if (!res.ok) {
          safeSend({ error: "HTTP", status: res.status, message: "じゃんぱらの検索に失敗しました。" });
          return;
        }
        const html = await res.text();
        const parsed = parseJanparaSearchResultHtml(html);
        const prices = parsed.items.map((it) => it.price).filter((p) => p != null && p >= 0);
        const minPrice = prices.length > 0 ? Math.min(...prices) : null;
        safeSend({ count: parsed.count, items: parsed.items, minPrice });
      } catch (e) {
        safeSend({ error: "NETWORK", message: e?.message || "じゃんぱらへの接続に失敗しました。" });
      }
    })();
    return true;
  }

  if (message.type === "SEARCH_PCKOUBOU") {
    const keyword = (message.keyword || "").trim();
    let responded = false;
    const safeSend = (payload) => {
      if (responded) return;
      responded = true;
      try { sendResponse(payload); } catch (e) { console.warn("[TruthLayer] SEARCH_PCKOUBOU sendResponse:", e?.message); }
    };
    if (!keyword) {
      safeSend({ error: "NO_KEYWORD", message: "検索キーワードがありません。" });
      return true;
    }
    const url = "https://www.pc-koubou.jp/user_data/search.php?q=" + encodeURIComponent(keyword) + "&cache_t=60";
    const pckoubouHeaders = {
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
      "Accept-Language": "ja,en;q=0.9",
      "Sec-Fetch-Dest": "document",
      "Sec-Fetch-Mode": "navigate",
      "Sec-Fetch-Site": "none",
      "Sec-Fetch-User": "?1",
      "Upgrade-Insecure-Requests": "1",
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      Referer: "https://www.pc-koubou.jp/",
      Origin: "https://www.pc-koubou.jp",
    };
    (async () => {
      try {
        const res = await fetch(url, {
          method: "GET",
          credentials: "include",
          headers: pckoubouHeaders,
        });
        if (!res.ok) {
          console.log("[TruthLayer] パソコン工房: HTTP " + res.status);
          safeSend({ error: "HTTP", status: res.status, message: "パソコン工房の検索に失敗しました。" });
          return;
        }
        let html = await res.text();
        const hasSearchResult = /search-result--\d+/.test(html);
        const hasProductId = /\/products\/detail\.php\?product_id=/.test(html);
        const hasPriceNum = /price--num/.test(html);
        console.log("[TruthLayer] パソコン工房: status=" + res.status + " htmlLen=" + (html && html.length) + " 検索結果ブロック=" + hasSearchResult + " product_id=" + hasProductId + " price--num=" + hasPriceNum);
        let parsed = parsePckoubouSearchResultHtml(html);
        if (parsed.items.length === 0) {
          const tabs = await new Promise((r) => chrome.tabs.query({ url: ["https://www.pc-koubou.jp/*", "https://pc-koubou.jp/*"] }, r));
          const tab = tabs && tabs[0];
          if (tab && tab.id) {
            console.log("[TruthLayer] パソコン工房: 既存タブで再取得 tabId=" + tab.id);
            try {
              const result = await chrome.scripting.executeScript({
                target: { tabId: tab.id },
                func: (u) => fetch(u, { credentials: "include" }).then((r) => (r.ok ? r.text() : Promise.reject(new Error("HTTP " + r.status)))),
                args: [url],
              });
              if (result && result[0] && result[0].result) {
                parsed = parsePckoubouSearchResultHtml(result[0].result);
                console.log("[TruthLayer] パソコン工房: タブ経由で items=" + parsed.items.length);
              }
            } catch (e) {
              console.warn("[TruthLayer] パソコン工房 タブ経由取得失敗:", e?.message);
            }
          }
          if (parsed.items.length === 0) {
            console.log("[TruthLayer] パソコン工房: 新規タブでページ読み込み→DOM抽出を試行");
            try {
              const newTab = await chrome.tabs.create({ url, active: false });
              await new Promise((resolve) => {
                const listener = (tid, info) => {
                  if (tid === newTab.id && info.status === "complete") {
                    chrome.tabs.onUpdated.removeListener(listener);
                    setTimeout(resolve, 800);
                  }
                };
                chrome.tabs.onUpdated.addListener(listener);
                setTimeout(() => {
                  chrome.tabs.onUpdated.removeListener(listener);
                  resolve();
                }, 15000);
              });
              const domResult = await chrome.scripting.executeScript({
                target: { tabId: newTab.id },
                func: () => document.body?.innerHTML || "",
              });
              await chrome.tabs.remove(newTab.id).catch(() => {});
              if (domResult?.[0]?.result) {
                parsed = parsePckoubouSearchResultHtml(domResult[0].result);
                console.log("[TruthLayer] パソコン工房: 新規タブDOMで items=" + parsed.items.length);
              }
            } catch (e) {
              console.warn("[TruthLayer] パソコン工房 新規タブ取得失敗:", e?.message);
            }
          }
        }
        const prices = parsed.items.map((it) => it.price).filter((p) => p != null && p >= 0);
        const minPrice = prices.length > 0 ? Math.min(...prices) : null;
        safeSend({ count: parsed.count, items: parsed.items, minPrice });
      } catch (e) {
        safeSend({ error: "NETWORK", message: e?.message || "パソコン工房への接続に失敗しました。" });
      }
    })();
    return true;
  }

  if (message.type === "SEARCH_SOFMAP") {
    const keyword = (message.keyword || "").trim();
    let responded = false;
    const safeSend = (payload) => {
      if (responded) return;
      responded = true;
      try { sendResponse(payload); } catch (e) { console.warn("[TruthLayer] SEARCH_SOFMAP sendResponse:", e?.message); }
    };
    if (!keyword) {
      safeSend({ error: "NO_KEYWORD", message: "検索キーワードがありません。" });
      return true;
    }
    // 参照URL: search_result.aspx?product_type=USED&new_jan=XXX&keyword=YYY（商品詳細の深い階層）
    // product_list_parts は product_type=USED&new_jan で同様の商品一覧を返す
    const urlPartsBase = "https://www.sofmap.com/product_list_parts.aspx?product_type=USED&keyword=" + encodeURIComponent(keyword);
    const urlFull = "https://www.sofmap.com/search_result.aspx?keyword=" + encodeURIComponent(keyword);
    (async () => {
      try {
        let html = "";
        const res = await fetch(urlPartsBase, {
          method: "GET",
          credentials: "include",
          headers: {
            Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "ja,en;q=0.9",
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
            Referer: "https://www.sofmap.com/search_result.aspx?keyword=" + encodeURIComponent(keyword),
            "X-Requested-With": "XMLHttpRequest",
          },
        });
        console.log("[TruthLayer] ソフマップ product_list_parts: status=" + res.status + " url=" + urlPartsBase);
        if (res.ok) {
          const buf = await res.arrayBuffer();
          const ct = res.headers.get("content-type") || "";
          const charset = (/charset=([^;\s]+)/i.exec(ct) || [null, "utf-8"])[1];
          const useShiftJis = /shift|cp932|windows-31j/i.test(charset);
          const dec = new TextDecoder(useShiftJis ? "shift-jis" : "utf-8");
          html = dec.decode(buf);
          console.log("[TruthLayer] ソフマップ: parts htmlLen=" + html.length + " product_name=" + /product_name/.test(html) + " price=" + /class="price"/.test(html));
        }
        if (!html || !/product_name|change_style_list|product_list/.test(html)) {
          const urlPartsAll = "https://www.sofmap.com/product_list_parts.aspx?keyword=" + encodeURIComponent(keyword);
          console.log("[TruthLayer] ソフマップ: 中古0件のため全商品で再取得 url=" + urlPartsAll);
          const resAll = await fetch(urlPartsAll, {
            method: "GET",
            credentials: "include",
            headers: {
              Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
              "Accept-Language": "ja,en;q=0.9",
              "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
              Referer: "https://www.sofmap.com/search_result.aspx?keyword=" + encodeURIComponent(keyword),
              "X-Requested-With": "XMLHttpRequest",
            },
          });
          if (resAll.ok) {
            const bufAll = await resAll.arrayBuffer();
            const ctAll = resAll.headers.get("content-type") || "";
            const charsetAll = (/charset=([^;\s]+)/i.exec(ctAll) || [null, "utf-8"])[1];
            const useShiftJisAll = /shift|cp932|windows-31j/i.test(charsetAll);
            const decAll = new TextDecoder(useShiftJisAll ? "shift-jis" : "utf-8");
            html = decAll.decode(bufAll);
            console.log("[TruthLayer] ソフマップ: 全商品 htmlLen=" + html.length + " product_name=" + /product_name/.test(html));
          }
        }
        if (!html || !/product_name|change_style_list|product_list/.test(html)) {
          console.log("[TruthLayer] ソフマップ: search_result.aspx にフォールバック");
          const res2 = await fetch(urlFull, {
            method: "GET",
            credentials: "include",
            headers: {
              Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
              "Accept-Language": "ja,en;q=0.9",
              "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
              Referer: "https://www.sofmap.com/",
            },
          });
          if (!res2.ok) {
            safeSend({ error: "HTTP", status: res2.status, message: "ソフマップの検索に失敗しました。" });
            return;
          }
          html = await res2.text();
        }
        let parsed = parseSofmapSearchResultHtml(html);
        if (parsed.items.length === 0) {
          const urlPartsAll = "https://www.sofmap.com/product_list_parts.aspx?keyword=" + encodeURIComponent(keyword);
          console.log("[TruthLayer] ソフマップ: パース0件のため全商品で再取得 url=" + urlPartsAll);
          try {
            const resAll = await fetch(urlPartsAll, {
              method: "GET",
              credentials: "include",
              headers: {
                Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                "Accept-Language": "ja,en;q=0.9",
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
                Referer: "https://www.sofmap.com/search_result.aspx?keyword=" + encodeURIComponent(keyword),
                "X-Requested-With": "XMLHttpRequest",
              },
            });
            if (resAll.ok) {
              const bufAll = await resAll.arrayBuffer();
              const ctAll = resAll.headers.get("content-type") || "";
              const charsetAll = (/charset=([^;\s]+)/i.exec(ctAll) || [null, "utf-8"])[1];
              const decAll = new TextDecoder(/shift|cp932|windows-31j/i.test(charsetAll) ? "shift-jis" : "utf-8");
              const htmlAll = decAll.decode(bufAll);
              const parsedAll = parseSofmapSearchResultHtml(htmlAll);
              if (parsedAll.items.length > 0) {
                parsed = parsedAll;
                console.log("[TruthLayer] ソフマップ: 全商品で items=" + parsed.items.length);
              }
            }
          } catch (eAll) {
            console.warn("[TruthLayer] ソフマップ 全商品取得スキップ:", eAll?.message);
          }
        }
        // 最初の結果から new_jan を抽出し、深い階層（商品詳細）の product_list_parts を取得
        const newJanM = parsed.items[0]?.url?.match(/new_jan=(\d+)/);
        const newJan = newJanM && newJanM[1] ? newJanM[1] : null;
        if (newJan) {
          const urlPartsDeep = "https://www.sofmap.com/product_list_parts.aspx?product_type=USED&new_jan=" + newJan + "&keyword=" + encodeURIComponent(keyword);
          try {
            const resDeep = await fetch(urlPartsDeep, {
              method: "GET",
              credentials: "include",
              headers: {
                Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                "Accept-Language": "ja,en;q=0.9",
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
                Referer: "https://www.sofmap.com/search_result.aspx?product_type=USED&new_jan=" + newJan + "&keyword=" + encodeURIComponent(keyword),
                "X-Requested-With": "XMLHttpRequest",
              },
            });
            if (resDeep.ok) {
              const bufDeep = await resDeep.arrayBuffer();
              const ctDeep = resDeep.headers.get("content-type") || "";
              const charsetDeep = (/charset=([^;\s]+)/i.exec(ctDeep) || [null, "utf-8"])[1];
              const useShiftJisDeep = /shift|cp932|windows-31j/i.test(charsetDeep);
              const decDeep = new TextDecoder(useShiftJisDeep ? "shift-jis" : "utf-8");
              const htmlDeep = decDeep.decode(bufDeep);
              const parsedDeep = parseSofmapSearchResultHtml(htmlDeep);
              if (parsedDeep.items.length > 0) {
                parsed = parsedDeep;
                console.log("[TruthLayer] ソフマップ: 深い階層(new_jan) で items=" + parsed.items.length);
              }
            }
          } catch (eDeep) {
            console.warn("[TruthLayer] ソフマップ 深い階層取得スキップ:", eDeep?.message);
          }
        }
        console.log("[TruthLayer] ソフマップ: parsed items=" + parsed.items.length);
        const prices = parsed.items.map((it) => it.price).filter((p) => p != null && p >= 0);
        const minPrice = prices.length > 0 ? Math.min(...prices) : null;
        safeSend({ count: parsed.count, items: parsed.items, minPrice });
      } catch (e) {
        console.warn("[TruthLayer] ソフマップ error:", e?.message);
        safeSend({ error: "NETWORK", message: e?.message || "ソフマップへの接続に失敗しました。" });
      }
    })();
    return true;
  }
});


/** じゃんぱら検索結果HTMLをパース（.search_item_s 内の .search_itemlink href / .search_itemname / .item_amount） */
function parseJanparaSearchResultHtml(html) {
  const items = [];
  if (!html || typeof html !== "string") return { items, count: 0 };
  const baseUrl = "https://www.janpara.co.jp";
  const blockStartRe = /<div\s+class="search_item_s(?:\s+first)?\s*"[^>]*>/gi;
  const blocks = html.split(blockStartRe);
  for (let i = 1; i < blocks.length; i++) {
    const block = blocks[i];
    const linkM = block.match(/<a\s+class="search_itemlink"\s+href="(\/sale\/search\/detail\/[^"]+)"/);
    const nameM = block.match(/<div\s+class="search_itemname\s+wordturn">([^<]*)<\/div>/);
    let priceMs = block.match(/<div\s+class="[^"]*item_amount[^"]*">\s*(?:¥|&#165;|&yen;)([\d,]+)\s*[～〜~]?\s*<\/div>/gi);
    if (!priceMs) priceMs = block.match(/class="[^"]*item_amount[^"]*"[^>]*>[\s\S]*?(?:¥|&#165;|&yen;)([\d,]+)/gi);
    if (!priceMs) {
      const priceIdx = block.indexOf("search_itemprice");
      if (priceIdx >= 0) priceMs = block.slice(priceIdx).match(/(?:¥|&#165;|&yen;)([\d,]+)/gi);
    }
    const href = linkM && linkM[1] ? baseUrl + linkM[1].replace(/&amp;/g, "&") : "";
    const name = nameM && nameM[1] ? nameM[1].replace(/&nbsp;/g, " ").trim() : "";
    let price = null;
    if (priceMs && priceMs.length > 0) {
      const nums = priceMs.map((p) => {
        const m = String(p).match(/(?:¥|&#165;|&yen;)([\d,]+)/i);
        return m ? parseInt(m[1].replace(/,/g, ""), 10) : NaN;
      }).filter((n) => !Number.isNaN(n));
      price = nums.length > 0 ? Math.min(...nums) : null;
    }
    if (href || name || price != null) {
      items.push({ name, price, url: href });
    }
  }
  return { items, count: items.length };
}

/** イオシス検索結果HTMLをパース（ul#ajax-item-main 内の .name / .price / a[href^="/items/"]） */
function parseIosysSearchResultHtml(html) {
  const items = [];
  if (!html || typeof html !== "string") return { items, count: 0 };
  const nameRe = /<p\s+class="name">([^<]*)<\/p>/g;
  const priceRe = /<div\s+class="price">\s*<p>([\d,]+)/g;
  const linkRe = /<a\s+href="(\/items\/[^"]+)"/g;
  const names = [];
  let m;
  while ((m = nameRe.exec(html)) !== null) names.push(m[1].trim());
  const prices = [];
  while ((m = priceRe.exec(html)) !== null) {
    const num = parseInt(m[1].replace(/,/g, ""), 10);
    prices.push(Number.isNaN(num) ? null : num);
  }
  // 商品詳細リンクのみ抽出（/items/.../数字 で終わるもの）。サイドバーの /items/tablet 等を除外
  const hrefs = [];
  while ((m = linkRe.exec(html)) !== null) {
    const path = m[1];
    if (path && path.startsWith("/items/") && /\/\d+$/.test(path)) {
      hrefs.push("https://iosys.co.jp" + path);
    }
  }
  const len = Math.min(names.length, prices.length, hrefs.length);
  for (let i = 0; i < len; i++) {
    items.push({
      name: names[i] || "",
      price: prices[i] != null ? prices[i] : null,
      url: hrefs[i] || "",
    });
  }
  return { items, count: items.length };
}

/** パソコン工房検索結果HTMLをパース（.search-result 内の .name / price--num / products/detail.php） */
function parsePckoubouSearchResultHtml(html) {
  const items = [];
  if (!html || typeof html !== "string") return { items, count: 0 };
  const baseUrl = "https://www.pc-koubou.jp";
  const blockRe = /<div\s+id="search-result--\d+"\s+class="search-result">/gi;
  let blocks = html.split(blockRe);
  if (blocks.length <= 1) {
    blocks = html.split(/<div\s+id="search-result-\d+"\s+class="search-result">/gi);
  }
  if (blocks.length > 1) {
    for (let i = 1; i < blocks.length; i++) {
      const block = blocks[i];
      const linkM = block.match(/href="(\/products\/detail\.php\?product_id=\d+)"/);
      const nameM = block.match(/<p\s+class="name">([^<]*)<\/p>/);
      const priceNorm = block.match(/price__normal[\s\S]*?price--num">([\d,]+)/);
      const priceSpec = block.match(/price__special[\s\S]*?price--num">([\d,]+)/);
      const href = linkM && linkM[1] ? baseUrl + linkM[1].replace(/&amp;/g, "&") : "";
      const name = nameM && nameM[1] ? nameM[1].replace(/&nbsp;/g, " ").trim() : "";
      const nums = [];
      if (priceNorm && priceNorm[1]) nums.push(parseInt(priceNorm[1].replace(/,/g, ""), 10));
      if (priceSpec && priceSpec[1]) nums.push(parseInt(priceSpec[1].replace(/,/g, ""), 10));
      const price = nums.length > 0 ? Math.min(...nums.filter((n) => !Number.isNaN(n))) : null;
      if (href || name || price != null) items.push({ name, price, url: href });
    }
    return { items, count: items.length };
  }
  const htmlNoScript = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
  const parts = htmlNoScript.split(/href="(\/products\/detail\.php\?product_id=\d+)"/);
  for (let i = 1; i < parts.length; i += 2) {
    const hrefPath = parts[i];
    const block = (parts[i + 1] || "").slice(0, 5000);
    const nameM = block.match(/<p\s+class="name">([^<]*)<\/p>/);
    const priceM = block.match(/price--num">([\d,]+)/) || block.match(/price--notax">[^<]*<span[^>]*>([\d,]+)/) || block.match(/(\d{1,3}(?:,\d{3})*)\s*円/);
    const href = hrefPath ? baseUrl + hrefPath.replace(/&amp;/g, "&") : "";
    const name = nameM && nameM[1] ? nameM[1].replace(/&nbsp;/g, " ").trim() : "";
    const price = priceM && priceM[1] ? parseInt(priceM[1].replace(/,/g, ""), 10) : null;
    if (href || name || (price != null && !Number.isNaN(price))) items.push({ name, price: Number.isNaN(price) ? null : price, url: href });
  }
  return { items, count: items.length };
}

/** ソフマップ検索結果HTMLをパース（#change_style_list 内 or product_list_parts の .product_name / .price / リンク） */
function parseSofmapSearchResultHtml(html) {
  const items = [];
  if (!html || typeof html !== "string") return { items, count: 0 };
  const baseUrl = "https://www.sofmap.com";
  let listHtml = "";
  const listMatch = html.match(/<ul[^>]*id="change_style_list"[^>]*>([\s\S]*?)<\/ul>/i);
  if (listMatch) {
    listHtml = listMatch[1];
  } else {
    const partsMatch = html.match(/<ul[^>]*class="[^"]*product_list[^"]*"[^>]*>([\s\S]*?)<\/ul>/i);
    if (partsMatch) listHtml = partsMatch[1];
    else listHtml = html;
  }
  const liRe = /<li\b[^>]*>([\s\S]*?)(?=<li\b|<\/ul>|$)/gi;
  let liM;
  const excludeNames = /新品商品はこちら|中古商品が計\d+点あります/;
  while ((liM = liRe.exec(listHtml)) !== null) {
    const block = liM[1];
    if (!/class="product_name"/.test(block)) continue;
    const nameM = block.match(/class="product_name"[^>]*>([^<]+)</);
    const name = nameM && nameM[1] ? nameM[1].replace(/&nbsp;/g, " ").trim() : "";
    if (!name || excludeNames.test(name)) continue;
    const linkM = block.match(/<a[^>]+href="(https:\/\/www\.sofmap\.com\/product_detail\.aspx\?[^"]+)"[^>]*class="product_name"/) || block.match(/<a[^>]+class="product_name"[^>]+href="(https:\/\/www\.sofmap\.com\/product_detail\.aspx\?[^"]+)"/) || block.match(/<a[^>]+href="(\/search_result\.aspx\?[^"]+)"[^>]*class="product_name"/) || block.match(/<a[^>]+class="product_name"[^>]+href="(\/search_result\.aspx\?[^"]+)"/) || block.match(/<a[^>]+href="(\/search_result\.aspx\?[^"]+)"/) || block.match(/<a[^>]+href="(\/product_detail\.aspx\?[^"]+)"/) || block.match(/<a[^>]+class="product_name"[^>]+href="(\/product_detail\.aspx\?[^"]+)"/);
    let priceM = block.match(/class="price"[^>]*>[\s\S]{0,200}?([\d,]+)/)
      || block.match(/(?:&yen;|&#165;|¥)\s*([\d,]+)/i)
      || block.match(/class="price"[^>]*>[\s\S]*?(?:¥|&#165;|&yen;)\s*([\d,]+)/i)
      || block.match(/([\d,]+)[\s\S]{0,30}?[（(]税込/)
      || block.match(/([\d,]+)\s*円/);
    let href = "";
    if (linkM && linkM[1]) {
      const raw = linkM[1].replace(/&amp;/g, "&");
      href = raw.startsWith("http") ? raw : baseUrl + raw;
    }
    let price = priceM && priceM[1] ? parseInt(priceM[1].replace(/,/g, ""), 10) : null;
    if (price != null && (price > 9999999 || price < 1)) price = null;
    items.push({ name, price: Number.isNaN(price) ? null : price, url: href });
  }
  if (items.length > 0) return { items, count: items.length };
  const parts = html.split(/href="((?:https:\/\/www\.sofmap\.com)?\/(?:search_result|product_detail)\.aspx\?[^"]+)"/);
  for (let i = 1; i < parts.length; i += 2) {
    const hrefPath = parts[i];
    const block = (parts[i + 1] || "").slice(0, 3000);
    const nameM = block.match(/class="product_name"[^>]*>([^<]+)</);
    const name = nameM && nameM[1] ? nameM[1].replace(/&nbsp;/g, " ").trim() : "";
    if (!name || excludeNames.test(name)) continue;
    let priceM = block.match(/class="price"[^>]*>[\s\S]{0,200}?([\d,]+)/)
      || block.match(/(?:&yen;|&#165;|¥)\s*([\d,]+)/i)
      || block.match(/([\d,]+)[\s\S]{0,30}?[（(]税込/)
      || block.match(/([\d,]+)\s*[～〜~]?円/);
    const rawHref = hrefPath ? hrefPath.replace(/&amp;/g, "&") : "";
    const href = rawHref.startsWith("http") ? rawHref : (rawHref ? baseUrl + rawHref : "");
    let price = priceM && priceM[1] ? parseInt(priceM[1].replace(/,/g, ""), 10) : null;
    if (price != null && (price > 9999999 || price < 1)) price = null;
    items.push({ name, price, url: href });
  }
  return { items, count: items.length };
}

// タブ閉鎖時に保存データを削除
chrome.tabs.onRemoved.addListener((tabId) => {
  tabDataStore.delete(tabId);
  const urlKey = tabIdToUrlKey.get(tabId);
  if (urlKey) {
    tabDataStoreByUrl.delete(urlKey);
    tabIdToUrlKey.delete(tabId);
  }
});
