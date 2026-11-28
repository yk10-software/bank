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
  var decimalsFor = function (n) { return n < 10 ? 3 : 2; };
  var telHref = function (p) { return "tel:" + p.replace(/[^\d+]/g, ""); };
  var waHref = function (text) {
    return "https://wa.me/" + D.contact.whatsapp + (text ? "?text=" + encodeURIComponent(text) : "");
  };

  /* ---------- Contact links ---------- */
  $$("[data-wa]").forEach(function (a) { a.href = waHref("مرحباً، لدي استفسار"); a.target = "_blank"; a.rel = "noopener"; });
  $$("[data-tel]").forEach(function (a) { a.href = telHref(D.contact.phone); });
  $("#c-phone").textContent = D.contact.phone;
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

  var socialNames = { facebook: "فيسبوك", instagram: "إنستغرام", telegram: "تلغرام" };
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

  /* ---------- Rate board ---------- */
  var updated = new Date(D.updatedAt);
  var timeStr = updated.toLocaleTimeString("ar-SY-u-nu-latn", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Damascus" });
  var dateStr = updated.toLocaleDateString("ar-SY-u-nu-latn", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Damascus" });
  $("#updated").textContent = "آخر تحديث " + dateStr + "، " + timeStr;
  $("#unit-note").textContent = D.base.unitNote;
  $("#unit-visible").textContent = D.base.unitNote;
  if (D.demo) $("#demo-flag").hidden = false;

  var body = $("#rates-body");
  D.rates.forEach(function (r, i) {
    var dg = decimalsFor(r.buy);
    var cls = r.change > 0 ? "up" : r.change < 0 ? "down" : "";
    var chg = r.change > 0 ? "▲ " + fmt(r.change, 2) : r.change < 0 ? "▼ " + fmt(Math.abs(r.change), 2) : "—";
    var chgLabel = r.change > 0 ? "ارتفاع " : r.change < 0 ? "انخفاض " : "دون تغيير";
    var tr = document.createElement("tr");
    tr.innerHTML =
      '<th scope="row"><div class="cur"><span class="cur-code"></span><span class="cur-meta"><span class="cur-name"></span><span class="chg"></span></span></div></th>' +
      '<td><span class="num buy"></span></td>' +
      '<td><span class="num sell"></span></td>';
    $(".cur-code", tr).textContent = r.code;
    $(".cur-name", tr).textContent = r.name;
    $(".buy", tr).textContent = fmt(r.buy, dg);
    $(".sell", tr).textContent = fmt(r.sell, dg);
    var c = $(".chg", tr);
    c.textContent = chg;
    if (cls) c.classList.add(cls);
    c.setAttribute("aria-label", chgLabel + (r.change ? fmt(Math.abs(r.change), 2) : ""));
    $$(".num", tr).forEach(function (n, j) {
      if (!reduce) { n.classList.add("flip"); n.style.setProperty("--d", (i * 90 + j * 45) + "ms"); }
    });
    body.appendChild(tr);
  });

  /* ---------- Converter ---------- */
  var cur = [{ code: D.base.code, name: D.base.name, buy: 1, sell: 1 }].concat(D.rates);
  var byCode = {};
  cur.forEach(function (c) { byCode[c.code] = c; });
  var from = $("#from"), to = $("#to"), amount = $("#amount");
  [from, to].forEach(function (sel) {
    cur.forEach(function (c) {
      var o = document.createElement("option");
      o.value = c.code;
      o.textContent = c.code + "  " + c.name;
      sel.appendChild(o);
    });
  });
  from.value = "USD";
  to.value = D.base.code;

  var toLatin = function (s) {
    return s.replace(/[٠-٩]/g, function (d) { return "٠١٢٣٤٥٦٧٨٩".indexOf(d); })
            .replace(/[٫,]/g, function (ch) { return ch === "٫" ? "." : ""; });
  };

  function convert() {
    var a = parseFloat(toLatin(amount.value)) || 0;
    var f = byCode[from.value], t = byCode[to.value];
    // We buy the currency the customer hands over, and sell the one they take.
    var syp = a * f.buy;
    var out = f.code === t.code ? a : syp / t.sell;
    var dg = out !== 0 && Math.abs(out) < 10 ? 3 : 2;
    $("#result-num").textContent = fmt(out, dg);
    $("#result-cur").textContent = t.name;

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
  convert();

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
  $("#branch-count").innerHTML = "<strong>" + D.branches.length + "</strong> فروع في <strong>" + cities.length + "</strong> مدن سورية";
  $("#branches-hours").textContent = "أوقات الدوام: " + D.contact.hours + ".";

  var facts = $("#facts");
  [[D.branches.length, "فروع"], [cities.length, "مدن"], [D.rates.length, "عملات على الشاشة"]].forEach(function (f) {
    var d = document.createElement("div");
    d.innerHTML = "<dt></dt><dd></dd>";
    d.firstChild.textContent = f[1];
    d.lastChild.textContent = f[0];
    facts.appendChild(d);
  });

  var list = $("#branch-list"), filter = $("#city-filter");
  function renderBranches(city) {
    list.innerHTML = "";
    D.branches.filter(function (b) { return !city || b.city === city; }).forEach(function (b) {
      var li = document.createElement("li");
      li.className = "branch";
      li.innerHTML =
        '<div class="branch-city"></div>' +
        '<div><div class="branch-name"></div><div class="branch-addr"></div></div>' +
        '<div class="branch-actions"><a class="b-tel"></a><a class="b-map" target="_blank" rel="noopener">الاتجاهات</a></div>';
      $(".branch-city", li).textContent = b.city;
      var nm = $(".branch-name", li);
      nm.textContent = b.name;
      if (b.main) { var t = document.createElement("span"); t.className = "tag"; t.textContent = "الرئيسي"; nm.appendChild(t); }
      $(".branch-addr", li).textContent = b.address + "، " + b.hours;
      var tel = $(".b-tel", li);
      tel.href = telHref(b.phone);
      tel.innerHTML = '<span>اتصل</span><bdi dir="ltr"></bdi>';
      tel.lastChild.textContent = b.phone;
      $(".b-map", li).href = b.map || ("https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent("شخاشيرو " + b.city));
      list.appendChild(li);
    });
  }
  ["كل المدن"].concat(cities).forEach(function (c, i) {
    var btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = c;
    btn.setAttribute("aria-pressed", i === 0);
    btn.addEventListener("click", function () {
      $$("button", filter).forEach(function (x) { x.setAttribute("aria-pressed", x === btn); });
      renderBranches(i === 0 ? null : c);
    });
    filter.appendChild(btn);
  });
  renderBranches(null);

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
