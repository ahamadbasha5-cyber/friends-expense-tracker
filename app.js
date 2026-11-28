// ---------- Settings ----------
const CURRENCY = "₹";
const CATEGORIES = [
  { name: "Food", color: "#FF7A3D", icon: "🍽️" },
  { name: "Travel", color: "#2FB4E9", icon: "🚕" },
  { name: "Stay", color: "#8E5CF0", icon: "🛏️" },
  { name: "Fun", color: "#EF5DA8", icon: "🎉" },
  { name: "Shopping", color: "#FFC93C", icon: "🛍️" },
  { name: "Other", color: "#12A38F", icon: "📦" },
];
const catByName = Object.fromEntries(CATEGORIES.map(c => [c.name, c]));
const MEMBER_COLORS = ["#FFB38A", "#7FDCC9", "#C7B3FF", "#FFE07A", "#FFA8D4", "#8FD6F5", "#B8E68C", "#FFD1B3"];

// ---------- Firebase (compat SDK) ----------
const firebaseConfig = {
  apiKey: "AIzaSyDMBXKx5EcnQYwPgzBI7IN_mW0btgY1E9E",
  authDomain: "tripexpenses-b078d.firebaseapp.com",
  projectId: "tripexpenses-b078d",
  storageBucket: "tripexpenses-b078d.firebasestorage.app",
  messagingSenderId: "886639149059",
  appId: "1:886639149059:web:6641fe48ed5dc3c3628e36"
};
firebase.initializeApp(firebaseConfig);
const db = firebase.firestore();
const membersRef = db.collection("friends");
const expensesRef = db.collection("shared_expenses");
const serverTime = () => firebase.firestore.FieldValue.serverTimestamp();

// ---------- Helpers ----------
const $ = (sel) => document.querySelector(sel);
const money = (n) => CURRENCY + (Math.round(n * 100) / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 });
const centsToRupees = (c) => c / 100;
const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pad = (n) => String(n).padStart(2, "0");
const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseKey = (k) => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d); };
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const todayStart = () => { const t = new Date(); return new Date(t.getFullYear(), t.getMonth(), t.getDate()); };
const weekStart = (d) => addDays(d, -((d.getDay() + 6) % 7));
const formatDate = (k) => parseKey(k).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
const initials = (name) => name.trim().split(/\s+/).map(w => w[0]).slice(0, 2).join("").toUpperCase();

// ---------- State ----------
let members = [];          // all friends, including archived ones
let expenses = [];         // all shared expenses
let selected = new Set();  // friend ids included in the next split
let timeMode = "day";
let charts = {};
let initialised = false;

const activeMembers = () => members.filter(m => !m.archived);
const memberById = (id) => members.find(m => m.id === id);
const nameOf = (id) => memberById(id)?.name ?? "Former friend";

// ---------- Ledger: who paid, who owes, who should pay whom ----------
// All math is done in integer cents to avoid floating-point drift.
function computeLedger() {
  const net = {}, paid = {}, owed = {};
  members.forEach(m => { net[m.id] = 0; paid[m.id] = 0; owed[m.id] = 0; });

  for (const x of expenses) {
    const cents = Math.round(x.amount * 100);
    const parts = (x.splitAmong || []).filter(id => id in net);
    if (!parts.length || !(x.paidBy in net)) continue;

    paid[x.paidBy] += cents;
    net[x.paidBy] += cents;

    // Equal split; leftover cents go to the first few people so totals match exactly
    const base = Math.floor(cents / parts.length);
    let remainder = cents - base * parts.length;
    for (const id of parts) {
      let share = base;
      if (remainder > 0) { share += 1; remainder -= 1; }
      net[id] -= share;
      owed[id] += share;
    }
  }
  return { net, paid, owed };
}

