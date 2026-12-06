/* Ardesia mini: a pen layer you can put over any web page, built for the slides (reveal.js).
   Add to a slide page, once:   <script src="/toolbox/ardesia-mini.js" defer></script>
   A small round button appears at the bottom right. Tap it to write over the slide.
   - Pen · highlighter · eraser · thick vector · ✋ (use the slide underneath, drawings stay) · colours · size
   - ▦ turns the layer into a whiteboard with a grid; ↶ undo, 🗑 clear this slide
   - every slide keeps its own drawings while the page is open (they are not saved when the page closes)
   Shortcut on a computer: Ctrl+Shift+A. Classic script on purpose: it finds the other files next to itself. */
(function () {
  if (window.__ardesiaMini) return;
  window.__ardesiaMini = true;
  var self = document.currentScript && document.currentScript.src;
  if (!self) return;
  var core = new URL("ardesia-core.js", self).href;

  var CSS = [
    ":host{all:initial}",
    "*{box-sizing:border-box}",
    ".layer{position:fixed;left:0;top:0;width:100vw;height:100vh;z-index:2147483000;display:none}",
    ".layer.on{display:block}",
    "canvas{position:absolute;left:0;top:0;width:100%;height:100%;display:block;touch-action:none}",
    ".layer.hand canvas{pointer-events:none}",
    ".launch{position:fixed;right:14px;bottom:14px;z-index:2147483001;width:52px;height:52px;border-radius:50%;border:0;background:#0c2823;color:#c6f432;opacity:.55;box-shadow:0 2px 10px rgba(0,0,0,.35);cursor:pointer;display:flex;align-items:center;justify-content:center;padding:0}",
    ".launch:hover,.launch:focus-visible{opacity:1}.launch.on{display:none}",
    ".bar{position:fixed;z-index:2147483002;display:none;align-items:center;gap:4px;padding:6px;border-radius:14px;background:#0c2823;border:1px solid #3a524d;box-shadow:0 6px 22px rgba(0,0,0,.45);font:14px system-ui,sans-serif;color:#fff;touch-action:none;max-width:96vw;flex-wrap:wrap;justify-content:center}",
    ".bar.on{display:flex}",
    ".bar button{width:46px;height:46px;border-radius:10px;border:1px solid #3a524d;background:#0f3a33;color:#fff;cursor:pointer;display:flex;align-items:center;justify-content:center;padding:0;font-size:18px}",
    ".bar button svg{width:26px;height:26px}",
    ".bar button[aria-pressed=true]{background:#c6f432;color:#00302a;border-color:#c6f432}",
    ".bar button:disabled{opacity:.35}",
    ".bar .sw i{display:block;width:24px;height:24px;border-radius:50%;background:var(--c);border:2px solid #fff}",
    ".bar .sw.auto i{background:linear-gradient(135deg,#fff 50%,#1f2322 50%)}",
    ".bar .sw[aria-pressed=true]{background:#0f3a33;border-color:#c6f432;box-shadow:0 0 0 2px #c6f432}",
    ".bar .grip{width:22px;cursor:grab;border:0;background:none;color:#b7c4c0}",
    ".bar .sep{width:1px;height:30px;background:#3a524d;margin:0 3px}"
  ].join("");

  var S = function (d) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' + d + "</svg>"; };
  var ICON = {
    pen: S('<path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 013 3L8 19z"/><path d="M14.5 6.5l3 3"/>'),
    hl: S('<path d="M9 14l7-9 4 3-7 9z"/><path d="M9 14l-2 4 4-1"/><path d="M4 21h8" stroke-width="3" opacity=".45"/>'),
    eraser: S('<path d="M9 20h11"/><path d="M5 15l8-9 6 5-6 7H8z"/><path d="M9.5 10.5l6 5"/>'),
    vector: S('<path d="M4 20L17 7" stroke-width="3.4"/><path d="M12 5h8v8z" fill="currentColor" stroke-width="1.2"/>'),
    hand: S('<path d="M8 12V6a1.5 1.5 0 013 0v5m0-1V4.5a1.5 1.5 0 013 0V11m0-1.5a1.5 1.5 0 013 0V15a6 6 0 01-6 6h-1a6 6 0 01-5-3l-2-3.5a1.5 1.5 0 012.4-1.7L8 14"/>'),
    grid: S('<rect x="4" y="4" width="16" height="16" rx="1"/><path d="M4 9.3h16M4 14.7h16M9.3 4v16M14.7 4v16"/>'),
    undo: S('<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 010 12h-3"/>'),
    trash: S('<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>'),
    close: S('<path d="M6 6l12 12M18 6L6 18"/>'),
    size: S('<circle cx="6" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="3" fill="currentColor"/><circle cx="19" cy="12" r="4.5" fill="currentColor"/>')
  };

  import(core).then(function (m) {
    var host = document.createElement("div");
    host.id = "ardesia-mini"; document.body.appendChild(host);
    var root = host.attachShadow({ mode: "open" });
    root.innerHTML = '<style>' + CSS + '</style><div class="layer" id="layer"><canvas id="cv"></canvas></div><button class="launch" id="launch" title="Write on the slide (Ctrl+Shift+A)" aria-label="Write on the slide">' + ICON.pen + '</button><div class="bar" id="bar" role="toolbar" aria-label="Ardesia"></div>';
    var $ = function (id) { return root.getElementById(id); };
    var layer = $("layer"), bar = $("bar"), launch = $("launch");

    /* light or dark ink: from the colour found under the middle of the window (slide background) */
    var dark = false;
    function measureDark() {
      var els = document.elementsFromPoint(innerWidth / 2, innerHeight / 2);
      for (var i = 0; i < els.length; i++) {
        if (els[i] === host) continue;
        var m = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/.exec(getComputedStyle(els[i]).backgroundColor);
        if (m && (m[4] === undefined || +m[4] > 0.5)) { dark = (0.299 * m[1] + 0.587 * m[2] + 0.114 * m[3]) < 128; return; }
      }
      dark = false;
    }
    function pageDark() { return dark; }
    function theme() {
      return pageDark()
        ? m.makeTheme("dark", { fg: "#ffffff", bg: "#071d19", card: "#0c2823", acc: "#c6f432" })
        : m.makeTheme("light", { fg: "#1f2322", bg: "#f7f8f4", card: "#f3f5f3", acc: "#009b28" });
    }

    var board = m.createBoard($("cv"), { virtual: false, transparent: true, grid: "none", keys: false, theme: theme, tools: ["pen", "hl", "eraser", "vector"], onChange: function (t) { if (t === "state" && board) paint(); } });
    var hand = false, boardOn = false, sizes = 3;

    /* toolbar */
    var colors = [["fg", "#1f2322"], ["red", "#d93a2b"], ["blue", "#1f5fbf"], ["green", "#1a8a3a"], ["orange", "#e07a10"]];
    var html = '<button class="grip" id="grip" aria-label="Move the toolbar" title="Drag to move">⋮⋮</button>';
    [["pen", "Pen"], ["hl", "Highlighter"], ["eraser", "Eraser"], ["vector", "Thick vector"]].forEach(function (t) { html += '<button data-tool="' + t[0] + '" title="' + t[1] + '" aria-label="' + t[1] + '">' + ICON[t[0]] + "</button>"; });
    html += '<button id="hand" title="Use the slide (drawings stay)" aria-label="Use the slide">' + ICON.hand + '</button><span class="sep"></span>';
    colors.forEach(function (c) { html += '<button class="sw' + (c[0] === "fg" ? " auto" : "") + '" data-c="' + c[0] + '" aria-label="Colour ' + c[0] + '"><i style="--c:' + c[1] + '"></i></button>'; });
    html += '<button id="size" title="Size" aria-label="Size">' + ICON.size + '</button><span class="sep"></span>';
    html += '<button id="board" title="Whiteboard with grid" aria-label="Whiteboard">' + ICON.grid + '</button><button id="undo" title="Undo" aria-label="Undo">' + ICON.undo + '</button><button id="clear" title="Clear this slide" aria-label="Clear this slide">' + ICON.trash + '</button><button id="close" title="Close" aria-label="Close">' + ICON.close + "</button>";
    bar.innerHTML = html;

    function paint() {
      var s = board.state();
      [].forEach.call(bar.querySelectorAll("[data-tool]"), function (b) { b.setAttribute("aria-pressed", String(!hand && b.dataset.tool === s.tool)); });
      [].forEach.call(bar.querySelectorAll("[data-c]"), function (b) { b.setAttribute("aria-pressed", String(b.dataset.c === s.color)); });
      $("hand").setAttribute("aria-pressed", String(hand)); $("board").setAttribute("aria-pressed", String(boardOn));
      $("undo").disabled = !s.canUndo;
      layer.classList.toggle("hand", hand);
    }
    bar.addEventListener("click", function (e) {
      var b = e.target.closest("button"); if (!b) return;
      if (b.dataset.tool) { hand = false; board.setTool(b.dataset.tool); }
      else if (b.dataset.c) board.setColor(b.dataset.c);
      else if (b.id === "hand") hand = !hand;
      else if (b.id === "size") { sizes = (sizes % 3) + 1; board.setSize(sizes - 1); }
      else if (b.id === "board") { boardOn = !boardOn; board.setOpaque(boardOn); board.setGrid({ kind: boardOn ? "grid" : "none" }); }
      else if (b.id === "undo") board.undo();
      else if (b.id === "clear") board.clearPage();
      else if (b.id === "close") return show(false);
      paint();
    });

    /* drag the toolbar */
    var drag = null;
    $("grip").addEventListener("pointerdown", function (e) { var r = bar.getBoundingClientRect(); drag = { dx: e.clientX - r.left, dy: e.clientY - r.top }; $("grip").setPointerCapture(e.pointerId); e.preventDefault(); });
    $("grip").addEventListener("pointermove", function (e) { if (!drag) return; bar.style.left = Math.max(0, Math.min(innerWidth - 60, e.clientX - drag.dx)) + "px"; bar.style.top = Math.max(0, Math.min(innerHeight - 60, e.clientY - drag.dy)) + "px"; bar.style.right = "auto"; bar.style.bottom = "auto"; bar.style.transform = "none"; });
    $("grip").addEventListener("pointerup", function () { drag = null; });
    bar.style.left = "50%"; bar.style.bottom = "14px"; bar.style.transform = "translateX(-50%)";

    function show(on) {
      layer.classList.toggle("on", on); bar.classList.toggle("on", on); launch.classList.toggle("on", on);
      if (on) { measureDark(); board.resize(); board.redraw(); paint(); }
    }
    launch.addEventListener("click", function () { show(true); });
    document.addEventListener("keydown", function (e) { if (e.ctrlKey && e.shiftKey && (e.key === "A" || e.key === "a")) { e.preventDefault(); show(!layer.classList.contains("on")); } });

    /* every slide keeps its own drawings (reveal.js) */
    var pages = {}, curKey = "page";
    function keyOf() { try { var i = window.Reveal.getIndices(); return i.h + "." + i.v; } catch (e) { return "page"; } }
    function switchSlide() {
      var k = keyOf(); if (k === curKey) return;
      pages[curKey] = board.getDoc();
      curKey = k; setTimeout(function () { measureDark(); board.redraw(); }, 450);
      board.loadDoc(pages[k] || { pages: [{ objs: [] }], cur: 0 });
    }
    function hookReveal() { if (window.Reveal && window.Reveal.on) { window.Reveal.on("slidechanged", switchSlide); curKey = keyOf(); return true; } return false; }
    if (!hookReveal()) { var tries = 0, t = setInterval(function () { if (hookReveal() || ++tries > 40) clearInterval(t); }, 250); }
    window.ardesiaMini = { open: function () { show(true); }, close: function () { show(false); }, board: board };
    paint();
  }).catch(function (e) { console.error("Ardesia mini could not load:", e); });
})();
