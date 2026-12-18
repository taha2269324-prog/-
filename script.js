const MN = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
const DEFAULT_CATS = ["سلة غذائية", "مياه/تحلية", "طاقة/بطاريات/إنترنت", "علاج ودواء", "مواصلات", "تعليم", "البيت", "شخصي"];
const KEY = "masarif.v3";
const CHART_COLORS = ["#0f766e", "#f59e0b", "#3b82f6", "#ef4444", "#8b5cf6", "#10b981", "#ec4899", "#64748b"];
const SYM = { ILS: "₪", USD: "$", JOD: "JD" };

let S = {
  tx: [], cats: DEFAULT_CATS.slice(), theme: null, budgets: {}, incomes: {}, recurring: [],
  pin: "", privacy: false, excludeAid: false, displayCur: "ILS", rates: { USD: 3.65, JOD: 5.15 },
  debts: [], members: ["الأب", "الأم", "أخ"], splits: [], supplies: [], shopping: []
};

try {
  const r = localStorage.getItem(KEY);
  if (r) {
    const p = JSON.parse(r);
    S = Object.assign(S, p);
    S.rates = Object.assign({ USD: 3.65, JOD: 5.15 }, p.rates || {});
    ["budgets", "incomes"].forEach(k => { if (!S[k]) S[k] = {}; });
    ["tx", "recurring", "debts", "splits", "supplies", "shopping"].forEach(k => { if (!Array.isArray(S[k])) S[k] = []; });
    if (!S.members || S.members.length < 2) S.members = ["الأب", "الأم", "أخ"];
    if (!S.cats || !S.cats.length) S.cats = DEFAULT_CATS.slice();
  }
} catch (e) {}

const now = new Date();
let Y = now.getFullYear(), M = now.getMonth(), F = "all", QF = "all", C = S.cats[0] || "", activeTab = "tx";
let dayOffset = 0, editId = null, pendDel = null, delTimer = null, addingCat = false, askDel = null, searchTerm = "", sortBy = "date-desc";
let lastSettlementLines = [], showBreakdown = false, showExtra = false;

const $ = id => document.getElementById(id);
const mk = (y = Y, m = M) => `${y}-${String(m + 1).padStart(2, "0")}`;
const uid = (p = "") => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

function evalAmount(raw) {
  const s = String(raw || "").replace(/[^\d+\-*/().\s]/g, "").trim();
  if (!s) return NaN;
  const tokens = s.match(/(\d+(?:\.\d+)?|[+\-*/()])/g);
  if (!tokens || tokens.join("") !== s.replace(/\s+/g, "")) return NaN;
  let idx = 0;
  function parseExpr() {
    let val = parseTerm();
    while (idx < tokens.length && (tokens[idx] === "+" || tokens[idx] === "-")) {
      const op = tokens[idx++];
      val = op === "+" ? val + parseTerm() : val - parseTerm();
    }
    return val;
  }
  function parseTerm() {
    let val = parseFactor();
    while (idx < tokens.length && (tokens[idx] === "*" || tokens[idx] === "/")) {
      const op = tokens[idx++];
      const d = parseFactor();
      val = op === "*" ? val * d : (d === 0 ? NaN : val / d);
    }
    return val;
  }
  function parseFactor() {
    if (tokens[idx] === "(") { idx++; const v = parseExpr(); idx++; return v; }
    if (tokens[idx] === "-") { idx++; return -parseFactor(); }
    return parseFloat(tokens[idx++]);
  }
  const res = parseExpr();
  return Number.isFinite(res) ? Math.round(res * 100) / 100 : NaN;
}

function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
function theme() {
  if (S.theme) document.documentElement.setAttribute("data-theme", S.theme);
  else document.documentElement.removeAttribute("data-theme");
}
function toILS(amt, cur = "ILS") { const n = Number(amt) || 0; return cur === "ILS" ? n : n * (Number(S.rates[cur]) || 1); }
function fromILS(ils, cur = S.displayCur) { return cur === "ILS" ? ils : ils / (Number(S.rates[cur]) || 1); }
function rawFmt(amt, cur = S.displayCur) { return `${SYM[cur] || cur} ${(Math.round(amt * 100) / 100).toFixed(2)}`; }
function fmtILS(ils) { return S.privacy ? `${SYM[S.displayCur]} •••` : rawFmt(fromILS(ils, S.displayCur), S.displayCur); }
function el(tag, cls, txt, fn) { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; if (fn) e.onclick = fn; return e; }

// طي التفاصيل والخيارات الإضافية
$("btnToggleBreakdown").onclick = () => {
  showBreakdown = !showBreakdown;
  $("breakdown").hidden = !showBreakdown;
  $("btnToggleBreakdown").textContent = showBreakdown ? "إخفاء ▴" : "التفاصيل ▾";
};
$("btnToggleExtra").onclick = () => {
  showExtra = !showExtra;
  $("extraDrawer").hidden = !showExtra;
  $("btnToggleExtra").classList.toggle("on", showExtra);
};

// التبويبات
document.querySelectorAll(".tab").forEach(btn => {
  btn.onclick = () => {
    activeTab = btn.dataset.tab;
    document.querySelectorAll(".tab").forEach(b => b.classList.toggle("on", b === btn));
    document.querySelectorAll(".panel").forEach(p => p.hidden = p.id !== "panel-" + activeTab);
    $("txBar").style.display = activeTab === "tx" ? "block" : "none";
    document.body.style.paddingBottom = activeTab === "tx" ? (showExtra ? "225px" : "150px") : "32px";
    renderAll();
  };
});

