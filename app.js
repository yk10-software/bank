(function () {
  "use strict";
  var D = window.SHK;
  if (!D) return;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  var fmt = function (n, digits) {
    return Number(n).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  };
  var decimalsFor = function () { return 2; };
  var telHref = function (p) {
    var d = p.replace(/[^\d+]/g, "");
    if (d.charAt(0) === "0") d = "+963" + d.slice(1);
    return "tel:" + d;
  };
  var prettyPhone = function (p) { return p.replace(/^(\d{4})(\d{3})(\d{3})$/, "$1 $2 $3"); };
  // Arabic number agreement: 3–10 take the plural, 11+ take the accusative singular
  var count = function (n, plural, single) { return n + " " + (n >= 3 && n <= 10 ? plural : single); };
  var waHref = function (text) {
    return "https://wa.me/" + D.contact.whatsapp + (text ? "?text=" + encodeURIComponent(text) : "");
  };

  /* ---------- Contact links ---------- */
  $$("[data-wa]").forEach(function (a) { a.href = waHref("مرحباً، لدي استفسار"); a.target = "_blank"; a.rel = "noopener"; });
  $$("[data-tel]").forEach(function (a) { a.href = telHref(D.contact.phone); });
  $$("[data-wa-transfer]").forEach(function (a) {
    a.href = "https://wa.me/" + D.contact.transferWhatsapp + "?text=" + encodeURIComponent("مرحباً، لدي استفسار عن حوالة");
    a.target = "_blank"; a.rel = "noopener";
  });
  $("#c-phone").textContent = prettyPhone(D.contact.phone);
  $("#c-email").textContent = D.contact.email;
  $("#c-email-link").href = "mailto:" + D.contact.email;
  $("#year").textContent = new Date().getFullYear();
  if (D.contact.license) $("#license").textContent = D.contact.license;
  if (D.legalName) $("#legal-name").textContent = D.legalName;

  var regs = $("#regulators");
  (D.regulators || []).forEach(function (r) {
    var li = document.createElement("li");
    var el = document.createElement(r.url ? "a" : "span");
    el.textContent = r.name;
    if (r.url) { el.href = r.url; el.target = "_blank"; el.rel = "noopener"; }
    li.appendChild(el);
    regs.appendChild(li);
  });

  var socialNames = { facebook: "فيسبوك", instagram: "إنستغرام", telegram: "تلغرام", youtube: "يوتيوب" };
  var social = $("#social");
  Object.keys(D.contact.social || {}).forEach(function (k) {
    var url = D.contact.social[k];
    if (!url) return;
    var li = document.createElement("li");
    li.innerHTML = '<a target="_blank" rel="noopener"></a>';
    li.firstChild.href = url;
    li.firstChild.textContent = socialNames[k] || k;
    social.appendChild(li);
  });

  /* ---------- Group brands ---------- */
  if (D.slogan) $("#slogan").textContent = "«" + D.slogan + "»";
  var brands = $("#brands");
  (D.brands || []).forEach(function (b) {
    var li = document.createElement("li");
    li.className = "brand-item";
    li.innerHTML = '<img alt="" width="120" height="152"><div><h3></h3><p class="brand-latin" dir="ltr"></p><p class="brand-line"></p></div>';
    $("img", li).src = b.logo;
    $("h3", li).textContent = b.name;
    $(".brand-latin", li).textContent = b.latin;
    var line = $(".brand-line", li);
    if (b.line) line.textContent = b.line; else line.remove();
    if (b.whatsapp) {
      var a = document.createElement("a");
      a.className = "brand-wa"; a.target = "_blank"; a.rel = "noopener";
      a.href = "https://wa.me/" + b.whatsapp;
      a.textContent = "واتساب " + b.name;
      li.lastChild.appendChild(a);
    }
    brands.appendChild(li);
  });

  $$("[data-areas]").forEach(function (ul) {
    (D.transferAreas || []).forEach(function (t) {
      var li = document.createElement("li");
      var a = document.createElement("a");
      a.href = t.map; a.target = "_blank"; a.rel = "noopener"; a.textContent = t.name;
      li.appendChild(a); ul.appendChild(li);
    });
  });

  /* ---------- Rate board ---------- */
  var toLatin = function (s) {
    return s.replace(/[٠-٩]/g, function (d) { return "٠١٢٣٤٥٦٧٨٩".indexOf(d); })
            .replace(/[٫,]/g, function (ch) { return ch === "٫" ? "." : ""; });
  };
  var state = { rates: D.rates, updatedAt: D.updatedAt, live: false };

  function renderMeta() {
    var updated = new Date(state.updatedAt);
    var timeStr = updated.toLocaleTimeString("ar-SY-u-nu-latn", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Damascus" });
    var dateStr = updated.toLocaleDateString("ar-SY-u-nu-latn", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Damascus" });
    $("#updated").textContent = isNaN(updated) ? "—" : "آخر تحديث " + dateStr + "، " + timeStr;
    $("#unit-note").textContent = D.base.unitNote;
    $("#unit-visible").textContent = D.base.unitNote;
    $("#demo-flag").hidden = state.live || !D.demo;
  }

  function renderBoard(animate) {
    var body = $("#rates-body");
    body.innerHTML = "";
    state.rates.forEach(function (r, i) {
      var dg = decimalsFor(r.buy);
      var ch = Number(r.change) || 0;
      var cls = ch > 0 ? "up" : ch < 0 ? "down" : "";
      var chg = ch > 0 ? "▲ " + fmt(ch, 2) + "%" : ch < 0 ? "▼ " + fmt(Math.abs(ch), 2) + "%" : "—";
      var chgLabel = ch > 0 ? "ارتفاع " : ch < 0 ? "انخفاض " : "دون تغيير";
      var tr = document.createElement("tr");
      tr.innerHTML =
        '<th scope="row"><div class="cur"><span class="cur-code"></span><span class="cur-meta"><span class="cur-name"></span><span class="chg"></span></span></div></th>' +
        '<td><span class="num buy"></span><span class="old"></span></td>' +
        '<td><span class="num sell"></span><span class="old"></span></td>';
      $(".cur-code", tr).textContent = r.code;
      $(".cur-name", tr).textContent = r.name;
      $(".buy", tr).textContent = fmt(r.buy, dg);
      $(".sell", tr).textContent = fmt(r.sell, dg);
      var olds = $$(".old", tr);
      olds[0].textContent = fmt(Math.round(r.buy * 100), 0) + " قديمة";
      olds[1].textContent = fmt(Math.round(r.sell * 100), 0) + " قديمة";
      var c = $(".chg", tr);
      c.textContent = chg;
      if (cls) c.classList.add(cls);
      c.setAttribute("aria-label", chgLabel + (ch ? fmt(Math.abs(ch), 2) + " بالمئة" : ""));
      if (animate && !reduce) {
        $$(".num", tr).forEach(function (n, j) { n.classList.add("flip"); n.style.setProperty("--d", (i * 90 + j * 45) + "ms"); });
      }
      body.appendChild(tr);
    });
    renderMeta();
  }

  /* ---------- Converter ---------- */
  var byCode = {};
  var from = $("#from"), to = $("#to"), amount = $("#amount");
  function setCurrencies() {
    var cur = [{ code: D.base.code, name: D.base.name, buy: 1, sell: 1 }].concat(state.rates);
    var keepFrom = from.value || "USD", keepTo = to.value || D.base.code;
    byCode = {};
    cur.forEach(function (c) { byCode[c.code] = c; });
    [from, to].forEach(function (sel) {
      sel.innerHTML = "";
      cur.forEach(function (c) {
        var o = document.createElement("option");
        o.value = c.code;
        o.textContent = c.code + "  " + c.name;
        sel.appendChild(o);
      });
    });
    from.value = byCode[keepFrom] ? keepFrom : "USD";
    to.value = byCode[keepTo] ? keepTo : D.base.code;
  }

  function convert() {
    var a = parseFloat(toLatin(amount.value)) || 0;
    var f = byCode[from.value], t = byCode[to.value];
    if (!f || !t) return;
    // We buy the currency the customer hands over, and sell the one they take.
    var syp = a * f.buy;
    var out = f.code === t.code ? a : syp / t.sell;
    var dg = out !== 0 && Math.abs(out) < 10 ? 3 : 2;
    $("#result-num").textContent = fmt(out, dg);
    $("#result-cur").textContent = t.name + (t.code === D.base.code && out ? " (" + fmt(Math.round(out * 100), 0) + " قديمة)" : "");

    var note;
    if (f.code === t.code) note = "اختر عملتين مختلفتين.";
    else if (t.code === D.base.code) note = "حسب سعر شراء " + f.code + ": " + fmt(f.buy, decimalsFor(f.buy));
    else if (f.code === D.base.code) note = "حسب سعر مبيع " + t.code + ": " + fmt(t.sell, decimalsFor(t.sell));
    else note = "عبر الليرة السورية: شراء " + f.code + " " + fmt(f.buy, decimalsFor(f.buy)) + "، مبيع " + t.code + " " + fmt(t.sell, decimalsFor(t.sell));
    $("#convert-note").textContent = note + ". السعر النهائي هو المعروض في الفرع لحظة المعاملة.";

    $("#wa-quote").href = waHref(
      "مرحباً، أريد تثبيت سعر: " + fmt(a, 2) + " " + f.code + " إلى " + t.code +
      " (المبلغ التقريبي " + fmt(out, dg) + " " + t.code + ")"
    );
  }
  $("#wa-quote").target = "_blank";
  $("#wa-quote").rel = "noopener";
  amount.addEventListener("input", convert);
  from.addEventListener("change", convert);
  to.addEventListener("change", convert);
  $("#swap").addEventListener("click", function () {
    var v = from.value; from.value = to.value; to.value = v;
    this.classList.toggle("spun");
    convert();
  });

  renderBoard(true);
  setCurrencies();
  convert();

  /* ---------- Live rates (rates worker) ---------- */
  function loadLive() {
    if (!D.ratesUrl || !window.fetch) return;
    var ctrl = window.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 8000);
    fetch(D.ratesUrl, { signal: ctrl ? ctrl.signal : undefined, cache: "no-cache" })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (j) {
        if (!j || !j.ok || !j.rates || !j.rates.length) return;
        var changed = JSON.stringify(j.rates) !== JSON.stringify(state.rates);
        state = { rates: j.rates, updatedAt: j.updatedAt || state.updatedAt, live: true };
        if (changed) { renderBoard(false); setCurrencies(); convert(); } else renderMeta();
      })
      .catch(function () { /* keep the last rates shown; the board shows their time */ })
      .then(function () { clearTimeout(timer); });
  }
  loadLive();
  setInterval(function () { if (!document.hidden) loadLive(); }, 300000);

  /* ---------- Tabs ---------- */
  $$("[data-tabs]").forEach(function (root) {
    var tabs = $$('[role="tab"]', root);
    function select(tab, focus) {
      tabs.forEach(function (t) {
        var on = t === tab;
        t.setAttribute("aria-selected", on);
        t.tabIndex = on ? 0 : -1;
        document.getElementById(t.getAttribute("aria-controls")).hidden = !on;
      });
      if (focus) tab.focus();
    }
    tabs.forEach(function (t, i) {
      t.addEventListener("click", function () { select(t); });
      t.addEventListener("keydown", function (e) {
        // RTL: ArrowLeft moves forward
        var k = e.key, n = null;
        if (k === "ArrowLeft") n = tabs[(i + 1) % tabs.length];
        if (k === "ArrowRight") n = tabs[(i - 1 + tabs.length) % tabs.length];
        if (k === "Home") n = tabs[0];
        if (k === "End") n = tabs[tabs.length - 1];
        if (n) { e.preventDefault(); select(n, true); }
      });
    });
  });

  /* ---------- Branches ---------- */
  var cities = [];
  D.branches.forEach(function (b) { if (cities.indexOf(b.city) < 0) cities.push(b.city); });
  $("#branch-count").innerHTML = "<strong>" + count(D.branches.length, "فروع", "فرعاً") + "</strong> للصرافة في <strong>" +
    count(cities.length, "محافظات", "محافظة") + "</strong> سورية";
  var hoursEl = $("#branches-hours");
  if (D.contact.hours) hoursEl.textContent = "أوقات الدوام: " + D.contact.hours + ".";
  else hoursEl.textContent = "اختر المحافظة أو ابحث باسم المنطقة، ثم افتح موقع الفرع على الخريطة.";

  var facts = $("#facts");
  [[D.branches.length, "فرعاً للصرافة"], [cities.length, "محافظات"], [(D.transferAreas || []).length - 1, "محافظات فيها مراكز حوالات"]].forEach(function (f) {
    if (!(f[0] > 0)) return;
    var d = document.createElement("div");
    d.innerHTML = "<dt></dt><dd></dd>";
    d.firstChild.textContent = f[0] >= 11 && f[1] === "محافظات" ? "محافظة" : f[1];
    d.lastChild.textContent = f[0];
    facts.appendChild(d);
  });

  var list = $("#branch-list"), filter = $("#city-filter"), q = $("#branch-q"), empty = $("#branch-empty");
  var activeCity = null;
  var norm = function (s) {
    return s.replace(/[ً-ْ]/g, "").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").toLowerCase();
  };
  function renderBranches() {
    var term = norm(q.value.trim());
    list.innerHTML = "";
    var shown = D.branches.slice().sort(function (a, b) {
      return (cities.indexOf(a.city) - cities.indexOf(b.city)) || (b.main ? 1 : 0) - (a.main ? 1 : 0);
    }).filter(function (b) {
      if (activeCity && b.city !== activeCity) return false;
      return !term || norm(b.city + " " + b.name + " " + b.address).indexOf(term) >= 0;
    });
    shown.forEach(function (b) {
      var li = document.createElement("li");
      li.className = "branch";
      li.innerHTML =
        '<div class="branch-city"></div>' +
        '<div class="branch-body"><div class="branch-name"></div><div class="branch-addr"></div></div>' +
        '<div class="branch-actions"><a class="b-map" target="_blank" rel="noopener">الموقع على الخريطة</a></div>';
      $(".branch-city", li).textContent = b.city;
      var nm = $(".branch-name", li);
      nm.textContent = b.name;
      if (b.main) { var t = document.createElement("span"); t.className = "tag"; t.textContent = "الرئيسي"; nm.appendChild(t); }
      var addr = $(".branch-addr", li);
      if (b.address) addr.textContent = b.address; else addr.remove();
      if (b.phone) {
        var tel = document.createElement("a");
        tel.className = "b-tel";
        tel.href = telHref(b.phone);
        tel.innerHTML = '<span>اتصل</span><bdi dir="ltr"></bdi>';
        tel.lastChild.textContent = prettyPhone(b.phone);
        $(".branch-actions", li).insertBefore(tel, $(".b-map", li));
      }
      $(".b-map", li).href = b.map ||
        ("https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent("شخاشيرو للصرافة " + (b.address || b.name)));
      list.appendChild(li);
    });
    empty.hidden = shown.length > 0;
  }
  ["كل المحافظات"].concat(cities).forEach(function (c, i) {
    var btn = document.createElement("button");
    btn.type = "button";
    var n = i === 0 ? D.branches.length : D.branches.filter(function (b) { return b.city === c; }).length;
    btn.innerHTML = '<span></span> <small></small>';
    btn.firstChild.textContent = c;
    btn.lastChild.textContent = n;
    btn.setAttribute("aria-pressed", i === 0);
    btn.addEventListener("click", function () {
      $$("button", filter).forEach(function (x) { x.setAttribute("aria-pressed", x === btn); });
      activeCity = i === 0 ? null : c;
      renderBranches();
    });
    filter.appendChild(btn);
  });
  q.addEventListener("input", renderBranches);
  renderBranches();

  /* ---------- Jobs ---------- */
  $("#c-jobs").href = "mailto:" + (D.contact.jobsEmail || D.contact.email) +
    "?subject=" + encodeURIComponent("طلب توظيف") +
    "&body=" + encodeURIComponent("الاسم:\nرقم الهاتف:\nالمدينة:\nالوظيفة المطلوبة:\n\n(أرفق سيرتك الذاتية مع هذه الرسالة)");

  /* ---------- Complaints & suggestions ---------- */
  var fb = $("#fb-form");
  var fbMail = $("#fb-email");
  fbMail.textContent = D.contact.email;
  fbMail.href = "mailto:" + D.contact.email + "?subject=" + encodeURIComponent("شكوى أو اقتراح");
  var fbBranch = $("#fb-branch");
  ["لا يخص فرعاً محدداً"].concat(D.branches.map(function (b) { return b.city + "، " + b.name; })).forEach(function (t) {
    var o = document.createElement("option"); o.textContent = t; o.value = t; fbBranch.appendChild(o);
  });
  function check(el) {
    var v = el.value.trim();
    var ok = el.name === "phone" ? toLatin(v).replace(/\D/g, "").length >= 9 : v.length > 1;
    $(".fb-err", el.closest(".fb-field")).hidden = ok;
    el.setAttribute("aria-invalid", !ok);
    return ok;
  }
  $$("input[required], textarea[required]", fb).forEach(function (el) {
    el.addEventListener("blur", function () { if (el.value) check(el); });
    el.addEventListener("input", function () { if (el.getAttribute("aria-invalid") === "true") check(el); });
  });
  fb.addEventListener("submit", function (e) {
    e.preventDefault();
    var bad = $$("input[required], textarea[required]", fb).filter(function (el) { return !check(el); });
    if (bad.length) { bad[0].focus(); return; }
    var f = new FormData(fb);
    var text = f.get("kind") + " من الموقع\n" +
      "الاسم: " + f.get("name").trim() + "\n" +
      "الهاتف: " + f.get("phone").trim() + "\n" +
      "الفرع: " + f.get("branch") + "\n\n" + f.get("message").trim();
    window.open("https://wa.me/" + (D.contact.complaintsWhatsapp || D.contact.whatsapp) + "?text=" + encodeURIComponent(text), "_blank", "noopener");
    $("#fb-done").hidden = false;
  });

  /* ---------- Mobile menu ---------- */
  var menuBtn = $(".menu-btn"), navList = $("#nav-list");
  menuBtn.addEventListener("click", function () {
    var open = navList.classList.toggle("open");
    menuBtn.setAttribute("aria-expanded", open);
  });
  $$("a", navList).forEach(function (a) {
    a.addEventListener("click", function () { navList.classList.remove("open"); menuBtn.setAttribute("aria-expanded", "false"); });
  });
})();