// Minimum set of payments that clears all balances (greedy match of biggest debtor/creditor)
function computeSettlements(net) {
  const creditors = [], debtors = [];
  for (const [id, c] of Object.entries(net)) {
    if (c > 0) creditors.push({ id, c });
    else if (c < 0) debtors.push({ id, c: -c });
  }
  creditors.sort((a, b) => b.c - a.c);
  debtors.sort((a, b) => b.c - a.c);

  const out = [];
  let i = 0, j = 0;
  while (i < debtors.length && j < creditors.length) {
    const pay = Math.min(debtors[i].c, creditors[j].c);
    out.push({ from: debtors[i].id, to: creditors[j].id, c: pay });
    debtors[i].c -= pay;
    creditors[j].c -= pay;
    if (debtors[i].c === 0) i++;
    if (creditors[j].c === 0) j++;
  }
  return out;
}

const isReferenced = (id) =>
  expenses.some(x => x.paidBy === id || (x.splitAmong || []).includes(id));

// ---------- Time buckets for the timeline chart ----------
function buckets(kind) {
  const now = todayStart();
  const out = [];
  if (kind === "day") {
    for (let i = 13; i >= 0; i--) {
      const s = addDays(now, -i);
      out.push({ s, e: addDays(s, 1), label: s.toLocaleDateString("en-IN", { day: "numeric", month: "short" }) });
    }
  } else if (kind === "week") {
    const ws = weekStart(now);
    for (let i = 7; i >= 0; i--) {
      const s = addDays(ws, -7 * i);
      out.push({ s, e: addDays(s, 7), label: "Wk " + s.toLocaleDateString("en-IN", { day: "numeric", month: "short" }) });
    }
  } else {
    for (let i = 11; i >= 0; i--) {
      const s = new Date(now.getFullYear(), now.getMonth() - i, 1);
      out.push({ s, e: new Date(s.getFullYear(), s.getMonth() + 1, 1), label: s.toLocaleDateString("en-IN", { month: "short", year: "2-digit" }) });
    }
  }
  return out;
}
const sumBetween = (s, e) => {
  const sk = keyOf(s), ek = keyOf(e);
  return expenses.filter(x => x.date >= sk && x.date < ek).reduce((t, x) => t + x.amount, 0);
};

// ---------- Rendering ----------
function renderStats() {
  const total = expenses.reduce((t, x) => t + x.amount, 0);
  const active = activeMembers().length;
  $("#statTotal").textContent = money(total);
  $("#statAvg").textContent = money(active ? total / active : 0);
  $("#statCount").textContent = expenses.length;
}

function renderMembers(ledger) {
  const active = activeMembers();
  const archived = members.filter(m => m.archived);

  $("#members").innerHTML = active.length ? active.map(m => {
    const n = ledger.net[m.id];
    const cls = n > 0 ? "pos" : n < 0 ? "neg" : "";
    const label = n > 0 ? `gets back ${money(centsToRupees(n))}`
      : n < 0 ? `owes ${money(centsToRupees(-n))}`
      : "settled";
    return `
      <li style="--c:${m.color}">
        <span class="av" aria-hidden="true">${esc(initials(m.name))}</span>
        <span class="name">${esc(m.name)}</span>
        <span class="net ${cls}">${label}</span>
        <button class="icon-btn danger" data-action="remove" data-id="${m.id}" aria-label="Remove ${esc(m.name)}">Remove</button>
      </li>`;
  }).join("") : `<li class="empty">Add your first friend above to start splitting.</li>`;

  $("#archivedWrap").hidden = !archived.length;
  $("#archived").innerHTML = archived.map(m => `
    <li style="--c:${m.color}">
      <span class="av" aria-hidden="true">${esc(initials(m.name))}</span>
      <span class="name">${esc(m.name)}</span>
      <button class="icon-btn" data-action="restore" data-id="${m.id}">Restore</button>
    </li>`).join("");
}

function renderFormOptions() {
  const active = activeMembers();

  // Paid-by dropdown (keep the current choice if still valid)
  const paidSel = $("#paidBy");
  const prev = paidSel.value;
  paidSel.innerHTML = active.map(m => `<option value="${m.id}">${esc(m.name)}</option>`).join("");
  if (active.some(m => m.id === prev)) paidSel.value = prev;

  // Category dropdown (built once)
  const catSel = $("#category");
  if (!catSel.options.length) {
    catSel.innerHTML = CATEGORIES.map(c => `<option value="${c.name}">${c.icon} ${c.name}</option>`).join("");
  }

  // Participant chips
  $("#participants").innerHTML = active.length ? active.map(m => `
    <button type="button" class="chip" style="--c:${m.color}" data-id="${m.id}"
      aria-pressed="${selected.has(m.id)}">
      <span class="av" aria-hidden="true">${esc(initials(m.name))}</span>${esc(m.name)}
    </button>`).join("") : `<span class="empty">No friends yet.</span>`;
}

