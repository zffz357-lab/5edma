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
    
    #edma-manual-update {
      position:fixed; z-index:100000;
      bottom:calc(16px + env(safe-area-inset-bottom));
      left:14px; border:0; border-radius:30px;
      padding:12px 17px; background:#142b46; color:white;
      box-shadow:0 6px 22px #0004;
      font: bold 13px Arial,sans-serif; cursor:pointer;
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
    #edma-update-box .edma-update-icon {
      width:39px;height:39px;flex:0 0 39px;border-radius:13px;
      display:grid;place-items:center;background:#ffffff20;font-size:21px;
    }
    #edma-update-box .edma-update-info {flex:1;min-width:0}
    #edma-update-box b {display:block;font-size:13px;margin-bottom:3px}
    #edma-update-box small {display:block;color:#d7e9e9;font-size:10px;line-height:1.5}
    #edma-update-box button {
      border:0;border-radius:10px;padding:10px 12px;
      background:#f4c879;color:#25334a;font-weight:900;
      font-family:inherit;font-size:12px;white-space:nowrap;cursor:pointer;
    }
    #edma-update-box button:disabled {opacity:.7}
    #edma-update-close {
      position:absolute;left:5px;top:3px;background:transparent!important;
      color:#fff!important;padding:2px 6px!important;font-size:17px!important;
    }
  `;
  document.head.appendChild(style);

  const box = document.createElement("div");
  box.id = "edma-update-box";
  box.innerHTML = `
    <div class="edma-update-icon">✨</div>
    <div class="edma-update-info">
      <b>تحديث جديد من خدمة</b>
      <small>في نسخة أحدث جاهزة. حدّث التطبيق للاستفادة منها.</small>
    </div>
    <button id="edma-update-now">تحديث الآن</button>
    <button id="edma-update-close" aria-label="إغلاق">×</button>
  `;
  document.body.appendChild(box);

  const manualUpdate = document.createElement("button");
  manualUpdate.id = "edma-manual-update";
  manualUpdate.type = "button";
  manualUpdate.textContent = "↻ تحديث التطبيق";
  Object.assign(manualUpdate.style, {
    position: "fixed",
    zIndex: "100000",
    bottom: "calc(16px + env(safe-area-inset-bottom))",
    left: "14px",
    border: "0",
    borderRadius: "30px",
    padding: "13px 18px",
    background: "#142b46",
    color: "#fff",
    font: "bold 14px Arial",
    boxShadow: "0 6px 22px #0004",
    cursor: "pointer",
    direction: "rtl"
  });
  document.body.appendChild(manualUpdate);

  manualUpdate.addEventListener("click", async () => {
    manualUpdate.disabled = true;
    manualUpdate.textContent = "جارٍ التحديث...";
    try {
      if (window.edmaRegistration) {
        await window.edmaRegistration.update();
      }
    } catch (e) {}
    const freshURL = new URL(window.location.href);
    freshURL.searchParams.set("_5edma_refresh", Date.now());
    window.location.replace(freshURL.href);
  });


  const manualUpdate = document.createElement("button");
  manualUpdate.id = "edma-manual-update";
  manualUpdate.type = "button";
  manualUpdate.textContent = "↻ تحديث التطبيق";
  document.body.appendChild(manualUpdate);

  manualUpdate.addEventListener("click", async () => {
    manualUpdate.disabled = true;
    manualUpdate.textContent = "جارٍ التحديث...";
    try {
      const registration = window.edmaRegistration ||
        await navigator.serviceWorker.getRegistration(scopeURL.pathname);
      if (registration) {
        await registration.update();
        if (registration.waiting) {
          registration.waiting.postMessage({type:"SKIP_WAITING"});
          return;
        }
      }
    } catch (error) {}
    window.location.reload();
  });


  const manualUpdate = document.createElement("button");
  manualUpdate.id = "edma-manual-update";
  manualUpdate.type = "button";
  manualUpdate.textContent = "↻ تحديث التطبيق";
  document.body.appendChild(manualUpdate);

  manualUpdate.addEventListener("click", async () => {
    manualUpdate.disabled = true;
    manualUpdate.textContent = "جارٍ التحديث...";
    try {
      const registration = await navigator.serviceWorker.getRegistration(scopeURL.pathname);
      if (registration) {
        await registration.update();
        if (registration.waiting) {
          registration.waiting.postMessage({type:"SKIP_WAITING"});
          return;
        }
      }
    } catch (e) {}
    window.location.reload();
  });


  let waitingWorker = null;
  let refreshing = false;
  const show = () => box.classList.add("show");
  const hide = () => box.classList.remove("show");

  box.querySelector("#edma-update-close").addEventListener("click", hide);
  box.querySelector("#edma-update-now").addEventListener("click", () => {
    if (!waitingWorker) {
      box.querySelector("small").textContent = "عم نتحقق من التحديث، جرّب بعد لحظات.";
      if (window.edmaRegistration) window.edmaRegistration.update();
      return;
    }
    const button = box.querySelector("#edma-update-now");
    button.disabled = true;
    button.textContent = "جارٍ التحديث...";
    waitingWorker.postMessage({type:"SKIP_WAITING"});
  });

  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (refreshing) return;
    refreshing = true;
    window.location.reload();
  });

  function watch(registration) {
    window.edmaRegistration = registration;

    if (registration.waiting && navigator.serviceWorker.controller) {
      waitingWorker = registration.waiting;
      show();
    }

    registration.addEventListener("updatefound", () => {
      const worker = registration.installing;
      if (!worker) return;
      worker.addEventListener("statechange", () => {
        if (worker.state === "installed" && navigator.serviceWorker.controller) {
          waitingWorker = registration.waiting || worker;
          show();
        }
      });
    });
  }

  window.addEventListener("load", async () => {
    try {
      const registration = await navigator.serviceWorker.register(swURL.href, {
        scope: scopeURL.pathname,
        updateViaCache: "none"
      });
      watch(registration);
      registration.update();

      setInterval(() => {
        if (document.visibilityState === "visible") registration.update();
      }, 45 * 60 * 1000);

      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") registration.update();
      });
    } catch (error) {
      console.warn("5EDMA update check:", error);
    }
  });
})();