// PIN والخصوصية والعملة
function checkPinLock() { if (S.pin) { $("pinLock").hidden = false; $("pinInput").value = ""; $("pinErr").textContent = ""; setTimeout(() => $("pinInput").focus(), 100); } }
function tryUnlock() {
  if ($("pinInput").value === S.pin) { $("pinLock").hidden = true; $("pinErr").textContent = ""; }
  else { $("pinErr").textContent = "الرمز غير صحيح"; $("pinInput").value = ""; }
}
$("pinUnlock").onclick = tryUnlock;
$("pinInput").onkeydown = e => { if (e.key === "Enter") tryUnlock(); };
$("btnPinSet").onclick = () => {
  if (S.pin && prompt("أدخل رمز PIN الحالي:") !== S.pin) return say("الرمز غير صحيح");
  const np = prompt("أدخل رمز PIN جديد (3-6 أرقام، فارغ للإلغاء):");
  if (np === null) return;
  const clean = np.trim();
  if (clean && !/^\d{3,6}$/.test(clean)) return say("الرمز يجب أن يكون 3 إلى 6 أرقام");
  S.pin = clean; save(); say(clean ? "تم تفعيل PIN ✓" : "تم إلغاء PIN ✓");
};
$("btnPrivacy").onclick = () => { S.privacy = !S.privacy; save(); renderAll(); };
$("btnCurToggle").onclick = () => { const o = ["ILS", "USD", "JOD"]; S.displayCur = o[(o.indexOf(S.displayCur) + 1) % o.length]; save(); renderAll(); };
$("btnRates").onclick = () => {
  const u = parseFloat(prompt("سعر صرف الدولار ($) مقابل الشيكل:", S.rates.USD));
  const j = parseFloat(prompt("سعر صرف الدينار (JD) مقابل الشيكل:", S.rates.JOD));
  if (u > 0) S.rates.USD = u; if (j > 0) S.rates.JOD = j;
  save(); renderAll(); say("تم تحديث أسعار الصرف ✓");
};

function applyRecurring() {
  const key = mk(Y, M); let changed = false;
  S.recurring.forEach(r => {
    if (r.lastMonth === key) return;
    const exists = S.tx.some(t => { const d = new Date(t.ts); return d.getFullYear() === Y && d.getMonth() === M && t.name === r.name; });
    if (!exists) {
      const n = new Date(), ts = (n.getFullYear() === Y && n.getMonth() === M) ? n.getTime() : new Date(Y, M, 1, 12).getTime();
      S.tx.push({ id: uid("rec_"), name: r.name, amt: r.amt, cur: r.cur || "ILS", cat: r.cat, pri: "essential", pay: "نقدي", note: "متكرر", ts });
      changed = true;
    }
    r.lastMonth = key; changed = true;
  });
  if (changed) save();
}

function monthTx(y = Y, m = M) {
  return S.tx.filter(t => { const d = new Date(t.ts); return d.getFullYear() === y && d.getMonth() === m; });
}

function renderTx() {
  $("yr").textContent = Y;
  $("btnPrivacy").textContent = S.privacy ? "🙈" : "👁️";
  $("btnCurToggle").textContent = SYM[S.displayCur] || S.displayCur;
  $("excludeAid").checked = !!S.excludeAid;

  const mb = $("months"); mb.textContent = "";
  MN.forEach((n, i) => mb.appendChild(el("button", i === M ? "on" : "", n, () => { M = i; F = "all"; applyRecurring(); renderAll(); })));
  if (mb.children[M]) mb.children[M].scrollIntoView({ inline: "center", block: "nearest" });

  const all = monthTx();
  const txILS = t => toILS(t.amt, t.cur || "ILS");
  const totalAll = all.filter(t => !(S.excludeAid && t.pri === "aid")).reduce((a, t) => a + txILS(t), 0);
  const essTotal = all.filter(t => (t.pri || "essential") === "essential").reduce((a, t) => a + txILS(t), 0);
  const luxTotal = all.filter(t => t.pri === "luxury").reduce((a, t) => a + txILS(t), 0);
  const aidTotal = all.filter(t => t.pri === "aid").reduce((a, t) => a + txILS(t), 0);

  const sums = {};
  all.forEach(t => sums[t.cat] = (sums[t.cat] || 0) + txILS(t));

  const top3 = $("top3List"); top3.textContent = "";
  const sortedCats = Object.entries(sums).sort((a, b) => b[1] - a[1]).slice(0, 3);
  if (!sortedCats.length) top3.appendChild(el("span", "top3-pill", "لا توجد بيانات بعد"));
  else sortedCats.forEach(([cat, val], idx) => top3.appendChild(el("span", "top3-pill", `${idx + 1}. ${cat}: ${fmtILS(val)}`)));

  if (F !== "all" && !S.cats.includes(F)) F = "all";
  let shown = F === "all" ? all.slice() : all.filter(t => t.cat === F);

  if (QF === "نقدي") shown = shown.filter(t => (t.pay || "نقدي") === "نقدي");
  else if (QF === "محفظة") shown = shown.filter(t => t.pay === "محفظة");
  else if (QF === "aid") shown = shown.filter(t => t.pri === "aid");

  if (searchTerm) {
    const q = searchTerm.toLowerCase();
    shown = shown.filter(t => [t.name, t.cat, t.note, t.pay].some(x => (x || "").toLowerCase().includes(q)));
  }
  const mapSort = {
    "date-desc": (a, b) => b.ts - a.ts,
    "date-asc": (a, b) => a.ts - b.ts,
    "amount-desc": (a, b) => txILS(b) - txILS(a),
    "amount-asc": (a, b) => txILS(a) - txILS(b)
  };
  shown.sort(mapSort[sortBy] || mapSort["date-desc"]);

  $("lbl").textContent = `إجمالي ${MN[M]} (${F === "all" ? "الكل" : F})`;
  $("tot").textContent = fmtILS(shown.reduce((a, t) => a + txILS(t), 0));
  $("cnt").textContent = shown.length + " عملية";

  const key = mk(Y, M), inc = S.incomes[key] || 0;
  $("incVal").textContent = fmtILS(inc);
  $("remVal").textContent = fmtILS(inc - totalAll);
  $("essVal").textContent = fmtILS(essTotal);
  $("luxVal").textContent = fmtILS(luxTotal);
  $("aidVal").textContent = fmtILS(aidTotal);

  const budget = S.budgets[key] || 0, bw = $("budgetWrap");
  if (budget > 0) {
    bw.hidden = false;
    const pct = Math.min(100, (totalAll / budget) * 100);
    const fill = $("budgetFill");
    fill.style.width = pct + "%";
    fill.className = "budget-fill" + (totalAll > budget ? " over" : pct >= 80 ? " warn" : "");
    $("budgetInfo").textContent = S.privacy ? "وضع الخصوصية مفعل" : `الميزانية: ${Math.round((totalAll / budget) * 100)}% من ${rawFmt(fromILS(budget))}`;
  } else bw.hidden = true;

  const ch = $("chips"); ch.textContent = "";
  ch.appendChild(el("button", F === "all" ? "on" : "", "الكل " + fmtILS(totalAll), () => { F = "all"; renderTx(); }));
  S.cats.forEach(c => { if (sums[c] > 0 || F === c) ch.appendChild(el("button", F === c ? "on" : "", `${c} ${fmtILS(sums[c] || 0)}`, () => { F = c; renderTx(); })); });

  const L = $("list"); L.textContent = "";
  if (!shown.length) L.appendChild(el("div", "empty", "ما في عمليات مطابقة"));

  shown.forEach(t => {
    const r = el("div", "row"), i = el("div", "i"), d = new Date(t.ts);
    const nDiv = el("div", "n");
    nDiv.appendChild(el("span", "", t.name));
    const pri = t.pri || "essential";
    const badgeMap = { essential: ["ess", "أساسي"], luxury: ["lux", "كمالي"], aid: ["aid", "مساعدة/منحة"] };
    nDiv.appendChild(el("span", "badge " + badgeMap[pri][0], badgeMap[pri][1]));
    i.appendChild(nDiv);
    const meta = [t.cat, t.pay || "نقدي", `${d.getDate()} ${MN[d.getMonth()]}`];
    if (t.note) meta.push(t.note);
    i.appendChild(el("div", "m", meta.join(" · ")));
    i.onclick = () => openEdit(t);

    const cur = t.cur || "ILS";
    const amtText = S.privacy ? `${SYM[S.displayCur]} •••` :
      (cur === S.displayCur ? rawFmt(t.amt, cur) : `${rawFmt(t.amt, cur)} (${rawFmt(fromILS(txILS(t)))})`);
    r.appendChild(i); r.appendChild(el("div", "amt", amtText));
    r.appendChild(el("button", "", "🗑", () => delTx(t.id)));
    L.appendChild(r);
  });

  const repBtn = $("btnRepeatLast");
  if (S.tx.length) {
    const last = S.tx.slice().sort((a, b) => b.ts - a.ts)[0];
    repBtn.hidden = false;
    repBtn.textContent = `↻ ${last.name} (${rawFmt(last.amt, last.cur || "ILS")})`;
    repBtn.onclick = () => {
      S.tx.push({ ...last, id: uid("rep_"), ts: getTargetTs() });
      save(); renderAll(); say("تم تكرار آخر عملية ✓");
    };
  } else repBtn.hidden = true;

  renderCats();
}

