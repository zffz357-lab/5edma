(() => {
  if (!("serviceWorker" in navigator)) return;
  const scriptURL = document.currentScript && document.currentScript.src;
  if (!scriptURL) return;

  const swURL = new URL("sw.js", scriptURL);
  const scopeURL = new URL("./", scriptURL);

  const style = document.createElement("style");
  style.textContent = `
    #edma-manual-update {
      position:fixed; z-index:100000;
      bottom:calc(16px + env(safe-area-inset-bottom));
      left:14px; border:0; border-radius:30px;
      padding:12px 17px; background:#142b46; color:#fff;
      box-shadow:0 6px 22px #0004;
      font:bold 13px Arial,sans-serif; cursor:pointer;
      direction:rtl;
    }
    #edma-manual-update:disabled {opacity:.7}
    #edma-update-box {
      position:fixed; z-index:99999; bottom:18px; right:16px;
      width:min(340px,calc(100vw - 32px));
      display:none; align-items:center; gap:11px;
      padding:12px 13px; border-radius:17px;
      background:linear-gradient(120deg,#142b46,#176b70);
      color:#fff; box-shadow:0 12px 35px #102b4640;
      font-family:inherit; direction:rtl;
      border:1px solid #ffffff35;
    }
    #edma-update-box.show {display:flex}
    #edma-update-box .edma-update-info {flex:1;min-width:0}
    #edma-update-box b {display:block;font-size:13px;margin-bottom:3px}
    #edma-update-box small {display:block;color:#d7e9e9;font-size:10px;line-height:1.5}
    #edma-update-box button {
      border:0;border-radius:10px;padding:10px 12px;
      background:#f4c879;color:#25334a;font-weight:900;
      font-family:inherit;font-size:12px;white-space:nowrap;cursor:pointer;
    }
  `;
  document.head.appendChild(style);

  const box = document.createElement("div");
  box.id = "edma-update-box";
  box.innerHTML = '<div class="edma-update-info"><b>تحديث جديد من خدمة</b><small>في نسخة أحدث جاهزة.</small></div><button id="edma-update-now" type="button">تحديث الآن</button><button id="edma-update-close" type="button">×</button>';
  document.body.appendChild(box);

  const manualUpdate = document.createElement("button");
  manualUpdate.id = "edma-manual-update";
  manualUpdate.type = "button";
  manualUpdate.textContent = "↻ تحديث التطبيق";
  document.body.appendChild(manualUpdate);

  let registration = null;
  let waitingWorker = null;
  let refreshing = false;

  function reloadFresh() {
    const url = new URL(window.location.href);
    url.searchParams.set("_5edma_refresh", Date.now());
    window.location.replace(url.href);
  }

  async function updateNow() {
    manualUpdate.disabled = true;
    manualUpdate.textContent = "جارٍ التحديث...";
    try {
      if (registration) {
        await registration.update();
        if (registration.waiting) {
          registration.waiting.postMessage({type:"SKIP_WAITING"});
          return;
        }
      }
    } catch (e) {
      console.warn("5EDMA update:", e);
    }
    reloadFresh();
  }

  manualUpdate.addEventListener("click", updateNow);
  box.querySelector("#edma-update-close").addEventListener("click", () => box.classList.remove("show"));
  box.querySelector("#edma-update-now").addEventListener("click", updateNow);

  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (refreshing) return;
    refreshing = true;
    window.location.reload();
  });

  function watch(reg) {
    registration = reg;
    window.edmaRegistration = reg;
    if (reg.waiting && navigator.serviceWorker.controller) {
      waitingWorker = reg.waiting;
      box.classList.add("show");
    }
    reg.addEventListener("updatefound", () => {
      const worker = reg.installing;
      if (!worker) return;
      worker.addEventListener("statechange", () => {
        if (worker.state === "installed" && navigator.serviceWorker.controller) {
          waitingWorker = reg.waiting || worker;
          box.classList.add("show");
        }
      });
    });
  }

  window.addEventListener("load", async () => {
    try {
      registration = await navigator.serviceWorker.register(swURL.href, {
        scope: scopeURL.pathname,
        updateViaCache: "none"
      });
      watch(registration);
      await registration.update();
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible" && registration) registration.update();
      });
    } catch (e) {
      console.warn("5EDMA service worker:", e);
    }
  });
})();