function renderSettlements(ledger) {
  const list = computeSettlements(ledger.net);
  $("#settlements").innerHTML = list.length
    ? list.map(p => `
        <li>
          <span>${esc(nameOf(p.from))}</span>
          <span class="arrow" aria-hidden="true">→</span>
          <span>${esc(nameOf(p.to))}</span>
          <span class="amt">${money(centsToRupees(p.c))}</span>
        </li>`).join("")
    : `<li class="empty">Everyone is square. Nothing to settle 🎉</li>`;
}

function renderExpenses() {
  const ul = $("#expenseList");
  if (!expenses.length) {
    ul.innerHTML = `<li class="empty">No expenses yet. Add one on the left.</li>`;
    return;
  }
  ul.innerHTML = expenses.map(x => {
    const c = catByName[x.category] || CATEGORIES[CATEGORIES.length - 1];
    const parts = (x.splitAmong || []).filter(id => memberById(id));
    const each = parts.length ? x.amount / parts.length : 0;
    return `
      <li>
        <span class="exp-title">${c.icon} ${esc(x.title)}</span>
        <span class="exp-amt">${money(x.amount)}</span>
        <button class="icon-btn danger" data-action="delete-expense" data-id="${x.id}" aria-label="Delete ${esc(x.title)}">Delete</button>
        <span class="exp-meta">Paid by ${esc(nameOf(x.paidBy))} · ${c.name} · ${formatDate(x.date)}</span>
        <span class="exp-share">Split ${parts.length} way${parts.length === 1 ? "" : "s"} · ${money(each)} each</span>
      </li>`;
  }).join("");
}

// ---------- Charts ----------
function destroyChart(key) { charts[key]?.destroy(); }

function renderCharts(ledger) {
  const ink = "#23203B";
  const common = { responsive: true, maintainAspectRatio: false };

  // 1) Paid vs fair share per friend
  const everyone = members;
  destroyChart("contrib");
  charts.contrib = new Chart($("#contribChart"), {
    type: "bar",
    data: {
      labels: everyone.map(m => m.name),
      datasets: [
        { label: "Paid", data: everyone.map(m => centsToRupees(ledger.paid[m.id])), backgroundColor: "#FF7A3D", borderRadius: 8 },
        { label: "Fair share", data: everyone.map(m => centsToRupees(ledger.owed[m.id])), backgroundColor: "#8E5CF0", borderRadius: 8 },
      ]
    },
    options: {
      ...common,
      plugins: { legend: { position: "bottom", labels: { color: ink } }, tooltip: { callbacks: { label: c => ` ${c.dataset.label}: ${money(c.parsed.y)}` } } },
      scales: { y: { beginAtZero: true, ticks: { callback: v => CURRENCY + v } }, x: { grid: { display: false } } }
    }
  });

  // 2) Net balance per friend (positive = gets back, negative = owes)
  destroyChart("balance");
  charts.balance = new Chart($("#balanceChart"), {
    type: "bar",
    data: {
      labels: everyone.map(m => m.name),
      datasets: [{
        data: everyone.map(m => centsToRupees(ledger.net[m.id])),
        backgroundColor: everyone.map(m => ledger.net[m.id] >= 0 ? "#12A38F" : "#EF5DA8"),
        borderRadius: 8
      }]
    },
    options: {
      ...common,
      indexAxis: "y",
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => ` ${money(c.parsed.x)}` } } },
      scales: { x: { ticks: { callback: v => CURRENCY + v } }, y: { grid: { display: false } } }
    }
  });

  // 3) Spending by category (all time)
  const catTotals = CATEGORIES.map(c => expenses.filter(x => x.category === c.name).reduce((t, x) => t + x.amount, 0));
  destroyChart("cat");
  charts.cat = new Chart($("#catChart"), {
    type: "doughnut",
    data: {
      labels: CATEGORIES.map(c => c.name),
      datasets: [{ data: catTotals, backgroundColor: CATEGORIES.map(c => c.color), borderWidth: 0, hoverOffset: 8 }]
    },
    options: { ...common, cutout: "62%", plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => ` ${money(c.parsed)}` } } } }
  });
  const grand = catTotals.reduce((a, b) => a + b, 0);
  $("#catLegend").innerHTML = CATEGORIES
    .map((c, i) => ({ c, v: catTotals[i] }))
    .filter(r => r.v > 0)
    .map(({ c, v }) => `<li><span class="dot" style="background:${c.color}"></span>${c.name}<span class="amt">${Math.round(v / grand * 100)}%</span></li>`)
    .join("") || `<li class="empty">No spending yet.</li>`;

  // 4) Spending over time
  const b = buckets(timeMode);
  const values = b.map(x => sumBetween(x.s, x.e));
  const last = b.length - 1;
  destroyChart("time");
  charts.time = new Chart($("#timeChart"), {
    type: "bar",
    data: {
      labels: b.map(x => x.label),
      datasets: [{
        data: values,
        backgroundColor: values.map((_, i) => i === last ? "#FF7A3D" : "#C7B3FF"),
        borderRadius: 8,
        maxBarThickness: 46
      }]
    },
    options: {
      ...common,
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => ` ${money(c.parsed.y)}` } } },
      scales: { y: { beginAtZero: true, ticks: { callback: v => CURRENCY + v } }, x: { grid: { display: false } } }
    }
  });
}