function getTargetTs() {
  const base = new Date();
  if (dayOffset === -1) base.setDate(base.getDate() - 1);
  if (base.getFullYear() === Y && base.getMonth() === M) return base.getTime();
  return new Date(Y, M, dayOffset === -1 ? 2 : 1, 12).getTime();
}

$("dtToday").onclick = () => { dayOffset = 0; $("dtToday").classList.add("on"); $("dtYesterday").classList.remove("on"); };
$("dtYesterday").onclick = () => { dayOffset = -1; $("dtYesterday").classList.add("on"); $("dtToday").classList.remove("on"); };

document.querySelectorAll(".qf").forEach(b => {
  b.onclick = () => { QF = b.dataset.qf; document.querySelectorAll(".qf").forEach(x => x.classList.toggle("on", x === b)); renderTx(); };
});

function renderCats() {
  const b = $("cats"); b.textContent = "";
  S.cats.forEach(c => {
    const w = el("div", "c");
    w.appendChild(el("button", C === c ? "on" : "", c, () => { C = c; renderCats(); }));
    w.appendChild(el("button", "x" + (askDel === c ? " warn" : ""), askDel === c ? "احذف؟" : "×", () => {
      if (askDel === c) { S.cats = S.cats.filter(x => x !== c); if (C === c) C = S.cats[0] || ""; askDel = null; save(); renderAll(); }
      else { askDel = c; renderCats(); setTimeout(() => { if (askDel === c) { askDel = null; renderCats(); } }, 3000); }
    }));
    b.appendChild(w);
  });
  if (addingCat) {
    const inp = document.createElement("input"); inp.placeholder = "تصنيف"; inp.style.width = "110px";
    const ok = () => { const v = inp.value.trim(); if (v && !S.cats.includes(v)) { S.cats.push(v); C = v; save(); } addingCat = false; renderAll(); };
    inp.onkeydown = e => { if (e.key === "Enter") ok(); }; inp.onblur = ok;
    b.appendChild(inp); setTimeout(() => inp.focus(), 0);
  } else b.appendChild(el("button", "", "+ تصنيف", () => { addingCat = true; renderCats(); }));
}

function openEdit(t) {
  editId = t.id;
  $("editNm").value = t.name; $("editAm").value = t.amt;
  $("editPri").value = t.pri || "essential"; $("editPay").value = t.pay || "نقدي"; $("editNote").value = t.note || "";
  const sel = $("editCat"); sel.textContent = "";
  S.cats.forEach(c => { const o = document.createElement("option"); o.value = o.textContent = c; if (c === t.cat) o.selected = true; sel.appendChild(o); });
  const d = new Date(t.ts);
  $("editDate").value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  $("editModal").hidden = false;
}
$("saveEdit").onclick = () => {
  const t = S.tx.find(x => x.id === editId); if (!t) return;
  const nm = $("editNm").value.trim(), am = evalAmount($("editAm").value), dt = $("editDate").value;
  if (!nm || isNaN(am) || am < 0) return;
  t.name = nm; t.amt = am; t.cat = $("editCat").value || t.cat; t.pri = $("editPri").value; t.pay = $("editPay").value; t.note = $("editNote").value.trim();
  if (dt) t.ts = new Date(dt + "T12:00:00").getTime();
  $("editModal").hidden = true; editId = null; save(); renderAll();
};
$("cancelEdit").onclick = () => { $("editModal").hidden = true; editId = null; };

function delTx(id) {
  const t = S.tx.find(x => x.id === id); if (!t) return;
  S.tx = S.tx.filter(x => x.id !== id); pendDel = t; save();
  $("toast").style.display = "flex"; clearTimeout(delTimer);
  delTimer = setTimeout(() => { $("toast").style.display = "none"; pendDel = null; }, 6000);
  renderAll();
}
$("undo").onclick = () => { if (pendDel) { S.tx.push(pendDel); pendDel = null; save(); $("toast").style.display = "none"; renderAll(); } };

function submitTx() {
  const name = $("nm").value.trim(), amt = evalAmount($("am").value);
  if (!name || !(amt >= 0) || isNaN(amt) || !C) return (!name ? $("nm") : $("am")).focus();
  const ts = getTargetTs(), dTarget = new Date(ts).toISOString().slice(0, 10);
  const dup = S.tx.some(t => t.name === name && Number(t.amt) === amt && new Date(t.ts).toISOString().slice(0, 10) === dTarget);
  if (dup && !confirm(`يوجد مصروف مشابه ("${name}" بمبلغ ${amt}) في نفس اليوم. هل تريد إضافته مرة أخرى؟`)) return;
  S.tx.push({ id: uid("t_"), name, amt, cur: $("cur").value, cat: C, pri: $("pri").value, pay: $("pay").value, note: $("note").value.trim(), ts });
  $("nm").value = ""; $("am").value = ""; $("note").value = "";
  dayOffset = 0; $("dtToday").classList.add("on"); $("dtYesterday").classList.remove("on");
  save(); renderAll();
}
$("add").onclick = submitTx;
["nm", "am", "note"].forEach(id => $(id).onkeydown = e => { if (e.key === "Enter") submitTx(); });
$("excludeAid").onchange = e => { S.excludeAid = e.target.checked; save(); renderTx(); };

