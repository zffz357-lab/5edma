(() => {
  if (!("serviceWorker" in navigator)) return;

  const scriptURL = document.currentScript && document.currentScript.src;
  if (!scriptURL) return;

  const swURL = new URL("sw.js", scriptURL);
  const scopeURL = new URL("./", scriptURL);
  const path = window.location.pathname;
  const isMarriage = /\/marriage(?:\/|$)/i.test(path);
  const isHome = path === scopeURL.pathname || path === scopeURL.pathname + "index.html";

  const style = document.createElement("style");
  style.textContent = `
    #edma-controls {
      position:relative!important;
      inset:auto!important;
      z-index:20!important;
      display:flex!important;
      flex-wrap:wrap!important;
      justify-content:center!important;
      align-items:center!important;
      gap:8px!important;
      width:calc(100% - 28px)!important;
      max-width:560px!important;
      margin:22px auto 14px!important;
      padding:12px!important;
      direction:rtl!important;
      background:linear-gradient(135deg,#ffffffed,#edf5f5ed)!important;
      border:1px solid #d8e4e8!important;
      border-radius:17px!important;
      box-shadow:0 7px 22px #17254116!important;
      opacity:1!important;
    }
    #edma-controls button {
      position:static!important;
      inset:auto!important;
      display:inline-flex!important;
      align-items:center!important;
      justify-content:center!important;
      gap:6px!important;
      width:auto!important;
      min-width:0!important;
      max-width:100%!important;
      min-height:34px!important;
      height:34px!important;
      margin:0!important;
      padding:7px 12px!important;
      border-radius:11px!important;
      font:800 11px/1.3 'Cairo','Tajawal',Tahoma,sans-serif!important;
      white-space:nowrap!important;
      box-shadow:0 2px 7px #00000012!important;
      cursor:pointer!important;
    }
    #edma-manual-update {
      background:#173c50!important;
      color:#fff!important;
      border:1px solid #ffffff70!important;
    }
    #edma-theme-button {
      background:#f0d69b!important;
      color:#26364a!important;
      border:1px solid #d8b86e!important;
    }
    #edma-back-button {
      background:#a87931!important;
      color:#fff!important;
      border:1px solid #8e6429!important;
    }
    #edma-update-box {
      position:fixed;
      z-index:99999;
      bottom:16px;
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
      border:0!important;
      border-radius:9px!important;
      padding:7px 9px!important;
      background:#f4c879!important;
      color:#25334a!important;
      font-weight:800!important;
      font-family:inherit!important;
      font-size:11px!important;
      white-space:nowrap!important;
    }
    .brand-word.edma-text-brand {
      display:inline-flex!important;
      flex-direction:column!important;
      align-items:center!important;
      justify-content:center!important;
      gap:0!important;
      color:#f4d18c!important;
      font-family:'Cairo','Tajawal',Tahoma,sans-serif!important;
      font-size:clamp(34px,7vw,45px)!important;
      font-weight:900!important;
      letter-spacing:0!important;
      line-height:1.15!important;
      text-shadow:0 4px 15px #06182c55!important;
    }
    .brand-word.edma-text-brand:before {display:none!important;content:none!important}
    .brand-word.edma-text-brand span {
      display:block!important;
      flex-basis:auto!important;
      margin-top:3px!important;
      color:#9fe1d9!important;
      font-family:'Cinzel Decorative','Georgia',serif!important;
      font-size:13px!important;
      font-weight:900!important;
      letter-spacing:4px!important;
      line-height:1.4!important;
      text-shadow:0 2px 8px #06182c55!important;
    }
    html {font-size:15px}
    body {font-size:15px}
    body.edma-dark-mode #edma-controls {
      background:linear-gradient(135deg,#1d2a3d,#26374b)!important;
      border-color:#40536a!important;
    }
    @media(max-width:380px) {
      #edma-controls {gap:6px!important;padding:10px!important}
      #edma-controls button {font-size:10px!important;padding:7px 9px!important}
      .brand-word.edma-text-brand {font-size:34px!important}
      .brand-word.edma-text-brand span {font-size:12px!important}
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
  manualUpdate.textContent = "⟳ تحديث التطبيق";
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
    manualUpdate.textContent = "… جارٍ التحديث";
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
  } else {
    const themeButton = document.createElement("button");
    themeButton.id = "edma-theme-button";
    themeButton.type = "button";

    const controls = document.createElement("div");
    controls.id = "edma-controls";

    function applyTheme(dark) {
      document.body.classList.toggle("edma-dark-mode", dark);
      themeButton.textContent = dark ? "☀ الوضع النهاري" : "☾ الوضع الليلي";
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

    if (!isHome) {
      const backButton = document.createElement("button");
      backButton.id = "edma-back-button";
      backButton.type = "button";
      backButton.textContent = "‹ العودة إلى القائمة السابقة";
      backButton.title = "العودة إلى القائمة السابقة";
      backButton.setAttribute("aria-label","العودة إلى القائمة السابقة");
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
      controls.appendChild(backButton);
    }

    controls.appendChild(themeButton);
    controls.appendChild(manualUpdate);
    document.body.appendChild(controls);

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
      node.classList.add("edma-text-brand");
      const english = document.createElement("span");
      english.textContent = "5EDMA";
      node.replaceChildren(document.createTextNode("خدمة"), english);
    });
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