function renderAll() {
  const ledger = computeLedger();
  renderStats();
  renderMembers(ledger);
  renderFormOptions();
  renderSettlements(ledger);
  renderCharts(ledger);
  renderExpenses();
}

function setStatus(text, type = "") {
  const el = $("#status");
  el.textContent = text;
  el.className = "status " + type;
}

// ---------- Firestore listeners ----------
function listen() {
  membersRef.orderBy("createdAt").onSnapshot(
    (snap) => {
      members = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      if (!initialised) {
        selected = new Set(activeMembers().map(m => m.id));
        initialised = true;
      }
      selected = new Set([...selected].filter(id => memberById(id) && !memberById(id).archived));
      renderAll();
    },
    (err) => { console.error(err); setStatus("Connection error: " + err.message, "err"); }
  );

  expensesRef.orderBy("date", "desc").onSnapshot(
    (snap) => {
      expenses = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      const n = expenses.length;
      setStatus(`${activeMembers().length} friends · ${n} expense${n === 1 ? "" : "s"} · live`, "ok");
      renderAll();
    },
    (err) => { console.error(err); setStatus("Connection error: " + err.message, "err"); }
  );
}

// ---------- Events ----------

// Add a friend (any number, any time)
$("#memberForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = $("#memberName").value.trim().replace(/\s+/g, " ");
  if (!name) return;

  const dup = members.find(m => m.name.toLowerCase() === name.toLowerCase());
  if (dup) {
    setStatus(dup.archived
      ? `${dup.name} already exists in "Left the group". Restore them instead.`
      : `${dup.name} is already in the group.`, "err");
    return;
  }

  try {
    const color = MEMBER_COLORS[members.length % MEMBER_COLORS.length];
    const ref = await membersRef.add({ name, color, archived: false, createdAt: serverTime() });
    selected.add(ref.id);
    $("#memberName").value = "";
    $("#memberName").focus();
  } catch (err) {
    console.error(err);
    setStatus("Couldn't add friend: " + err.message, "err");
  }
});