$("addDebt").onclick = () => {
  const party = $("debtParty").value.trim(), total = evalAmount($("debtTotal").value);
  if (!party || isNaN(total) || total <= 0) return;
  const dir = $("debtDir").value, status = $("debtStatus").value, cur = $("debtCur").value, due = $("debtDue").value;
  let paid = evalAmount($("debtPaid").value) || 0;
  if (status === "paid") paid = total;
  if (status === "unpaid") paid = 0;
  paid = Math.min(paid, total);
  const payments = paid > 0 ? [{ amt: paid, date: new Date().toISOString().slice(0, 10) }] : [];
  S.debts.push({ id: uid("d_"), dir, status, party, total, paid, cur, due, note: $("debtNote").value.trim(), payments });
  ["debtParty", "debtTotal", "debtPaid", "debtDue", "debtNote"].forEach(id => $(id).value = "");
  save(); renderDebts();
};
function renderDebts() {
  let lentILS = 0, oweILS = 0;
  const todayStr = new Date().toISOString().slice(0, 10);
  S.debts.forEach(d => { const rem = Math.max(0, d.total - d.paid); if (d.dir === "lent") lentILS += toILS(rem, d.cur); else oweILS += toILS(rem, d.cur); });
  $("owedToMe").textContent = fmtILS(lentILS); $("owedByMe").textContent = fmtILS(oweILS);
  const L = $("debtList"); L.textContent = "";
  if (!S.debts.length) return L.appendChild(el("div", "empty", "لا توجد ديون مسجلة"));
  S.debts.forEach(d => {
    const rem = Math.max(0, d.total - d.paid), isOverdue = rem > 0 && d.due && d.due < todayStr;
    const r = el("div", "row"), i = el("div", "i");
    const stText = rem === 0 ? "مسدد" : (d.paid > 0 ? `متبقي ${rawFmt(rem, d.cur)}` : "آجل");
    const nDiv = el("div", "n"); nDiv.appendChild(el("span", "", `${d.dir === "lent" ? "لي عند" : "عليّ لـ"} ${d.party} · ${stText}`));
    if (isOverdue) nDiv.appendChild(el("span", "badge due", "متأخر"));
    i.appendChild(nDiv);
    const meta = [`الكلي: ${rawFmt(d.total, d.cur)}`, `المدفوع: ${rawFmt(d.paid, d.cur)}`];
    if (d.due) meta.push(`استحقاق: ${d.due}`); if (d.note) meta.push(d.note);
    i.appendChild(el("div", "m", meta.join(" · "))); r.appendChild(i);
    if (rem > 0) r.appendChild(el("button", "", "تسديد", () => {
      const p = evalAmount(prompt("أدخل مبلغ الدفعة الجديدة:", rem));
      if (isNaN(p) || p <= 0) return;
      const actual = Math.min(rem, p); d.paid += actual;
      if (!Array.isArray(d.payments)) d.payments = [];
      d.payments.push({ amt: actual, date: new Date().toISOString().slice(0, 10) });
      save(); renderDebts();
    }));
    r.appendChild(el("button", "", "🗑", () => { S.debts = S.debts.filter(x => x.id !== d.id); save(); renderDebts(); }));
    if (Array.isArray(d.payments) && d.payments.length) r.appendChild(el("div", "payments-log", "سجل الدفعات: " + d.payments.map(p => `${rawFmt(p.amt, d.cur)} (${p.date})`).join(" | ")));
    L.appendChild(r);
  });
}

$("btnMembers").onclick = () => {
  const txt = prompt("أدخل أسماء الأفراد مفصولة بفاصلة:", S.members.join(", "));
  if (!txt) return; const arr = txt.split(",").map(s => s.trim()).filter(Boolean);
  if (arr.length >= 2) { S.members = arr; save(); renderSplit(); say("تم تحديث الأفراد ✓"); }
};
$("addSplit").onclick = () => {
  const amt = evalAmount($("splitAmt").value), desc = $("splitDesc").value.trim() || "مصروف مشترك";
  if (!Number.isFinite(amt) || amt <= 0) return $("splitAmt").focus();
  const payer = $("splitPayer").value || S.members[0] || "الأب";
  if (!S.members.includes(payer)) S.members.push(payer);
  S.splits.push({ id: uid("s_"), payer, amt, desc, ts: Date.now() });
  $("splitAmt").value = ""; $("splitDesc").value = ""; save(); renderSplit();
};
$("copySettlement").onclick = async () => {
  const text = `⚖️ تصفية حساب ${MN[M]} ${Y}\n━━━━━━━━━━━━━━\n` + (lastSettlementLines.length ? lastSettlementLines.join("\n") : "الحساب متوازن ✓");
  try { await navigator.clipboard.writeText(text); say("تم نسخ تصفية الحساب ✓"); } catch { prompt("انسخ التصفية:", text); }
};
function renderSplit() {
  const sel = $("splitPayer"), prevPayer = sel.value; sel.textContent = "";
  S.members.forEach(m => { const o = document.createElement("option"); o.value = o.textContent = m; sel.appendChild(o); });
  if (prevPayer && S.members.includes(prevPayer)) sel.value = prevPayer;

  const paid = {}; S.members.forEach(m => paid[m] = 0);
  let total = 0;
  S.splits.forEach(s => { const amt = Number(s.amt) || 0; if (!Number.isFinite(amt) || amt <= 0) return; if (!(s.payer in paid)) paid[s.payer] = 0; paid[s.payer] += amt; total += amt; });
  const people = Object.keys(paid), share = people.length ? total / people.length : 0;
  const bal = people.map(m => ({ m, diff: Math.round((paid[m] - share) * 100) / 100 }));
  const debtors = bal.filter(x => x.diff < -0.01).map(x => ({ m: x.m, amt: Math.round(-x.diff * 100) / 100 }));
  const creditors = bal.filter(x => x.diff > 0.01).map(x => ({ m: x.m, amt: Math.round(x.diff * 100) / 100 }));

  const setBox = $("settlements"); setBox.textContent = ""; lastSettlementLines = [];
  let i = 0, j = 0, guard = 0;
  while (i < debtors.length && j < creditors.length && guard < 500) {
    guard++; const payAmt = Math.min(debtors[i].amt, creditors[j].amt);
    if (!Number.isFinite(payAmt) || payAmt < 0.01) break;
    const line = `${debtors[i].m} لازم يدفع لـ ${creditors[j].m}: ${rawFmt(payAmt, "ILS")}`;
    lastSettlementLines.push("• " + line); setBox.appendChild(el("div", "settle-item", line));
    debtors[i].amt = Math.round((debtors[i].amt - payAmt) * 100) / 100;
    creditors[j].amt = Math.round((creditors[j].amt - payAmt) * 100) / 100;
    if (debtors[i].amt < 0.01) i++; if (creditors[j].amt < 0.01) j++;
  }
  if (!setBox.children.length) setBox.appendChild(el("div", "settle-item", "الحساب متوازن ✓"));

  const L = $("splitList"); L.textContent = "";
  S.splits.slice().reverse().forEach(s => {
    const r = el("div", "row"), info = el("div", "i");
    info.appendChild(el("div", "n", s.desc)); info.appendChild(el("div", "m", `دفعها: ${s.payer}`));
    r.appendChild(info); r.appendChild(el("div", "amt", rawFmt(s.amt, "ILS")));
    r.appendChild(el("button", "", "🗑", () => { S.splits = S.splits.filter(x => x.id !== s.id); save(); renderSplit(); }));
    L.appendChild(r);
  });
}

