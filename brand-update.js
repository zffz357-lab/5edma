(() => {
  if (!("serviceWorker" in navigator)) return;

  const scriptURL = document.currentScript && document.currentScript.src;
  if (!scriptURL) return;

  const swURL = new URL("sw.js", scriptURL);
  const scopeURL = new URL("./", scriptURL);
  const path = window.location.pathname;
  const isMarriage = /\/marriage(?:\/|$)/i.test(path);
  const isHome = path === scopeURL.pathname || path === scopeURL.pathname + "index.html";
  const isAdmin = /\/admin(?:\/|$)/i.test(path);
  const isCraftsmen = /\/craftsmen(?:\/|$)/i.test(path);

  const RELEASE_VERSION = "2026-12-07-8";
  const PENDING_KEY = "5edma_pending_customer_release";
  const SEEN_KEY = "5edma_seen_customer_release";
  const hadControllerAtStart = !!navigator.serviceWorker.controller;
  const VIEW_STATE_KEY = "5edma_view_state_v1";

  function saveCurrentViewState(forceTop = false) {
    if (isMarriage) return;
    try {
      if (forceTop) sessionStorage.setItem("5edma_update_return_top", "1");
      const returnTop = sessionStorage.getItem("5edma_update_return_top") === "1";
      const u = new URL(location.href);
      u.searchParams.delete("_5edma_refresh");
      sessionStorage.setItem(VIEW_STATE_KEY, JSON.stringify({
        path: u.pathname,
        search: u.search,
        hash: u.hash,
        x: returnTop ? 0 : scrollX,
        y: returnTop ? 0 : scrollY
      }));
    } catch (_) {}
  }

  function restoreCurrentViewState() {
    if (isMarriage) return;
    const u = new URL(location.href);
    if (!u.searchParams.has("_5edma_refresh")) return;
    try {
      const saved = JSON.parse(sessionStorage.getItem(VIEW_STATE_KEY) || "null");
      u.searchParams.delete("_5edma_refresh");
      history.replaceState(history.state, "", u.href);
      if (saved && saved.path === u.pathname &&
          saved.search === u.search && saved.hash === u.hash) {
        const restore = () => scrollTo(saved.x || 0, saved.y || 0);
        requestAnimationFrame(() => {
          restore();
          setTimeout(restore, 300);
          setTimeout(restore, 900);
        });
      }
      sessionStorage.removeItem(VIEW_STATE_KEY);
      sessionStorage.removeItem("5edma_update_return_top");
    } catch (_) {}
  }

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
      margin:22px auto 18px!important;
      padding:12px!important;
      direction:rtl!important;
      background:linear-gradient(135deg,#ffffffed,#edf5f5ed)!important;
      border:1px solid #d8e4e8!important;
      border-radius:17px!important;
      box-shadow:0 7px 22px #17254116!important;
    }
    #edma-controls button {
      position:static!important;
      display:inline-flex!important;
      align-items:center!important;
      justify-content:center!important;
      gap:6px!important;
      width:auto!important;
      min-width:0!important;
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

    /* زر العودة العائم */
    #edma-back-button {
      position:fixed!important;
      z-index:9998!important;
      right:12px!important;
      bottom:16px!important;
      inset-inline-start:auto!important;
      display:inline-flex!important;
      align-items:center!important;
      justify-content:center!important;
      width:auto!important;
      max-width:calc(100vw - 24px)!important;
      min-height:36px!important;
      margin:0!important;
      padding:8px 13px!important;
      border:1px solid #ffffff70!important;
      border-radius:12px!important;
      background:linear-gradient(120deg,#a87931,#c99a50)!important;
      color:#fff!important;
      box-shadow:0 5px 18px #17254135!important;
      font:800 11px/1.3 'Cairo','Tajawal',Tahoma,sans-serif!important;
      white-space:nowrap!important;
      cursor:pointer!important;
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

    /* لوحة أخبار التحديث للزبائن فقط */
    #edma-release-overlay {
      position:fixed;
      inset:0;
      z-index:100000;
      display:none;
      align-items:center;
      justify-content:center;
      padding:18px;
      background:#091629c9;
      backdrop-filter:blur(7px);
      direction:rtl;
      font-family:'Cairo','Tajawal',Tahoma,sans-serif;
    }
    #edma-release-overlay.show {display:flex}
    #edma-release-panel {
      width:min(460px,100%);
      max-height:min(82vh,680px);
      overflow:auto;
      padding:23px 19px 19px;
      border:1px solid #e8d6ad;
      border-radius:24px;
      background:linear-gradient(145deg,#fffdf8,#f5f0e5);
      color:#23344b;
      box-shadow:0 24px 80px #0006;
      text-align:right;
    }
    #edma-release-icon {
      width:58px;
      height:58px;
      display:grid;
      place-items:center;
      margin:0 auto 10px;
      border-radius:19px;
      background:linear-gradient(145deg,#f8e6b9,#e8c77e);
      color:#70501c;
      font-size:29px;
      box-shadow:0 7px 18px #b58b3a30;
    }
    #edma-release-panel h2 {
      margin:7px 0 5px;
      color:#263d51;
      font-size:22px;
      font-weight:900;
      text-align:center;
    }
    #edma-release-subtitle {
      margin:0 0 18px;
      color:#718093;
      font-size:12px;
      line-height:1.8;
      text-align:center;
    }
    .edma-release-item {
      display:flex;
      align-items:flex-start;
      gap:10px;
      margin:10px 0;
      padding:12px;
      border:1px solid #e5e9e8;
      border-radius:14px;
      background:#fff;
      color:#35465a;
      font-size:13px;
      line-height:1.8;
    }
    .edma-release-check {
      flex:0 0 23px;
      width:23px;
      height:23px;
      display:grid;
      place-items:center;
      margin-top:1px;
      border-radius:50%;
      background:#d9f1e3;
      color:#16804b;
      font-size:14px;
      font-weight:900;
    }
    #edma-release-ok {
      width:100%!important;
      min-height:45px!important;
      margin-top:15px!important;
      border:0!important;
      border-radius:13px!important;
      background:linear-gradient(120deg,#173e52,#16847e)!important;
      color:#fff!important;
      font:900 14px 'Cairo','Tajawal',Tahoma,sans-serif!important;
      cursor:pointer!important;
      box-shadow:0 7px 18px #176b7040!important;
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
    body.edma-dark-mode #edma-release-panel {
      background:linear-gradient(145deg,#1d2a3d,#26374b);
      border-color:#526078;
      color:#edf2f8;
    }
    body.edma-dark-mode #edma-release-panel h2 {color:#f5f7fb}
    body.edma-dark-mode #edma-release-subtitle {color:#bac7d8}
    body.edma-dark-mode .edma-release-item {
      background:#26374b;
      border-color:#40536a;
      color:#edf2f8;
    }
    @media(max-width:380px) {
      #edma-controls {gap:6px!important;padding:10px!important}
      #edma-controls button {font-size:10px!important;padding:7px 9px!important}
      #edma-back-button {right:8px!important;bottom:12px!important;font-size:10px!important}
      .brand-word.edma-text-brand {font-size:34px!important}
      .brand-word.edma-text-brand span {font-size:12px!important}
      #edma-release-panel {padding:19px 14px 15px}
    }
  `;
  document.head.appendChild(style);

  const updateBox = document.createElement("div");
  updateBox.id = "edma-update-box";
  updateBox.innerHTML =
    '<div class="edma-update-info"><b>تحديث جديد من خدمة</b><small>في نسخة أحدث جاهزة.</small></div><button id="edma-update-now" type="button">تحديث</button><button id="edma-update-close" type="button">×</button>';
  document.body.appendChild(updateBox);
  if (isCraftsmen) updateBox.remove();

  const manualUpdate = document.createElement("button");
  manualUpdate.id = "edma-manual-update";
  manualUpdate.type = "button";
  manualUpdate.textContent = "⟳ تحديث التطبيق";
  manualUpdate.title = "تحديث التطبيق";

  let registration = null;
  let refreshing = false;

  function markReleasePending() {
    try {
      localStorage.setItem(PENDING_KEY, RELEASE_VERSION);
    } catch (_) {}
  }

  function showReleaseNotes() {
    if (isMarriage || isAdmin || isCraftsmen) return;
    let pending = "";
    let seen = "";
    try {
      pending = localStorage.getItem(PENDING_KEY) || "";
      seen = localStorage.getItem(SEEN_KEY) || "";
    } catch (_) {}
    if (pending !== RELEASE_VERSION || seen === RELEASE_VERSION) return;

    const overlay = document.createElement("div");
    overlay.id = "edma-release-overlay";
    overlay.setAttribute("role","dialog");
    overlay.setAttribute("aria-modal","true");
    overlay.setAttribute("aria-labelledby","edma-release-title");
    overlay.innerHTML = `
      <section id="edma-release-panel">
        <div id="edma-release-icon">✨</div>
        <h2 id="edma-release-title">شو الجديد في خدمة؟</h2>
        <p id="edma-release-subtitle">أهلاً بك! أضفنا تحسينات جديدة حتى تكون تجربتك أسهل وأوضح.</p>
        <div class="edma-release-item"><span class="edma-release-check">✓</span><span>أوصاف أوضح للأقسام لتعرف بسرعة شو بتقدّم كل خدمة قبل ما تدخل عليها.</span></div>
        <div class="edma-release-item"><span class="edma-release-check">✓</span><span>تسهيل الوصول إلى أصحاب المهن وخدمات التوصيل والسوق والعروض.</span></div>
        <div class="edma-release-item"><span class="edma-release-check">✓</span><span>تحسينات على شكل التطبيق والتنقّل بين صفحاته لتكون التجربة أريح.</span></div>
        <button id="edma-release-ok" type="button">حسناً، دخول إلى التطبيق</button>
      </section>
    `;
    document.body.appendChild(overlay);
    overlay.classList.add("show");

    overlay.querySelector("#edma-release-ok").addEventListener("click", () => {
      try {
        localStorage.setItem(SEEN_KEY, RELEASE_VERSION);
        localStorage.removeItem(PENDING_KEY);
      } catch (_) {}
      overlay.remove();
    });
  }

  function reloadFresh() {
    saveCurrentViewState();
    const url = new URL(window.location.href);
    url.searchParams.set("_5edma_refresh", Date.now());
    window.location.replace(url.href);
  }

  async function updateNow() {
    saveCurrentViewState(true);
    manualUpdate.disabled = true;
    manualUpdate.textContent = "… جارٍ التحديث";
    try {
      if (registration) {
        await registration.update();
        if (registration.waiting) {
          markReleasePending();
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
  updateBox.querySelector("#edma-update-close").addEventListener("click", () => updateBox.classList.remove("show"));
  updateBox.querySelector("#edma-update-now").addEventListener("click", updateNow);

  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (isMarriage || refreshing) return;
    refreshing = true;
    if (hadControllerAtStart && !isAdmin) markReleasePending();
    reloadFresh();
  });

  if (isMarriage) {
    updateBox.remove();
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
      backButton.addEventListener("click", () => {
        const isAdminMain = /\/admin\/(?:index\.html)?$/i.test(path);
        const isAdminSubpage = /\/admin\//i.test(path) && !isAdminMain;
        const fallback = isAdminMain
          ? scopeURL.href
          : isAdminSubpage
            ? new URL("admin/index.html", scopeURL).href
            : scopeURL.href;
        try {
          const insideCraftsmenHistory =
            isCraftsmen &&
            location.hash.startsWith("#profession=") &&
            history.state &&
            history.state.craftsmenProfession;

          const sameSitePreviousPage =
            history.length > 1 &&
            document.referrer &&
            new URL(document.referrer).origin === location.origin;

          if (insideCraftsmenHistory || sameSitePreviousPage) {
            history.back();
          } else {
            location.href = fallback;
          }
        } catch (_) {
          location.href = fallback;
        }
      });
      document.body.appendChild(backButton);
    }

    controls.appendChild(themeButton);
    if (!isCraftsmen) controls.appendChild(manualUpdate);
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

      let arabic = node.querySelector(":scope > .edma-logo-text");
      let english = node.querySelector(":scope > .edma-english-brand");

      if (!arabic) {
        arabic = document.createElement("span");
        arabic.className = "edma-logo-text";
      }
      if (!english) {
        english = document.createElement("span");
        english.className = "edma-english-brand";
      }

      // كلمة عربية كاملة، بلا تقسيم أو استبدال أي حرف
      arabic.textContent = "خدمة";
      english.textContent = "5EDMA";
      node.replaceChildren(arabic, english);


      // راية سورية صغيرة مكان نقطتي التاء المربوطة
      if (node.classList.contains("edma-home-logo")) {
        const oldFlight = document.getElementById("edma-syria-flight");
        const oldArch = document.getElementById("edma-syria-arch");
        if (oldFlight) oldFlight.remove();
        if (oldArch) oldArch.remove();

        let flag = arabic.querySelector("#edma-tiny-syria-flag");
        if (!flag) {
          flag = document.createElement("span");
          flag.id = "edma-tiny-syria-flag";
          flag.setAttribute("aria-hidden", "true");
          flag.innerHTML = `
            <svg viewBox="0 0 38 16" xmlns="http://www.w3.org/2000/svg">
              <defs>
                <clipPath id="edma-mini-flag-clip">
                  <path d="M2 1
                    C9 -1 16 3 22 1
                    C28 -1 33 2 36 1
                    L36 13
                    C29 15 23 11 17 13
                    C11 15 6 12 2 14 Z"/>
                </clipPath>
                <linearGradient id="edma-mini-green" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stop-color="#43b66d"/>
                  <stop offset=".48" stop-color="#168b45"/>
                  <stop offset="1" stop-color="#075c31"/>
                </linearGradient>
                <linearGradient id="edma-mini-white" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stop-color="#ffffff"/>
                  <stop offset=".55" stop-color="#f8f8f4"/>
                  <stop offset="1" stop-color="#d9dfdc"/>
                </linearGradient>
                <linearGradient id="edma-mini-black" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stop-color="#303438"/>
                  <stop offset="1" stop-color="#080a0b"/>
                </linearGradient>
              </defs>

              <!-- السارية ثابتة من جهة اليسار -->
              <path d="M1.5 0.5 L1.5 15"
                    stroke="#d8c49b" stroke-width="1.25"
                    stroke-linecap="round"/>
              <circle cx="1.5" cy=".8" r="1"
                      fill="#f3d89e"/>

              <!-- القماش المرفرف باتجاه اليمين -->
              <g class="edma-mini-cloth" clip-path="url(#edma-mini-flag-clip)">
                <rect x="1" y="0" width="36" height="4.8"
                      fill="url(#edma-mini-green)"/>
                <rect x="1" y="4.8" width="36" height="4.4"
                      fill="url(#edma-mini-white)"/>
                <rect x="1" y="9.2" width="36" height="5"
                      fill="url(#edma-mini-black)"/>

                <path d="M3 2.2 Q18 0 35 2"
                      fill="none" stroke="#ffffff"
                      stroke-width=".65" opacity=".35"/>

                <!-- النجوم الثلاث داخل الشريط الأبيض -->
                <g class="edma-mini-stars"
                   fill="#d71920"
                   stroke="#ffb0b0"
                   stroke-width=".18"
                   text-anchor="middle"
                   font-family="Arial,sans-serif"
                   font-size="4.2">
                  <text x="10" y="8.3">★</text>
                  <text x="19" y="8.3">★</text>
                  <text x="28" y="8.3">★</text>
                </g>
              </g>

              <!-- لمعة خفيفة على القماش -->
              <path d="M3 1.7 Q18 .1 34 1.7"
                    fill="none" stroke="#ffffff"
                    stroke-width=".45" opacity=".28"/>
            </svg>`;
          arabic.appendChild(flag);
        }
      }

    });

  }


  function watch(reg) {
    registration = reg;
    window.edmaRegistration = reg;
    if (!isMarriage && !isCraftsmen && reg.waiting && navigator.serviceWorker.controller) {
      updateBox.classList.add("show");
    }
    reg.addEventListener("updatefound", () => {
      const worker = reg.installing;
      if (!worker) return;
      worker.addEventListener("statechange", () => {
        if (!isMarriage && !isCraftsmen && worker.state === "installed" && navigator.serviceWorker.controller) {
          markReleasePending();
          updateBox.classList.add("show");
        }
      });
    });
  }

  window.addEventListener("load", async () => {
    restoreCurrentViewState();
    showReleaseNotes();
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