// Remove or restore a friend
document.addEventListener("click", async (e) => {
  const btn = e.target.closest("[data-action]");
  if (!btn) return;
  const id = btn.dataset.id;
  const action = btn.dataset.action;
  const m = memberById(id);

  try {
    if (action === "remove" && m) {
      if (isReferenced(id)) {
        // They appear in past expenses, so keep the record and move them to "Left the group"
        if (!confirm(`${m.name} is part of existing expenses, so they'll move to "Left the group" and their balance stays in the totals. Continue?`)) return;
        await membersRef.doc(id).update({ archived: true });
        selected.delete(id);
        setStatus(`${m.name} left the group. Balances are kept.`, "ok");
      } else {
        if (!confirm(`Remove ${m.name} from the group?`)) return;
        await membersRef.doc(id).delete();
        selected.delete(id);
      }
    }

    if (action === "restore" && m) {
      await membersRef.doc(id).update({ archived: false });
      selected.add(id);
    }

    if (action === "delete-expense") {
      if (!confirm("Delete this expense?")) return;
      await expensesRef.doc(id).delete();
    }
  } catch (err) {
    console.error(err);
    setStatus("Something went wrong: " + err.message, "err");
  }
});

// Participant chips
$("#participants").addEventListener("click", (e) => {
  const chip = e.target.closest(".chip");
  if (!chip) return;
  const id = chip.dataset.id;
  selected.has(id) ? selected.delete(id) : selected.add(id);
  renderFormOptions();
});
$("#selectAll").addEventListener("click", () => {
  selected = new Set(activeMembers().map(m => m.id));
  renderFormOptions();
});
$("#selectNone").addEventListener("click", () => {
  selected = new Set();
  renderFormOptions();
});

// Add an expense
$("#expenseForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const title = $("#title").value.trim();
  const amount = Math.round(parseFloat($("#amount").value) * 100) / 100;
  const date = $("#date").value;
  const paidBy = $("#paidBy").value;
  const category = $("#category").value;
  const splitAmong = activeMembers().map(m => m.id).filter(id => selected.has(id));

  if (!title || !(amount > 0) || !date) return;
  if (!paidBy || !memberById(paidBy)) return setStatus("Add a friend before recording an expense.", "err");
  if (!splitAmong.length) return setStatus("Pick at least one friend to split this with.", "err");

  const btn = $("#saveBtn");
  btn.disabled = true;
  try {
    await expensesRef.add({ title, amount, date, paidBy, category, splitAmong, createdAt: serverTime() });
    $("#title").value = "";
    $("#amount").value = "";
    $("#title").focus();
  } catch (err) {
    console.error(err);
    setStatus("Couldn't save expense: " + err.message, "err");
  } finally {
    btn.disabled = false;
  }
});

// Timeline tabs
$("#tabs").addEventListener("click", (e) => {
  const btn = e.target.closest(".tab");
  if (!btn) return;
  timeMode = btn.dataset.mode;
  document.querySelectorAll(".tab").forEach(t => t.setAttribute("aria-selected", String(t === btn)));
  renderAll();
});

// ---------- Clear all data ----------
// Firestore batches hold at most 500 writes, so delete in chunks of 450
async function deleteCollection(ref) {
  const docs = (await ref.get()).docs;
  for (let i = 0; i < docs.length; i += 450) {
    const batch = db.batch();
    docs.slice(i, i + 450).forEach(d => batch.delete(d.ref));
    await batch.commit();
  }
  return docs.length;
}

$("#clearAll").addEventListener("click", async () => {
  const typed = prompt("This permanently deletes every friend and expense.\nType DELETE to confirm:");
  if (typed === null) return;
  if (typed.trim() !== "DELETE") {
    setStatus("Clear cancelled. Nothing was deleted.", "err");
    return;
  }

  const btn = $("#clearAll");
  btn.disabled = true;
  try {
    const [friendCount, expenseCount] = await Promise.all([
      deleteCollection(membersRef),
      deleteCollection(expensesRef)
    ]);
    selected = new Set();
    setStatus(`Cleared ${friendCount} friend${friendCount === 1 ? "" : "s"} and ${expenseCount} expense${expenseCount === 1 ? "" : "s"}.`, "ok");
  } catch (err) {
    console.error(err);
    setStatus("Couldn't clear data: " + err.message, "err");
  } finally {
    btn.disabled = false;
  }
});

// ---------- Init ----------
$("#date").value = keyOf(new Date());
listen();
