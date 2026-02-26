document.getElementById("save").addEventListener("click", () => {
  const appId = document.getElementById("appId").value.trim();
  const accessKey = document.getElementById("accessKey").value.trim();
  const referer = document.getElementById("referer").value.trim();
  chrome.storage.local.set(
    {
      RAKUTEN_APPLICATION_ID: appId,
      RAKUTEN_ACCESS_KEY: accessKey,
      RAKUTEN_REFERER: referer,
    },
    () => {
      const el = document.getElementById("status");
      el.textContent = "保存しました。";
      el.style.color = "green";
      setTimeout(() => { el.textContent = ""; }, 2000);
    }
  );
});

chrome.storage.local.get(["RAKUTEN_APPLICATION_ID", "RAKUTEN_ACCESS_KEY", "RAKUTEN_REFERER"], (keys) => {
  if (keys.RAKUTEN_APPLICATION_ID) document.getElementById("appId").value = keys.RAKUTEN_APPLICATION_ID;
  if (keys.RAKUTEN_ACCESS_KEY) document.getElementById("accessKey").value = keys.RAKUTEN_ACCESS_KEY;
  if (keys.RAKUTEN_REFERER) document.getElementById("referer").value = keys.RAKUTEN_REFERER;
});