$("addSupply").onclick = () => {
  const name = $("supName").value.trim(), qty = parseFloat($("supQty").value) || 0, min = parseFloat($("supMin").value) || 1;
  if (!name) return; S.supplies.push({ id: uid("u_"), name, qty, min });
  ["supName", "supQty", "supMin"].forEach(id => $(id).value = ""); save(); renderSupply();
};
$("addShop").onclick = () => {
  const name = $("shopName").value.trim(), amt = evalAmount($("shopAmt").value) || 0;
  if (!name) return; S.shopping.push({ id: uid("sh_"), name, amt });
  $("shopName").value = ""; $("shopAmt").value = ""; save(); renderSupply();
};
function renderSupply() {
  const UL = $("supplyList"); UL.textContent = "";
  S.supplies.forEach(u => {
    const r = el("div", "row"), info = el("div", "i"), nDiv = el("div", "n");
    nDiv.appendChild(el("span", "", `${u.name}: ${u.qty}`));
    if (u.qty <= u.min) nDiv.appendChild(el("span", "badge low", "قارب على النفاذ"));
    info.appendChild(nDiv); info.appendChild(el("div", "m", `حد التنبيه: ${u.min}`)); r.appendChild(info);
    r.appendChild(el("button", "", "+", () => { u.qty++; save(); renderSupply(); }));
    r.appendChild(el("button", "", "-", () => { u.qty = Math.max(0, u.qty - 1); save(); renderSupply(); }));
    r.appendChild(el("button", "", "🗑", () => { S.supplies = S.supplies.filter(x => x.id !== u.id); save(); renderSupply(); }));
    UL.appendChild(r);
  });
  const SL = $("shopList"); SL.textContent = "";
  S.shopping.forEach(sh => {
    const r = el("div", "row"), info = el("div", "i");
    info.appendChild(el("div", "n", sh.name)); info.appendChild(el("div", "m", `تقديري: ${rawFmt(sh.amt, "ILS")}`)); r.appendChild(info);
    r.appendChild(el("button", "btn-primary", "انصرف ✓", () => {
      S.tx.push({ id: uid("t_"), name: sh.name, amt: sh.amt, cur: "ILS", cat: S.cats[0] || "سلة غذائية", pri: "essential", pay: "نقدي", note: "من قائمة المشتريات", ts: getTargetTs() });
      S.shopping = S.shopping.filter(x => x.id !== sh.id); save(); renderAll(); say("تم تحويلها إلى مصروف ✓");
    }));
    r.appendChild(el("button", "", "🗑", () => { S.shopping = S.shopping.filter(x => x.id !== sh.id); save(); renderSupply(); }));
    SL.appendChild(r);
  });
}

