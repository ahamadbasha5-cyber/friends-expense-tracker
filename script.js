/* CircleSplit — Vanilla JavaScript + Firebase Compat + Chart.js */
(() => {
  "use strict";

  // Cloud Firestore instance exposed by firebase-config.js.
  const db = window.db;
  let unsubscribeFriends = null;
  let unsubscribeExpenses = null;
  let friendsLoaded = false;
  let expensesLoaded = false;

  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => [...document.querySelectorAll(selector)];
  const COLORS = ["#7567e8", "#f28b72", "#43b99b", "#5a9ee6", "#e5b64d", "#d77ac4", "#7d9a65", "#e17d9b"];
  const CATEGORIES = ["Food", "Travel", "Shopping", "Accommodation", "Entertainment", "Bills", "Others"];
  const state = { friends: {}, expenses: {}, period: "week", charts: {}, ready: false };
  const money = (n) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(Number(n || 0));
  const escapeHTML = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));
  const dateISO = () => new Date().toISOString().slice(0, 10);
  const friendEntries = () => Object.entries(state.friends).map(([id, f]) => ({ id, ...f }));
  const expenseEntries = () => Object.entries(state.expenses).map(([id, e]) => ({ id, ...e })).sort((a,b) => (b.date || "").localeCompare(a.date || "") || (b.createdAt || 0) - (a.createdAt || 0));
  const friendName = id => state.friends[id]?.name || "Removed friend";
  const avatar = f => `<span class="friend-avatar" style="--avatar:${escapeHTML(f.color || COLORS[0])}">${escapeHTML((f.name || "?").trim().slice(0,2).toUpperCase())}</span>`;
  const toast = message => { const el = $("#toast"); el.textContent = message; el.classList.add("show"); clearTimeout(toast.timer); toast.timer = setTimeout(() => el.classList.remove("show"), 3000); };

  function setSync(connected, text) {
    $("#syncDot").classList.toggle("online", !!connected);
    $("#syncText").textContent = text || (connected ? "Connected" : "Offline");
  }

  function initFirebase() {
    if (!window.firebase || !db) {
      setSync(false, "Firestore SDK not loaded");
      $("#loadingOverlay").classList.add("hidden");
      toast("Firestore SDK could not load. Check your internet connection and script order.");
      return;
    }

    setSync(false, "Connecting…");
    const handleLoad = () => {
      if (friendsLoaded && expensesLoaded) {
        state.ready = true;
        $("#loadingOverlay").classList.add("hidden");
        setSync(true, "Firestore connected");
        renderAll();
      }
    };

    unsubscribeFriends = db.collection("friends").onSnapshot(snapshot => {
      state.friends = {};
      snapshot.forEach(doc => { state.friends[doc.id] = doc.data(); });
      friendsLoaded = true;
      handleLoad();
      if (state.ready) renderAll();
    }, error => handleFirestoreError(error));

    unsubscribeExpenses = db.collection("expenses").onSnapshot(snapshot => {
      state.expenses = {};
      snapshot.forEach(doc => { state.expenses[doc.id] = doc.data(); });
      expensesLoaded = true;
      handleLoad();
      if (state.ready) renderAll();
    }, error => handleFirestoreError(error));
  }

  function handleFirestoreError(error) {
    $("#loadingOverlay").classList.add("hidden");
    setSync(false, "Firestore error");
    toast(`Firestore error: ${error.message}`);
    console.error("Firestore error:", error);
  }

  function renderAll() {
    renderDashboard();
    renderFriends();
    renderExpenses();
    renderAnalytics();
    renderSettlements();
    populateFriendFilters();
  }

  function totals() {
    const paid = {}, shares = {};
    friendEntries().forEach(f => { paid[f.id] = 0; shares[f.id] = 0; });
    let total = 0;
    expenseEntries().forEach(e => {
      const amount = Number(e.amount) || 0; total += amount;
      if (paid[e.paidBy] !== undefined) paid[e.paidBy] += amount;
      const split = e.shares || {};
      Object.entries(split).forEach(([id, value]) => { if (shares[id] !== undefined) shares[id] += Number(value) || 0; });
    });
    const balances = {};
    friendEntries().forEach(f => { balances[f.id] = (paid[f.id] || 0) - (shares[f.id] || 0); });
    return { paid, shares, balances, total };
  }

  function renderDashboard() {
    const t = totals(), expenses = expenseEntries();
    $("#totalSpend").textContent = money(t.total);
    $("#totalTransactions").textContent = expenses.length;
    $("#totalFriends").textContent = friendEntries().length;
    $("#unsettledTotal").textContent = money(Math.max(0, Object.values(t.balances).reduce((s,v) => s + Math.max(0, -v), 0)));
    const period = $("#dashboardPeriod").value;
    const filtered = filterPeriod(expenses, period);
    drawDoughnut("categoryChart", aggregate(filtered, "category"), "No expenses yet");
    const friends = friendEntries();
    $("#dashboardFriends").innerHTML = friends.length ? friends.slice(0,5).map(f => `<div class="mini-friend">${avatar(f)}<span>${escapeHTML(f.name)}</span></div>`).join("") : emptyState("No friends yet", "Add your crew to get started.");
    $("#recentExpenses").innerHTML = expenses.slice(0,5).map(expenseRow).join("") || emptyState("Nothing here yet", "Add your first group expense.");
  }

  function renderFriends() {
    const friends = friendEntries(), t = totals();
    $("#friendsGrid").innerHTML = friends.map(f => `<article class="friend-card">
      <div class="friend-card-top">${avatar(f)}<button class="icon-btn friend-edit" data-edit-friend="${f.id}" title="Edit friend">···</button></div>
      <h3>${escapeHTML(f.name)}</h3><p class="friend-subtitle">Circle member</p>
      <div class="friend-stats"><div><small>Paid</small><strong>${money(t.paid[f.id])}</strong></div><div><small>Share</small><strong>${money(t.shares[f.id])}</strong></div></div>
      <div class="balance-line ${t.balances[f.id] >= 0 ? "positive" : "negative"}">${t.balances[f.id] >= 0 ? "Gets back " : "Owes "}${money(Math.abs(t.balances[f.id]))}</div>
      </article>`).join("") + `<button class="add-friend-card" id="addFriendCard"><span>＋</span><strong>Add a friend</strong><small>Make room for one more</small></button>`;
    $("#addFriendCard")?.addEventListener("click", addFriend);
    $$("[data-edit-friend]").forEach(btn => btn.addEventListener("click", () => editFriend(btn.dataset.editFriend)));
  }

  function renderExpenses() {
    const search = ($("#expenseSearch")?.value || "").toLowerCase();
    const friend = $("#friendFilter")?.value || "";
    const category = $("#categoryFilter")?.value || "";
    const list = expenseEntries().filter(e => (!search || (e.description || "").toLowerCase().includes(search)) && (!friend || e.paidBy === friend || Object.keys(e.shares || {}).includes(friend)) && (!category || e.category === category));
    $("#expenseHistory").innerHTML = list.map(expenseRow).join("") || emptyState("No matching expenses", "Try changing your filters or add a new expense.");
    $$("[data-edit-expense]").forEach(btn => btn.addEventListener("click", () => openExpenseModal(btn.dataset.editExpense)));
    $$("[data-delete-expense]").forEach(btn => btn.addEventListener("click", () => deleteExpense(btn.dataset.deleteExpense)));
  }

  function expenseRow(e) {
    const payer = state.friends[e.paidBy] || { name: "Unknown", color: "#aaa" };
    const date = e.date ? new Date(`${e.date}T00:00:00`).toLocaleDateString("en-IN", { day:"numeric", month:"short", year:"numeric" }) : "No date";
    return `<div class="expense-row"><div class="expense-category-icon category-${(e.category || "others").toLowerCase()}">${categoryIcon(e.category)}</div><div class="expense-main"><strong>${escapeHTML(e.description)}</strong><small>${escapeHTML(e.category || "Others")} · ${date}</small></div><div class="expense-payer">${avatar(payer)}<span>${escapeHTML(payer.name)}</span></div><strong class="expense-amount">${money(e.amount)}</strong><div class="row-actions"><button class="icon-btn" data-edit-expense="${e.id}" title="Edit">✎</button><button class="icon-btn danger" data-delete-expense="${e.id}" title="Delete">×</button></div></div>`;
  }
  function categoryIcon(c) { return ({Food:"🍜",Travel:"🚕",Shopping:"🛍️",Accommodation:"🏡",Entertainment:"🎟️",Bills:"💡",Others:"✦"})[c] || "✦"; }
  function emptyState(title, subtitle) { return `<div class="empty-state"><span>✧</span><strong>${title}</strong><small>${subtitle}</small></div>`; }

  function populateFriendFilters() {
    const opts = friendEntries().map(f => `<option value="${f.id}">${escapeHTML(f.name)}</option>`).join("");
    const filter = $("#friendFilter"), selected = filter.value;
    filter.innerHTML = `<option value="">All friends</option>${opts}`; filter.value = selected;
  }

  function aggregate(expenses, key) {
    const result = {};
    expenses.forEach(e => { const k = e[key] || "Others"; result[k] = (result[k] || 0) + (Number(e.amount) || 0); });
    return result;
  }
  function filterPeriod(expenses, period) {
    const now = new Date(), start = new Date(now);
    if (period === "week") { const day = (now.getDay() + 6) % 7; start.setDate(now.getDate() - day); start.setHours(0,0,0,0); }
    if (period === "month") start.setDate(1);
    if (period === "week" || period === "month") return expenses.filter(e => e.date && new Date(`${e.date}T00:00:00`) >= start);
    return expenses;
  }

  function renderAnalytics() {
    const expenses = expenseEntries(), period = state.period;
    const now = new Date();
    let labels = [], values = [];
    if (period === "day") {
      labels = Array.from({length:7}, (_,i) => { const d = new Date(now); d.setDate(now.getDate()-6+i); return d; });
      $("#trendTitle").textContent = "Daily spend · last 7 days";
    } else if (period === "week") {
      labels = Array.from({length:8}, (_,i) => { const d = new Date(now); d.setDate(now.getDate()-((7-i)*7)); return d; });
      $("#trendTitle").textContent = "Weekly spend · last 8 weeks";
    } else {
      labels = Array.from({length:6}, (_,i) => new Date(now.getFullYear(), now.getMonth()-5+i, 1));
      $("#trendTitle").textContent = "Monthly spend · last 6 months";
    }
    const buckets = labels.map(d => {
      if (period === "day") return d.toISOString().slice(0,10);
      if (period === "month") return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`;
      const monday = new Date(d); monday.setDate(d.getDate()-((d.getDay()+6)%7)); return monday.toISOString().slice(0,10);
    });
    values = buckets.map(bucket => expenses.filter(e => {
      if (!e.date) return false;
      const d = new Date(`${e.date}T00:00:00`);
      const key = period === "day" ? e.date : period === "month" ? e.date.slice(0,7) : (() => { const m = new Date(d); m.setDate(d.getDate()-((d.getDay()+6)%7)); return m.toISOString().slice(0,10); })();
      return key === bucket;
    }).reduce((s,e) => s + Number(e.amount || 0), 0));
    const labelText = labels.map(d => period === "day" ? d.toLocaleDateString("en-IN",{weekday:"short"}) : period === "month" ? d.toLocaleDateString("en-IN",{month:"short"}) : `Wk ${d.toLocaleDateString("en-IN",{day:"numeric",month:"short"})}`);
    drawBar("trendChart", labelText, values);
    const paidByFriend = {};
    friendEntries().forEach(f => paidByFriend[f.name] = 0);
    expenses.forEach(e => { if (paidByFriend[friendName(e.paidBy)] !== undefined) paidByFriend[friendName(e.paidBy)] += Number(e.amount || 0); });
    drawDoughnut("friendChart", paidByFriend, "No contributions yet");
    drawDoughnut("analyticsCategoryChart", aggregate(expenses,"category"), "No expenses yet");
  }

  function chartColors(n) { return Array.from({length:n}, (_,i) => COLORS[i % COLORS.length]); }
  function drawDoughnut(id, data, empty) {
    const canvas = document.getElementById(id); if (!canvas || !window.Chart) return;
    if (state.charts[id]) state.charts[id].destroy();
    const labels = Object.keys(data), values = Object.values(data);
    state.charts[id] = new Chart(canvas, { type:"doughnut", data:{ labels: labels.length ? labels : [empty], datasets:[{ data: labels.length ? values : [1], backgroundColor: labels.length ? chartColors(labels.length) : ["#eeeaf7"], borderWidth:0, hoverOffset:5 }] }, options:{ responsive:true, maintainAspectRatio:false, cutout:"68%", plugins:{ legend:{ position:"bottom", labels:{ usePointStyle:true, boxWidth:7, padding:16, font:{ family:"DM Sans", size:11 } } }, tooltip:{ callbacks:{ label:ctx => labels.length ? `${ctx.label}: ${money(ctx.raw)}` : empty } } } } });
  }
  function drawBar(id, labels, values) {
    const canvas = document.getElementById(id); if (!canvas || !window.Chart) return;
    if (state.charts[id]) state.charts[id].destroy();
    state.charts[id] = new Chart(canvas, { type:"bar", data:{ labels, datasets:[{ label:"Group spend", data:values, backgroundColor:"#8879ed", hoverBackgroundColor:"#6554d9", borderRadius:8, maxBarThickness:34 }] }, options:{ responsive:true, maintainAspectRatio:false, plugins:{ legend:{display:false}, tooltip:{callbacks:{label:ctx => money(ctx.raw)}} }, scales:{ x:{grid:{display:false},ticks:{font:{family:"DM Sans"}}}, y:{beginAtZero:true,grid:{color:"#f0eef6"},ticks:{callback:v => `₹${v}`,font:{family:"DM Sans"}}} } } });
  }

  function settlementPlan() {
    const { balances } = totals();
    const creditors = Object.entries(balances).filter(([,v]) => v > 0.005).map(([id,v]) => ({id, amount:v})).sort((a,b)=>b.amount-a.amount);
    const debtors = Object.entries(balances).filter(([,v]) => v < -0.005).map(([id,v]) => ({id, amount:-v})).sort((a,b)=>b.amount-a.amount);
    const payments = []; let i=0,j=0;
    while (i < debtors.length && j < creditors.length) {
      const amount = Math.min(debtors[i].amount, creditors[j].amount);
      if (amount > 0.005) payments.push({from:debtors[i].id,to:creditors[j].id,amount});
      debtors[i].amount -= amount; creditors[j].amount -= amount;
      if (debtors[i].amount < 0.005) i++;
      if (creditors[j].amount < 0.005) j++;
    }
    return { balances, payments };
  }
  function renderSettlements() {
    const {balances,payments} = settlementPlan();
    const outstanding = Object.values(balances).reduce((s,v)=>s+Math.max(0,-v),0);
    $("#settlementOutstanding").textContent = money(outstanding);
    $("#balanceList").innerHTML = friendEntries().map(f => {
      const v = balances[f.id] || 0;
      return `<div class="balance-row">${avatar(f)}<span><strong>${escapeHTML(f.name)}</strong><small>${v >= 0 ? "Should receive" : "Needs to pay"}</small></span><strong class="${v >= 0 ? "positive-text" : "negative-text"}">${v >= 0 ? "+" : "−"}${money(Math.abs(v))}</strong></div>`;
    }).join("") || emptyState("No friends yet", "Add friends to calculate balances.");
    $("#settlementList").innerHTML = payments.map(p => `<div class="payment-row"><div class="payment-person">${avatar(state.friends[p.from] || {name:"?"})}<span>${escapeHTML(friendName(p.from))}</span></div><div class="payment-arrow">→</div><div class="payment-person">${avatar(state.friends[p.to] || {name:"?"})}<span>${escapeHTML(friendName(p.to))}</span></div><strong>${money(p.amount)}</strong></div>`).join("") || emptyState("All square!", "There are no outstanding payments right now.");
  }

  async function addFriend() {
    const name = prompt("What is your friend's name?");
    if (!name || !name.trim()) return;
    const color = COLORS[friendEntries().length % COLORS.length];
    try { await db.collection("friends").add({name:name.trim().slice(0,40),color,createdAt:firebase.firestore.FieldValue.serverTimestamp()}); toast("Friend added to your circle!"); }
    catch(e) { toast(`Could not add friend: ${e.message}`); }
  }
  async function editFriend(id) {
    const friend = state.friends[id]; if (!friend) return;
    const name = prompt("Edit friend's name:", friend.name); if (name === null || !name.trim()) return;
    const color = prompt("Enter a color hex code (example #7567e8):", friend.color || COLORS[0]);
    if (color === null) return;
    const safeColor = /^#[0-9a-fA-F]{6}$/.test(color) ? color : friend.color || COLORS[0];
    try { await db.collection("friends").doc(id).update({name:name.trim().slice(0,40),color:safeColor}); toast("Friend updated."); }
    catch(e) { toast(`Could not update friend: ${e.message}`); }
  }

  function openExpenseModal(id = null) {
    if (!friendEntries().length) { toast("Add at least one friend before recording an expense."); navigate("friends"); return; }
    const form = $("#expenseForm"); form.reset();
    $("#expenseId").value = id || "";
    $("#modalTitle").textContent = id ? "Edit expense" : "Add an expense";
    $("#saveExpenseBtn").textContent = id ? "Save changes" : "Save expense";
    $("#expenseDate").value = dateISO();
    const friendOpts = friendEntries().map(f => `<option value="${f.id}">${escapeHTML(f.name)}</option>`).join("");
    $("#paidBy").innerHTML = friendOpts;
    if (id && state.expenses[id]) {
      const e = state.expenses[id];
      $("#expenseDescription").value = e.description || ""; $("#expenseAmount").value = e.amount || "";
      $("#expenseDate").value = e.date || dateISO(); $("#paidBy").value = e.paidBy || "";
      $("#expenseCategory").value = e.category || "Others"; $("#splitType").value = e.splitType || "equal";
    }
    renderParticipants(id);
    $("#modalBackdrop").classList.add("open"); $("#modalBackdrop").setAttribute("aria-hidden","false");
  }
  function renderParticipants(editId = $("#expenseId").value) {
    const type = $("#splitType").value, oldShares = editId && state.expenses[editId]?.shares || {};
    const friends = friendEntries();
    if (type === "equal") { $("#participantsArea").innerHTML = `<small class="helper-text">The expense will be split equally among all ${friends.length} friends.</small>`; return; }
    $("#participantsArea").innerHTML = `<div class="participant-heading">${type === "selected" ? "Include friends in this split" : "Enter each person's share (₹)"}</div>` + friends.map(f => {
      const checked = !editId || oldShares[f.id] !== undefined;
      return `<label class="participant-row">${avatar(f)}<span>${escapeHTML(f.name)}</span>${type === "selected" ? `<input type="checkbox" class="participant-check" value="${f.id}" ${checked ? "checked" : ""}>` : `<input type="number" class="custom-share" data-friend="${f.id}" min="0" step="0.01" value="${oldShares[f.id] ?? ""}" placeholder="0.00">`}</label>`;
    }).join("");
  }
  function closeModal() { $("#modalBackdrop").classList.remove("open"); $("#modalBackdrop").setAttribute("aria-hidden","true"); }
  async function saveExpense(event) {
    event.preventDefault();
    const id = $("#expenseId").value, amount = Number($("#expenseAmount").value);
    if (!(amount > 0) || !Number.isFinite(amount)) { toast("Enter a valid amount greater than zero."); return; }
    const splitType = $("#splitType").value, friends = friendEntries();
    let shares = {};
    if (splitType === "equal") {
      if (!friends.length) return;
      const each = Math.floor((amount / friends.length) * 100) / 100;
      friends.forEach((f,i) => shares[f.id] = i === friends.length - 1 ? round2(amount - each * (friends.length - 1)) : each);
    } else if (splitType === "selected") {
      const selected = $$(".participant-check:checked").map(el => el.value);
      if (!selected.length) { toast("Select at least one friend for the split."); return; }
      const each = Math.floor((amount / selected.length) * 100) / 100;
      selected.forEach((fid,i) => shares[fid] = i === selected.length - 1 ? round2(amount - each * (selected.length - 1)) : each);
    } else {
      $$(".custom-share").forEach(el => { const v = Number(el.value); if (v > 0) shares[el.dataset.friend] = round2(v); });
      const sum = round2(Object.values(shares).reduce((s,v)=>s+v,0));
      if (Math.abs(sum - amount) > 0.01) { toast(`Custom shares total ${money(sum)}; they must equal ${money(amount)}.`); return; }
      if (!Object.keys(shares).length) { toast("Enter at least one person's share."); return; }
    }
    const payload = { description:$("#expenseDescription").value.trim(), amount:round2(amount), paidBy:$("#paidBy").value, date:$("#expenseDate").value, category:$("#expenseCategory").value, splitType, shares, updatedAt:Date.now() };
    if (!payload.description || !payload.date || !payload.paidBy) { toast("Complete all required fields."); return; }
    try {
      if (id) await db.collection("expenses").doc(id).update(payload);
      else { payload.createdAt = firebase.firestore.FieldValue.serverTimestamp(); await db.collection("expenses").add(payload); }
      closeModal(); toast(id ? "Expense updated." : "Expense added to the group!");
    } catch(e) { toast(`Could not save expense: ${e.message}`); }
  }
  async function deleteExpense(id) {
    if (!confirm("Delete this expense? This will recalculate everyone's balances.")) return;
    try { await db.collection("expenses").doc(id).delete(); toast("Expense deleted."); }
    catch(e) { toast(`Could not delete expense: ${e.message}`); }
  }
  function round2(n) { return Math.round((n + Number.EPSILON) * 100) / 100; }

  function exportCSV() {
    const rows = [["Date","Description","Category","Paid by","Amount (INR)","Split type","Shares"]];
    expenseEntries().forEach(e => rows.push([e.date,e.description,e.category,friendName(e.paidBy),e.amount,e.splitType,Object.entries(e.shares || {}).map(([id,v])=>`${friendName(id)}: ${v}`).join("; ")]));
    const csv = rows.map(row => row.map(v => `"${String(v ?? "").replace(/"/g,'""')}"`).join(",")).join("\r\n");
    const blob = new Blob([csv],{type:"text/csv;charset=utf-8;"}), url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url; a.download = `circlesplit-expenses-${dateISO()}.csv`; a.click(); URL.revokeObjectURL(url);
  }

  function navigate(view) {
    $$(".view").forEach(v => v.classList.toggle("active",v.id === `view-${view}`));
    $$(".nav-link").forEach(b => b.classList.toggle("active",b.dataset.view === view));
    const titles = {dashboard:"Good times, split fairly.",friends:"Your circle, your people.",expenses:"Every little expense.",analytics:"Spending, at a glance.",settlements:"Let’s make it even."};
    $("#pageTitle").textContent = titles[view] || titles.dashboard;
    $("#sidebar").classList.remove("mobile-open");
    if (view === "analytics") renderAnalytics();
  }

  function bindEvents() {
    $$(".nav-link").forEach(b => b.addEventListener("click",()=>navigate(b.dataset.view)));
    $$("[data-go]").forEach(b => b.addEventListener("click",()=>navigate(b.dataset.go)));
    $("#mobileMenu").addEventListener("click",()=>$("#sidebar").classList.toggle("mobile-open"));
    $("#quickAddBtn").addEventListener("click",()=>openExpenseModal());
    $("#addExpenseBtn").addEventListener("click",()=>openExpenseModal());
    $("#addFriendBtn").addEventListener("click",addFriend);
    $("#closeModal").addEventListener("click",closeModal); $("#cancelModal").addEventListener("click",closeModal);
    $("#modalBackdrop").addEventListener("click",e=>{if(e.target.id==="modalBackdrop")closeModal();});
    $("#expenseForm").addEventListener("submit",saveExpense);
    $("#splitType").addEventListener("change",()=>renderParticipants());
    ["expenseSearch","friendFilter","categoryFilter"].forEach(id=>$("#"+id).addEventListener(id==="expenseSearch"?"input":"change",renderExpenses));
    $("#exportCsvBtn").addEventListener("click",exportCSV);
    $("#dashboardPeriod").addEventListener("change",renderDashboard);
    $("#periodTabs").addEventListener("click",e=>{const b=e.target.closest("[data-period]");if(!b)return;state.period=b.dataset.period;$$("[data-period]").forEach(x=>x.classList.toggle("selected",x===b));renderAnalytics();});
    $("#todayLabel").textContent = new Date().toLocaleDateString("en-IN",{weekday:"long",day:"numeric",month:"long"}).toUpperCase();
  }

  bindEvents();
  initFirebase();
  window.addEventListener("beforeunload", () => {
    if (unsubscribeFriends) unsubscribeFriends();
    if (unsubscribeExpenses) unsubscribeExpenses();
  });
})();