(() => {
  if (!("serviceWorker" in navigator)) return;
  const scriptURL = document.currentScript && document.currentScript.src;
  if (!scriptURL) return;

  const swURL = new URL("sw.js", scriptURL);
  const scopeURL = new URL("./", scriptURL);
  const isMarriage = /\/marriage(?:\/|$)/i.test(window.location.pathname);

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

  const compactStyle = document.createElement("style");
  compactStyle.textContent = `
    #edma-controls {
      position:fixed!important; z-index:100000!important;
      left:10px!important; right:auto!important; top:auto!important;
      bottom:calc(10px + env(safe-area-inset-bottom))!important;
      display:flex!important; gap:6px!important; direction:ltr!important;
    }
    #edma-controls #edma-manual-update,
    #edma-controls #edma-theme-button,
    #edma-back-button {
      position:static!important; inset:auto!important; transform:none!important;
      display:inline-flex!important; align-items:center!important;
      justify-content:center!important; width:32px!important;
      min-width:32px!important; max-width:32px!important;
      height:32px!important; min-height:32px!important;
      margin:0!important; padding:0!important; border-radius:50%!important;
      font:700 16px Arial,sans-serif!important; line-height:1!important;
      box-shadow:0 2px 9px #0003!important; cursor:pointer!important;
    }
    #edma-controls #edma-manual-update {
      background:#173c50!important;color:#fff!important;
      border:1px solid #ffffff70!important;
    }
    #edma-controls #edma-theme-button {
      background:#e8c47e!important;color:#26364a!important;
      border:1px solid #ffffff70!important;
    }
    #edma-back-button {
      position:fixed!important;z-index:99998!important;
      right:10px!important;left:auto!important;top:auto!important;
      bottom:calc(10px + env(safe-area-inset-bottom))!important;
      background:#a87931!important;color:#fff!important;
      border:1px solid #ffffff70!important;
    }
    .brand-word.edma-logo-slot:before{display:none!important}
    .edma-brand-logo {
      display:block!important;width:min(260px,76vw)!important;
      height:auto!important;max-height:90px!important;object-fit:contain!important;
    }
    @media(max-width:380px) {
      #edma-controls{left:8px!important;gap:5px!important}
      #edma-controls #edma-manual-update,
      #edma-controls #edma-theme-button,
      #edma-back-button {
        width:30px!important;min-width:30px!important;
        max-width:30px!important;height:30px!important;
        min-height:30px!important;font-size:15px!important;
      }
      #edma-back-button{right:8px!important}
    }
  `;
  document.head.appendChild(compactStyle);




  const box = document.createElement("div");
  box.id = "edma-update-box";
  box.innerHTML = '<div class="edma-update-info"><b>تحديث جديد من خدمة</b><small>في نسخة أحدث جاهزة.</small></div><button id="edma-update-now" type="button">تحديث الآن</button><button id="edma-update-close" type="button">×</button>';
  document.body.appendChild(box);

  const manualUpdate = document.createElement("button");
  manualUpdate.id = "edma-manual-update";
  manualUpdate.type = "button";
  manualUpdate.textContent = "↻";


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


  if (isMarriage) {
    box.remove();
    manualUpdate.remove();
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

    const compactControls = document.createElement("div");
    compactControls.id = "edma-controls";
    compactControls.appendChild(manualUpdate);
    compactControls.appendChild(themeButton);
    document.body.appendChild(compactControls);

    const sectionRoutes = [
      ["/craftsmen/", "edma-section-craftsmen"],
      ["/delivery/", "edma-section-delivery"],
      ["/games/", "edma-section-games"],
      ["/market/", "edma-section-market"],
      ["/good-deeds/", "edma-section-good-deeds"]
    ];
    const currentPath = window.location.pathname.toLowerCase();
    sectionRoutes.forEach(([route, className]) => {
      if (currentPath.includes(route)) document.body.classList.add(className);
    });

    document.querySelectorAll(".brand-word").forEach(node => {
      const logo = document.createElement("img");
      logo.className = "edma-brand-logo";
      logo.src = new URL("brand-mark.svg", scriptURL).href;
      logo.alt = "خدمة 5EDMA";
      logo.decoding = "async";
      node.classList.add("edma-logo-slot");
      node.replaceChildren(logo);
    });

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