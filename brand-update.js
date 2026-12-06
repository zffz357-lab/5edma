(() => {
  if (!("serviceWorker" in navigator)) return;

  const scriptURL = document.currentScript && document.currentScript.src;
  if (!scriptURL) return;

  const swURL = new URL("sw.js", scriptURL);
  const scopeURL = new URL("./", scriptURL);
  const isMarriage = /\/marriage(?:\/|$)/i.test(window.location.pathname);

  const style = document.createElement("style");
  style.textContent = `
    #edma-controls {
      position:fixed!important;
      z-index:100000!important;
      left:max(7px,env(safe-area-inset-left))!important;
      right:auto!important;
      top:auto!important;
      bottom:max(7px,env(safe-area-inset-bottom))!important;
      display:flex!important;
      align-items:center!important;
      gap:5px!important;
      direction:ltr!important;
      opacity:.78;
      pointer-events:none!important;
    }
    #edma-controls button {
      pointer-events:auto!important;
      display:inline-flex!important;
      align-items:center!important;
      justify-content:center!important;
      width:27px!important;
      min-width:27px!important;
      max-width:27px!important;
      height:27px!important;
      min-height:27px!important;
      margin:0!important;
      padding:0!important;
      border-radius:50%!important;
      font:700 15px Arial,sans-serif!important;
      line-height:1!important;
      box-shadow:0 2px 7px #0003!important;
      cursor:pointer!important;
    }
    #edma-manual-update {
      background:#173c50!important;
      color:#fff!important;
      border:1px solid #ffffff80!important;
    }
    #edma-theme-button {
      background:#e8c47e!important;
      color:#26364a!important;
      border:1px solid #ffffff90!important;
    }
    #edma-back-button {
      position:fixed!important;
      z-index:99998!important;
      right:max(7px,env(safe-area-inset-right))!important;
      left:auto!important;
      top:auto!important;
      bottom:max(7px,env(safe-area-inset-bottom))!important;
      width:27px!important;
      min-width:27px!important;
      max-width:27px!important;
      height:27px!important;
      min-height:27px!important;
      margin:0!important;
      padding:0!important;
      border-radius:50%!important;
      background:#a87931!important;
      color:#fff!important;
      border:1px solid #ffffff80!important;
      font:700 15px Arial,sans-serif!important;
      box-shadow:0 2px 7px #0003!important;
    }
    #edma-update-box {
      position:fixed;
      z-index:99999;
      bottom:48px;
      right:10px;
      width:min(320px,calc(100vw - 20px));
      display:none;
      align-items:center;
      gap:9px;
      padding:11px;
      border-radius:15px;
      background:linear-gradient(120deg,#142b46,#176b70);
      color:#fff;
      box-shadow:0 10px 28px #102b4640;
      font-family:inherit;
      direction:rtl;
    }
    #edma-update-box.show {display:flex}
    #edma-update-box .edma-update-info {flex:1;min-width:0}
    #edma-update-box b {display:block;font-size:13px;margin-bottom:3px}
    #edma-update-box small {display:block;color:#d7e9e9;font-size:10px;line-height:1.5}
    #edma-update-box button {
      width:auto!important;
      min-height:32px!important;
      border:0;
      border-radius:9px;
      padding:7px 9px;
      background:#f4c879;
      color:#25334a;
      font-weight:800;
      font-family:inherit;
      font-size:11px;
      white-space:nowrap;
    }
    .brand-word.edma-text-brand {
      display:inline-flex!important;
      align-items:center!important;
      justify-content:center!important;
      flex-wrap:nowrap!important;
      color:#fff!important;
      font-family:'Cairo','Tajawal',Tahoma,sans-serif!important;
      font-size:clamp(31px,6vw,40px)!important;
      font-weight:800!important;
      letter-spacing:0!important;
      line-height:1.35!important;
      text-shadow:none!important;
    }
    .brand-word.edma-text-brand:before {display:none!important;content:none!important}
    .brand-word.edma-text-brand span {display:none!important}
    html {font-size:15px}
    body {font-size:15px}
    @media(max-width:380px) {
      #edma-controls button,#edma-back-button {
        width:25px!important;
        min-width:25px!important;
        max-width:25px!important;
        height:25px!important;
        min-height:25px!important;
        font-size:14px!important;
      }
    }
  `;
  document.head.appendChild(style);

  const box = document.createElement("div");
  box.id = "edma-update-box";
  box.innerHTML = '<div class="edma-update-info"><b>تحديث جديد من خدمة</b><small>في نسخة أحدث جاهزة.</small></div><button id="edma-update-now" type="button">تحديث</button><button id="edma-update-close" type="button">×</button>';
  document.body.appendChild(box);

  const manualUpdate = document.createElement("button");
  manualUpdate.id = "edma-manual-update";
  manualUpdate.type = "button";
  manualUpdate.textContent = "↻";
  manualUpdate.title = "تحديث التطبيق";
  manualUpdate.setAttribute("aria-label","تحديث التطبيق");

  let registration = null;
  let refreshing = false;

  function reloadFresh() {
    const url = new URL(window.location.href);
    url.searchParams.set("_5edma_refresh", Date.now());
    window.location.replace(url.href);
  }

  async function updateNow() {
    manualUpdate.disabled = true;
    manualUpdate.textContent = "…";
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

  if (isMarriage) {
    box.remove();
    manualUpdate.remove();
  } else {
    const themeButton = document.createElement("button");
    themeButton.id = "edma-theme-button";
    themeButton.type = "button";

    const controls = document.createElement("div");
    controls.id = "edma-controls";
    controls.appendChild(manualUpdate);
    controls.appendChild(themeButton);
    document.body.appendChild(controls);

    function applyTheme(dark) {
      document.body.classList.toggle("edma-dark-mode", dark);
      themeButton.textContent = dark ? "☀" : "☾";
      themeButton.title = dark ? "الوضع النهاري" : "الوضع الليلي";
      themeButton.setAttribute("aria-label",themeButton.title);
      themeButton.setAttribute("aria-pressed",dark ? "true" : "false");
      try { localStorage.setItem("5edma_theme", dark ? "dark" : "light"); } catch (_) {}
    }

    let dark = false;
    try { dark = localStorage.getItem("5edma_theme") === "dark"; } catch (_) {}
    applyTheme(dark);

    themeButton.addEventListener("click", () =>
      applyTheme(!document.body.classList.contains("edma-dark-mode"))
    );

    const path = window.location.pathname;
    const homePath = scopeURL.pathname;
    const isHome = path === homePath || path === homePath + "index.html";
    if (isHome) document.body.classList.add("edma-home-page");

    const sectionRoutes = [
      ["/craftsmen/", "edma-section-craftsmen"],
      ["/delivery/", "edma-section-delivery"],
      ["/games/", "edma-section-games"],
      ["/market/", "edma-section-market"],
      ["/good-deeds/", "edma-section-good-deeds"]
    ];
    const currentPath = path.toLowerCase();
    sectionRoutes.forEach(([route, className]) => {
      if (currentPath.includes(route)) document.body.classList.add(className);
    });

    document.querySelectorAll(".brand-word").forEach(node => {
      node.replaceChildren(document.createTextNode("خدمة"));
      node.classList.add("edma-text-brand");
    });

    if (!isHome) {
      const backButton = document.createElement("button");
      backButton.id = "edma-back-button";
      backButton.type = "button";
      backButton.textContent = "‹";
      backButton.title = "رجوع";
      backButton.setAttribute("aria-label","رجوع");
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
    if (!isMarriage && reg.waiting && navigator.serviceWorker.controller) {
      box.classList.add("show");
    }
    reg.addEventListener("updatefound", () => {
      const worker = reg.installing;
      if (!worker) return;
      worker.addEventListener("statechange", () => {
        if (!isMarriage && worker.state === "installed" && navigator.serviceWorker.controller) {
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