$("btnBackupJSON").onclick = () => {
  const blob = new Blob([JSON.stringify(S, null, 2)], { type: "application/json" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `masarif-backup-${mk()}.json`;
  document.body.appendChild(a); a.click(); a.remove(); say("تم حفظ نسخة JSON ✓");
};
$("btnRestoreJSON").onclick = () => $("jsonFile").click();
$("jsonFile").onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  try { S = Object.assign(S, JSON.parse(await f.text())); save(); renderAll(); say("تمت استعادة النسخة ✓"); }
  catch { say("ملف JSON غير صالح"); }
  e.target.value = "";
};
$("btnShareWA").onclick = async () => {
  const all = monthTx(), total = all.reduce((a, t) => a + toILS(t.amt, t.cur || "ILS"), 0);
  const text = `📊 ملخص ${MN[M]} ${Y}\nالإجمالي: ${rawFmt(fromILS(total))}\nالعمليات: ${all.length}`;
  if (navigator.share) { try { await navigator.share({ title: "سجل المصاريف", text }); return; } catch {} }
  window.open("https://wa.me/?text=" + encodeURIComponent(text), "_blank");
};

$("pv").onclick = () => { Y--; applyRecurring(); renderAll(); };
$("nx").onclick = () => { Y++; applyRecurring(); renderAll(); };
$("th").onclick = () => { const d = document.documentElement.getAttribute("data-theme") === "dark" || (!S.theme && matchMedia("(prefers-color-scheme:dark)").matches); S.theme = d ? "light" : "dark"; save(); renderAll(); };
$("mn").onclick = () => { const m = $("menu"); m.style.display = m.style.display === "flex" ? "none" : "flex"; };
$("search").oninput = e => { searchTerm = e.target.value.trim(); renderTx(); };
$("sort").onchange = e => { sortBy = e.target.value; renderTx(); };
function say(t) { $("msg").textContent = t; }

$("btnBudget").onclick = () => { const v = evalAmount(prompt("الميزانية (بالشيكل):", S.budgets[mk()] || "")); if (!isNaN(v)) { S.budgets[mk()] = v; save(); renderTx(); } };
$("btnIncome").onclick = () => { const v = evalAmount(prompt("الدخل الشهري (بالشيكل):", S.incomes[mk()] || "")); if (!isNaN(v)) { S.incomes[mk()] = v; save(); renderTx(); } };
$("btnRecurring").onclick = () => {
  const name = prompt("اسم المصروف المتكرر:"); if (!name) return;
  const amt = evalAmount(prompt("المبلغ:")); if (isNaN(amt) || amt <= 0) return;
  S.recurring.push({ id: uid("r_"), name: name.trim(), amt, cur: "ILS", cat: S.cats[0] || "البيت", lastMonth: "" });
  save(); applyRecurring(); renderTx();
};
$("btnDemo").onclick = () => {
  if (!confirm("إضافة بيانات تجريبية؟")) return;
  const ts = new Date(Y, M, 15, 12).getTime();
  S.tx.push({ id: uid("demo_"), name: "سلة غذائية", amt: 160, cur: "ILS", cat: "سلة غذائية", pri: "essential", pay: "نقدي", note: "السوق", ts });
  S.debts.push({ id: uid("dd_"), dir: "owe", status: "partial", party: "بقالة الحي", total: 200, paid: 80, cur: "ILS", due: new Date(Date.now() - 86400000).toISOString().slice(0, 10), note: "مونة", payments: [{ amt: 80, date: new Date().toISOString().slice(0, 10) }] });
  S.supplies.push({ id: uid("du_"), name: "أسطوانة غاز", qty: 1, min: 1 });
  S.shopping.push({ id: uid("dsh_"), name: "مياه تحلية", amt: 20 });
  save(); renderAll(); say("تمت إضافة بيانات تجريبية ✓");
};
$("btnClear").onclick = () => { if (confirm("تفريغ كل البيانات؟")) { S.tx = []; S.debts = []; S.splits = []; S.supplies = []; S.shopping = []; save(); renderAll(); } };
$("btnCopySummary").onclick = async () => {
  const all = monthTx(), total = all.reduce((a, t) => a + toILS(t.amt, t.cur || "ILS"), 0);
  const text = `📊 ملخص ${MN[M]} ${Y}\nالإجمالي: ${rawFmt(fromILS(total))}\nعدد العمليات: ${all.length}`;
  try { await navigator.clipboard.writeText(text); say("تم النسخ ✓"); } catch { prompt("انسخ:", text); }
};

$("btnChart").onclick = () => {
  const all = monthTx(), sums = {}; let total = 0;
  all.forEach(t => { const v = toILS(t.amt, t.cur || "ILS"); sums[t.cat] = (sums[t.cat] || 0) + v; total += v; });
  const cv = $("catChart"), ctx = cv.getContext("2d"); ctx.clearRect(0, 0, cv.width, cv.height);
  const fg = getComputedStyle(document.body).color;
  if (!total) { ctx.fillStyle = fg; ctx.textAlign = "center"; ctx.fillText("لا توجد بيانات", cv.width / 2, cv.height / 2); }
  else {
    let start = -Math.PI / 2;
    Object.entries(sums).forEach(([cat, val], idx) => {
      const slice = (val / total) * Math.PI * 2;
      ctx.beginPath(); ctx.moveTo(140, 80); ctx.arc(140, 80, 62, start, start + slice); ctx.closePath();
      ctx.fillStyle = CHART_COLORS[idx % CHART_COLORS.length]; ctx.fill(); start += slice;
    });
  }
  const prevY = M === 0 ? Y - 1 : Y, prevM = M === 0 ? 11 : M - 1;
  const prevAll = monthTx(prevY, prevM);
  const sumPri = (arr, p) => arr.filter(t => (t.pri || "essential") === p).reduce((a, t) => a + toILS(t.amt, t.cur || "ILS"), 0);
  const curTot = all.reduce((a, t) => a + toILS(t.amt, t.cur || "ILS"), 0);
  const prevTot = prevAll.reduce((a, t) => a + toILS(t.amt, t.cur || "ILS"), 0);
  const maxV = Math.max(curTot, prevTot, 1);
  const cmp = $("cmpChart"), cctx = cmp.getContext("2d"); cctx.clearRect(0, 0, cmp.width, cmp.height);
  [{ label: MN[prevM], val: prevTot, color: "#64748b" }, { label: MN[M], val: curTot, color: "#0f766e" }].forEach((b, idx) => {
    const bh = Math.max(6, (b.val / maxV) * 90), bx = idx === 0 ? 55 : 175, by = 110 - bh;
    cctx.fillStyle = b.color; cctx.fillRect(bx, by, 52, bh);
    cctx.fillStyle = fg; cctx.font = "12px sans-serif"; cctx.textAlign = "center";
    cctx.fillText(b.label, bx + 26, 130); cctx.fillText(Math.round(fromILS(b.val)), bx + 26, by - 5);
  });
  const essDiff = sumPri(all, "essential") - sumPri(prevAll, "essential");
  const luxDiff = sumPri(all, "luxury") - sumPri(prevAll, "luxury");
  const dirTxt = n => n === 0 ? "ثابت" : (n > 0 ? `زادت ${rawFmt(fromILS(n))}` : `قلت ${rawFmt(fromILS(-n))}`);
  $("cmpSummary").textContent = `مقارنة بـ ${MN[prevM]}: الأساسيات ${dirTxt(essDiff)} · الكماليات ${dirTxt(luxDiff)}`;
  $("chartModal").hidden = false;
};
$("closeChart").onclick = () => $("chartModal").hidden = true;

const q = s => '"' + String(s).replace(/"/g, '""') + '"';
$("csv").onclick = () => {
  const rows = ["التاريخ,التصنيف,البيان,المبلغ,العملة,النوع,الدفع,ملاحظة"].concat(
    S.tx.map(t => [new Date(t.ts).toISOString().slice(0, 10), q(t.cat), q(t.name), t.amt, t.cur || "ILS", t.pri || "essential", q(t.pay || "نقدي"), q(t.note || "")].join(","))
  );
  const blob = new Blob(["\ufeff" + rows.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "masarif.csv"; document.body.appendChild(a); a.click(); a.remove();
};
$("imp").onclick = () => $("file").click();
$("file").onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  const rows = (await f.text()).replace(/^\ufeff/, "").split(/\r?\n/).slice(1);
  rows.forEach(line => {
    if (!line.trim()) return; const r = line.split(",").map(x => x.replace(/^"|"$/g, ""));
    const d = new Date(r[0] + "T12:00:00"), amt = parseFloat(r[3]);
    if (isNaN(d) || isNaN(amt) || !r[2]) return;
    S.tx.push({ id: uid("imp_"), name: r[2], amt, cur: r[4] || "ILS", cat: r[1] || S.cats[0], pri: r[5] || "essential", pay: r[6] || "نقدي", note: r[7] || "", ts: d.getTime() });
  });
  save(); renderAll(); e.target.value = "";
};
const APP_AUTHOR = "محمد إيهاب إسماعيل طه";
const APP_SHARE_NOTE = "إذا أفادك التطبيق، نرجو نشره ومشاركته مع الأهل والجيران لتعم الفائدة.";

function roundRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawFlagIcon(ctx, x, y, w, h) {
  ctx.save();
  roundRectPath(ctx, x, y, w, h, 10);
  ctx.clip();
  ctx.fillStyle = "#111827"; ctx.fillRect(x, y, w, h / 3);
  ctx.fillStyle = "#ffffff"; ctx.fillRect(x, y + h / 3, w, h / 3);
  ctx.fillStyle = "#15803d"; ctx.fillRect(x, y + (h * 2) / 3, w, h / 3);
  ctx.fillStyle = "#dc2626";
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w * 0.45, y + h / 2); ctx.lineTo(x, y + h); ctx.closePath(); ctx.fill();
  ctx.restore();
}

$("pdf").onclick = () => {
  const list = monthTx();
  const key = mk(Y, M);
  const budget = Number(S.budgets[key]) || 0;
  const income = Number(S.incomes[key]) || 0;
  const totalILS = list.filter(t => !(S.excludeAid && t.pri === "aid")).reduce((a, t) => a + toILS(t.amt, t.cur || "ILS"), 0);
  const basePool = budget > 0 ? budget : income;
  const remainingILS = basePool > 0 ? basePool - totalILS : 0;

  const daysInMonth = new Date(Y, M + 1, 0).getDate();
  const isCurMonth = (now.getFullYear() === Y && now.getMonth() === M);
  const elapsedDays = isCurMonth ? Math.max(1, now.getDate()) : daysInMonth;
  const avgDailyILS = totalILS / elapsedDays;

  const cv = document.createElement("canvas");
  cv.width = 1080;
  cv.height = 1620;
  const x = cv.getContext("2d");

  // خلفية عامة ناعمة
  const bgGrad = x.createLinearGradient(0, 0, 0, cv.height);
  bgGrad.addColorStop(0, "#eef6f2");
  bgGrad.addColorStop(1, "#e3efe9");
  x.fillStyle = bgGrad;
  x.fillRect(0, 0, cv.width, cv.height);

  x.direction = "rtl";

  // 1. الترويسة الخضراء بطابع فلسطيني
  x.save();
  roundRectPath(x, 24, 24, 1032, 275, 34);
  x.clip();
  const headGrad = x.createLinearGradient(24, 24, 1056, 299);
  headGrad.addColorStop(0, "#0b5d47");
  headGrad.addColorStop(0.55, "#15805d");
  headGrad.addColorStop(1, "#2a9d79");
  x.fillStyle = headGrad;
  x.fillRect(24, 24, 1032, 275);

  // موجة زخرفية سفلية في الترويسة
  x.fillStyle = "rgba(255,255,255,0.14)";
  x.beginPath();
  x.moveTo(24, 255);
  x.quadraticCurveTo(320, 200, 620, 255);
  x.quadraticCurveTo(880, 300, 1056, 235);
  x.lineTo(1056, 299);
  x.lineTo(24, 299);
  x.closePath();
  x.fill();

  // شارة محفظة مبسطة على اليمين
  roundRectPath(x, 865, 68, 138, 118, 24);
  x.fillStyle = "#10b981";
  x.fill();
  x.fillStyle = "#fbbf24";
  x.beginPath(); x.arc(920, 68, 24, 0, Math.PI * 2); x.fill();
  x.beginPath(); x.arc(955, 62, 24, 0, Math.PI * 2); x.fill();
  x.fillStyle = "#065f46";
  roundRectPath(x, 945, 110, 58, 32, 16);
  x.fill();

  // علم فلسطين في الزاوية العلوية اليسرى
  drawFlagIcon(x, 66, 56, 135, 84);

  // العنوان والشهر واسم المطور
  x.textAlign = "right";
  x.fillStyle = "#ffffff";
  x.font = "bold 56px Tahoma, sans-serif";
  x.fillText("سجل المصاريف", 830, 128);

  x.font = "bold 36px Tahoma, sans-serif";
  x.fillStyle = "#d1fae5";
  x.fillText(`📅 ${MN[M]} ${Y}`, 830, 182);

  x.font = "25px Tahoma, sans-serif";
  x.fillStyle = "#ecfdf5";
  x.fillText(`إعداد: ${APP_AUTHOR}`, 830, 228);
  x.restore();

  // 2. أربع بطاقات إحصائية
  const kpis = [
    { icon: "🪙", label: "إجمالي المصروفات", val: rawFmt(fromILS(totalILS)), accent: "#d97706" },
    { icon: "👛", label: basePool > 0 ? "المتبقي من الميزانية" : "الميزانية غير محددة", val: basePool > 0 ? rawFmt(fromILS(remainingILS)) : "—", accent: "#0f766e" },
    { icon: "🛒", label: "عدد العمليات", val: String(list.length), accent: "#111827" },
    { icon: "📊", label: "متوسط الصرف اليومي", val: rawFmt(fromILS(avgDailyILS)), accent: "#065f46" }
  ];
  const gap = 16, cardW = (1032 - gap * 3) / 4;
  kpis.forEach((k, idx) => {
    const cx = 24 + idx * (cardW + gap), cy = 322;
    roundRectPath(x, cx, cy, cardW, 168, 22);
    x.fillStyle = "#dceee7";
    x.fill();
    x.textAlign = "center";
    x.font = "34px Tahoma, sans-serif";
    x.fillText(k.icon, cx + cardW / 2, cy + 52);
    x.fillStyle = "#1f2937";
    x.font = "bold 21px Tahoma, sans-serif";
    x.fillText(k.label, cx + cardW / 2, cy + 92);
    x.fillStyle = k.accent;
    x.font = "bold 30px Tahoma, sans-serif";
    x.fillText(k.val, cx + cardW / 2, cy + 140);
  });

  // 3. قسم تفاصيل المصاريف حسب التصنيف
  roundRectPath(x, 24, 514, 1032, 540, 26);
  x.fillStyle = "#ffffff";
  x.fill();

  roundRectPath(x, 24, 514, 1032, 74, 26);
  x.fillStyle = "#0b6b4f";
  x.fill();
  x.textAlign = "right";
  x.fillStyle = "#ffffff";
  x.font = "bold 34px Tahoma, sans-serif";
  x.fillText("📋 تفاصيل المصاريف", 1024, 563);

  const catSums = {};
  list.forEach(t => {
    const v = toILS(t.amt, t.cur || "ILS");
    catSums[t.cat || "عام"] = (catSums[t.cat || "عام"] || 0) + v;
  });
  const rows = Object.entries(catSums).sort((a, b) => b[1] - a[1]).slice(0, 6);
  if (!rows.length) rows.push(["لا توجد مصاريف هذا الشهر", 0]);

  const rowColors = ["#16a34a", "#2563eb", "#0284c7", "#ea580c", "#0d9488", "#6366f1"];
  rows.forEach(([cat, val], idx) => {
    const ry = 608 + idx * 74;
    if (idx > 0) {
      x.strokeStyle = "#e5e7eb";
      x.lineWidth = 1.5;
      x.beginPath(); x.moveTo(56, ry - 12); x.lineTo(1024, ry - 12); x.stroke();
    }
    // شارة المبلغ على اليسار
    roundRectPath(x, 56, ry, 210, 50, 14);
    x.fillStyle = "#dcfce7";
    x.fill();
    x.fillStyle = "#14532d";
    x.font = "bold 25px Tahoma, sans-serif";
    x.textAlign = "center";
    x.fillText(rawFmt(fromILS(val)), 161, ry + 34);

    // اسم التصنيف على اليمين
    x.textAlign = "right";
    x.fillStyle = "#111827";
    x.font = "bold 27px Tahoma, sans-serif";
    x.fillText(cat, 962, ry + 34);

    // دائرة لونية صغيرة
    x.fillStyle = rowColors[idx % rowColors.length];
    x.beginPath(); x.arc(1002, ry + 25, 18, 0, Math.PI * 2); x.fill();
  });

  // 4. الصف السفلي: مخطط دائري مفرغ + ملاحظات مهمة
  const botY = 1078, botH = 365;
  // المخطط الدائري (يسار/يمين حسب RTL)
  roundRectPath(x, 550, botY, 506, botH, 26);
  x.fillStyle = "#ffffff";
  x.fill();
  roundRectPath(x, 550, botY, 506, 68, 26);
  x.fillStyle = "#0b6b4f";
  x.fill();
  x.textAlign = "right";
  x.fillStyle = "#ffffff";
  x.font = "bold 30px Tahoma, sans-serif";
  x.fillText("◔ رسم بياني للمصاريف", 1028, botY + 45);

  const cxD = 710, cyD = botY + 215, rOut = 105, rIn = 62;
  let ang = -Math.PI / 2;
  if (totalILS > 0) {
    rows.forEach(([cat, val], idx) => {
      const slice = (val / totalILS) * Math.PI * 2;
      x.beginPath();
      x.moveTo(cxD, cyD);
      x.arc(cxD, cyD, rOut, ang, ang + slice);
      x.closePath();
      x.fillStyle = rowColors[idx % rowColors.length];
      x.fill();
      ang += slice;
    });
  } else {
    x.beginPath(); x.arc(cxD, cyD, rOut, 0, Math.PI * 2);
    x.fillStyle = "#d1fae5"; x.fill();
  }
  x.beginPath(); x.arc(cxD, cyD, rIn, 0, Math.PI * 2);
  x.fillStyle = "#ffffff"; x.fill();
  x.textAlign = "center";
  x.fillStyle = "#0b5d47";
  x.font = "bold 24px Tahoma, sans-serif";
  x.fillText(rawFmt(fromILS(totalILS)), cxD, cyD - 4);
  x.fillStyle = "#6b7280";
  x.font = "18px Tahoma, sans-serif";
  x.fillText("الإجمالي", cxD, cyD + 24);

  // وسيلة الإيضاح للمخطط
  rows.slice(0, 4).forEach(([cat, val], idx) => {
    const ly = botY + 132 + idx * 46;
    x.fillStyle = rowColors[idx % rowColors.length];
    x.beginPath(); x.arc(1010, ly - 8, 10, 0, Math.PI * 2); x.fill();
    x.textAlign = "right";
    x.fillStyle = "#1f2937";
    x.font = "bold 22px Tahoma, sans-serif";
    x.fillText(cat, 988, ly);
  });

  // صندوق ملاحظات مهمة
  roundRectPath(x, 24, botY, 506, botH, 26);
  x.fillStyle = "#d8efe6";
  x.fill();
  roundRectPath(x, 24, botY, 506, 68, 26);
  x.fillStyle = "#0b6b4f";
  x.fill();
  x.textAlign = "right";
  x.fillStyle = "#ffffff";
  x.font = "bold 30px Tahoma, sans-serif";
  x.fillText("💡 ملاحظات مهمة", 502, botY + 45);

  const noteMsg = budget > 0 && totalILS > budget
    ? "تجاوزت الميزانية المحددة، راجع البنود الكمالية."
    : "أنت على الطريق الصحيح في إدارة مصاريفك";
  x.fillStyle = "#064e3b";
  x.font = "bold 27px Tahoma, sans-serif";
  x.fillText("✓ " + noteMsg.slice(0, 26), 495, botY + 165);
  if (noteMsg.length > 26) {
    x.font = "25px Tahoma, sans-serif";
    x.fillText(noteMsg.slice(26), 495, botY + 205);
  }
  x.fillStyle = "#0f766e";
  x.font = "22px Tahoma, sans-serif";
  x.fillText(`إعداد: ${APP_AUTHOR}`, 495, botY + 295);

  // 5. التذييل مع رسالة النشر واسم المطور
  roundRectPath(x, 24, 1468, 1032, 128, 26);
  x.fillStyle = "#0b5d47";
  x.fill();
  x.textAlign = "center";
  x.fillStyle = "#ffffff";
  x.font = "bold 30px Tahoma, sans-serif";
  x.fillText("💚 " + APP_SHARE_NOTE, 540, 1522);
  x.fillStyle = "#d1fae5";
  x.font = "24px Tahoma, sans-serif";
  x.fillText(`تطبيق سجل المصاريف — إعداد وتطوير: ${APP_AUTHOR}`, 540, 1568);

  const a = document.createElement("a");
  a.href = cv.toDataURL("image/png");
  a.download = `masarif-${mk()}.png`;
  a.click();
  say("تم تصدير التقرير ✓");
};
        
function renderAll() { theme(); renderTx(); renderDebts(); renderSplit(); renderSupply(); }
applyRecurring();
renderAll();
checkPinLock();
