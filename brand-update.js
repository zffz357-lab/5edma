(() => {
  if (!("serviceWorker" in navigator)) return;
  const scriptURL = document.currentScript && document.currentScript.src;
  if (!scriptURL) return;

  const swURL = new URL("sw.js", scriptURL);
  const scopeURL = new URL("./", scriptURL);

  const style = document.createElement("style");
  style.textContent = "\n#edma-manual-update{position:fixed!important;z-index:100000!important;top:calc(12px + env(safe-area-inset-top))!important;bottom:auto!important;left:12px!important;right:auto!important;width:auto!important;min-width:0!important;max-width:158px!important;min-height:40px!important;height:auto!important;margin:0!important;padding:9px 13px!important;border:1px solid #ffffff40!important;border-radius:999px!important;background:#142b46!important;color:#fff!important;box-shadow:0 5px 18px #0004!important;font:bold 12px Arial,sans-serif!important;cursor:pointer!important;direction:rtl!important;transform:none!important;white-space:nowrap!important}\n#edma-manual-update:disabled{opacity:.7!important}\n#edma-update-box{position:fixed;z-index:99999;bottom:64px;right:12px;width:min(340px,calc(100vw - 24px));display:none;align-items:center;gap:11px;padding:12px 13px;border-radius:17px;background:linear-gradient(120deg,#142b46,#176b70);color:#fff;box-shadow:0 12px 35px #102b4640;font-family:inherit;direction:rtl;border:1px solid #ffffff35}\n#edma-update-box.show{display:flex}\n#edma-update-box .edma-update-info{flex:1;min-width:0}\n#edma-update-box b{display:block;font-size:13px;margin-bottom:3px}\n#edma-update-box small{display:block;color:#d7e9e9;font-size:10px;line-height:1.5}\n#edma-update-box button{width:auto!important;min-height:36px!important;border:0;border-radius:10px;padding:8px 11px;background:#f4c879;color:#25334a;font-weight:900;font-family:inherit;font-size:12px;white-space:nowrap;cursor:pointer}\n#edma-back-button,#edma-theme-button{position:fixed!important;z-index:99998!important;width:auto!important;min-width:0!important;max-width:190px!important;min-height:40px!important;height:auto!important;margin:0!important;padding:9px 13px!important;border-radius:999px!important;font:800 12px Arial,sans-serif!important;white-space:nowrap!important;box-shadow:0 5px 18px #0003!important;cursor:pointer!important}\n#edma-back-button{bottom:calc(12px + env(safe-area-inset-bottom))!important;right:12px!important;left:auto!important;top:auto!important;background:#a87931!important;color:#fff!important;border:1px solid #ffffff55!important}\n#edma-theme-button{top:calc(12px + env(safe-area-inset-top))!important;right:12px!important;left:auto!important;bottom:auto!important;background:#f4c879!important;color:#25334a!important;border:1px solid #ffffff88!important}\n@media(max-width:380px){#edma-manual-update,#edma-back-button,#edma-theme-button{font-size:11px!important;padding:8px 10px!important}}\n";
  document.head.appendChild(style);

  const headerToolsStyle = document.createElement("style");
  headerToolsStyle.textContent = `
    #edma-header-tools {
      position:static!important;
      display:flex!important;
      align-items:center!important;
      justify-content:center!important;
      flex-wrap:wrap!important;
      gap:9px!important;
      width:100%!important;
      max-width:100%!important;
      margin:14px auto 0!important;
      padding:0 10px!important;
      direction:rtl!important;
      box-sizing:border-box!important;
    }
    #edma-header-tools #edma-manual-update,
    #edma-header-tools #edma-theme-button {
      position:static!important;
      inset:auto!important;
      transform:none!important;
      float:none!important;
      display:inline-flex!important;
      align-items:center!important;
      justify-content:center!important;
      width:auto!important;
      min-width:0!important;
      max-width:180px!important;
      min-height:38px!important;
      height:auto!important;
      margin:0!important;
      padding:8px 12px!important;
      border-radius:12px!important;
      font-size:12px!important;
      line-height:1.4!important;
      white-space:nowrap!important;
      box-sizing:border-box!important;
    }
    #edma-header-tools #edma-manual-update {
      background:#142b46!important;
      color:#fff!important;
    }
    #edma-header-tools #edma-theme-button {
      background:#f4c879!important;
      color:#25334a!important;
    }
    @media(max-width:380px) {
      #edma-header-tools {gap:7px!important}
      #edma-header-tools #edma-manual-update,
      #edma-header-tools #edma-theme-button {
        font-size:11px!important;
        padding:8px 10px!important;
      }
    }
  `;
  document.head.appendChild(headerToolsStyle);



  const box = document.createElement("div");
  box.id = "edma-update-box";
  box.innerHTML = '<div class="edma-update-info"><b>تحديث جديد من خدمة</b><small>في نسخة أحدث جاهزة.</small></div><button id="edma-update-now" type="button">تحديث الآن</button><button id="edma-update-close" type="button">×</button>';
  document.body.appendChild(box);

  const manualUpdate = document.createElement("button");
  manualUpdate.id = "edma-manual-update";
  manualUpdate.type = "button";
  manualUpdate.textContent = "↻ تحديث التطبيق";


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


  const isMarriage = /\/marriage(?:\/|$)/i.test(window.location.pathname);
  if (isMarriage) {
    document.body.appendChild(manualUpdate);
  }
  if (!isMarriage) {
    const headerTools = document.createElement("div");
    headerTools.id = "edma-header-tools";

    const pageHeader = document.querySelector("body > header, body > .top, body > .topbar, header, .top, .topbar");
    if (pageHeader) {
      const brand = pageHeader.querySelector(".brand-word, .logo, .brand");
      if (brand) brand.insertAdjacentElement("afterend", headerTools);
      else pageHeader.appendChild(headerTools);
    } else {
      document.body.insertBefore(headerTools, document.body.firstChild);
    }

    headerTools.appendChild(manualUpdate);
    const homePath = scopeURL.pathname;
    const path = window.location.pathname;
    const isHome = path === homePath || path === homePath + "index.html";
    if (isHome) document.body.classList.add("edma-home-page");

    const themeButton = document.createElement("button");
    themeButton.id = "edma-theme-button";
    themeButton.type = "button";
    headerTools.appendChild(themeButton);

    function applyTheme(dark) {
      document.body.classList.toggle("edma-dark-mode", dark);
      themeButton.textContent = dark ? "☀️ الوضع النهاري" : "🌙 الوضع الليلي";
      themeButton.setAttribute("aria-pressed", dark ? "true" : "false");
      try { localStorage.setItem("5edma_theme", dark ? "dark" : "light"); } catch (_) {}
    }

    let dark = false;
    try { dark = localStorage.getItem("5edma_theme") === "dark"; } catch (_) {}
    applyTheme(dark);
    themeButton.addEventListener("click", () =>
      applyTheme(!document.body.classList.contains("edma-dark-mode"))
    );

    if (!isHome) {
      const backButton = document.createElement("button");
      backButton.id = "edma-back-button";
      backButton.type = "button";
      backButton.textContent = "→ رجوع للقائمة السابقة";
      backButton.addEventListener("click", () => {
        const isAdminMain = /\/admin\/(?:index\.html)?$/i.test(path);
        const isAdminSubpage = /\/admin\//i.test(path) && !isAdminMain;
        const fallback = isAdminMain
          ? scopeURL.href
          : isAdminSubpage
            ? new URL("admin/index.html", scopeURL).href
            : scopeURL.href;
        try {
          if (document.referrer &&
              new URL(document.referrer).origin === window.location.origin) {
            window.history.back();
          } else {
            window.location.href = fallback;
          }
        } catch (_) {
          window.location.href = fallback;
        }
      });
      document.body.appendChild(backButton);
    }
  }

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