/* App di classe: installazione e comportamento dentro l'app.
   Caricato nell'<head> delle pagine di una classe (vedi _app-head.html in ogni cartella). */
(() => {
  const meta = document.querySelector('meta[name="classe-app"]');
  if (!meta) return;
  const base = meta.content, nome = meta.dataset.nome;
  const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isHome = () => location.pathname.replace(/index\.html$/, "") === base;
  let ask = null, btn = null, note = null;

  // l'evento può arrivare prima che la pagina sia pronta: si ascolta subito
  addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); ask = e; if (btn) btn.hidden = false; });
  addEventListener("appinstalled", () => { ask = null; if (btn) btn.hidden = true; });

  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
    addEventListener("load", async () => {
      try {
        await navigator.serviceWorker.register("/didattica/classe-sw.js", { scope: base });
        const reg = await navigator.serviceWorker.ready;
        const used = performance.getEntriesByType("resource").map((r) => r.name);
        const frames = [...document.querySelectorAll("iframe[src]")].map((f) => f.src);
        reg.active.postMessage({ opened: [...new Set([location.href, ...used, ...frames])] });
      } catch (e) {}
    });
  }

  // «↻ Aggiorna»: la logica è quella del Toolbox (/toolbox/refresh.js), caricata solo al primo tocco
  const loadRefresh = () => window.TbRefresh ? Promise.resolve(window.TbRefresh) : new Promise((ok, no) => {
    const s = document.createElement("script");
    s.src = "/toolbox/refresh.js"; s.setAttribute("data-manual", "");
    s.onload = () => (window.TbRefresh ? ok(window.TbRefresh) : no()); s.onerror = no;
    document.head.appendChild(s);
  });
  const updateButton = (cls) => {
    const b = document.createElement("button");
    b.type = "button"; b.className = cls; b.textContent = "↻ Aggiorna";
    b.title = "Cerca una versione più recente di questa pagina e ricarica";
    b.addEventListener("click", async () => {
      try { (await loadRefresh()).run(b); }
      catch (e) { alert("Sei offline: resta la versione salvata."); }
    });
    return b;
  };

  document.addEventListener("DOMContentLoaded", () => {
    // appena ricaricata dal pulsante «Aggiorna»: refresh.js dice «Aggiornato ✓»
    try { if (sessionStorage.getItem("tb-refreshed")) loadRefresh().catch(() => {}); } catch (e) {}
    // icona e nome per iPhone/iPad: quelli della classe, non quelli generali del sito
    document.querySelectorAll('link[rel="apple-touch-icon"]:not([data-classe])').forEach((l) => l.remove());
    document.querySelectorAll('meta[name="apple-mobile-web-app-title"]').forEach((m) => { m.content = nome; });

    const css = document.createElement("style");
    css.textContent = ".classe-install{margin:.25rem 0 1rem}.classe-note{display:inline-block;margin-left:.75rem}" +
      ".classe-dock{position:fixed;left:.75rem;bottom:calc(.75rem + env(safe-area-inset-bottom));z-index:1050;display:flex;gap:.5rem}" +
      ".classe-dock .btn{box-shadow:0 2px 10px rgba(0,0,0,.3)}";
    document.head.appendChild(css);

    if (!standalone && isHome()) {
      const box = document.createElement("div");
      box.className = "classe-install";
      btn = document.createElement("button");
      btn.type = "button"; btn.className = "btn btn-primary btn-sm";
      btn.textContent = "⤓ Installa l'app " + nome;
      btn.hidden = !(ask || ios);          // iOS non ha la richiesta automatica: il pulsante spiega i passi
      note = document.createElement("span");
      note.className = "classe-note"; note.setAttribute("role", "status");
      btn.addEventListener("click", async () => {
        if (ask) { ask.prompt(); await ask.userChoice; ask = null; btn.hidden = true; return; }
        note.textContent = "Tocca Condividi, poi «Aggiungi a schermata Home».";
      });
      box.append(btn, updateButton("btn btn-outline-secondary btn-sm ms-2"), note);
      const head = document.getElementById("title-block-header") || document.querySelector("main");
      if (head) head.appendChild(box);
    }

    if (standalone) {                      // nell'app non ci sono né "indietro" né "ricarica" del browser (iPhone/iPad)
      const dock = document.createElement("div");
      dock.className = "classe-dock";
      if (!isHome()) {
        const a = document.createElement("a");
        a.className = "btn btn-primary btn-sm classe-back"; a.href = base; a.textContent = "← " + nome;
        dock.appendChild(a);
      }
      dock.appendChild(updateButton("btn btn-secondary btn-sm"));
      document.body.appendChild(dock);
    }
  });

  // dentro l'app le pagine delle lezioni si aprono nella stessa finestra; slide e PDF restano come sono
  if (standalone) {
    document.addEventListener("click", (e) => {
      const a = e.target.closest && e.target.closest("a[target='_blank']");
      if (!a) return;
      const u = new URL(a.href, location.href);
      if (u.origin === location.origin && u.pathname.startsWith(base) && /(\/|\/index\.html)$/.test(u.pathname)) a.target = "_self";
    }, true);
  }
})();
