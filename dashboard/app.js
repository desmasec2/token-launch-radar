"use strict";
/* Token Launch Radar v2 — static dashboard. Data: window.RADAR_DATA (data.js). */
const D = window.RADAR_DATA || { meta: {}, validation: {}, board: [], universe: [] };
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const isNum = (v) => typeof v === "number" && isFinite(v);

function money(v) {
  if (!isNum(v)) return "—";
  const a = Math.abs(v), sign = v < 0 ? "-" : "";
  if (a >= 1e9) return sign + "$" + trim(a / 1e9) + "B";
  if (a >= 1e6) return sign + "$" + trim(a / 1e6) + "M";
  if (a >= 1e3) return sign + "$" + trim(a / 1e3) + "k";
  return sign + "$" + a.toFixed(a < 10 ? 2 : 0);
}
function trim(x) { return x >= 100 ? x.toFixed(0) : x >= 10 ? x.toFixed(1).replace(/\.0$/, "") : x.toFixed(2).replace(/0$/, "").replace(/\.$/, ""); }
function pct(v, digits) { return isNum(v) ? (v * 100).toFixed(digits == null ? 1 : digits) + "%" : "—"; }
function signedPct(v) {
  if (!isNum(v)) return '<span class="muted">—</span>';
  const cls = v > 0 ? "pos" : v < 0 ? "neg" : "muted";
  return '<span class="' + cls + '">' + (v > 0 ? "+" : "") + v.toFixed(1) + "%</span>";
}
function dex(v) { return isNum(v) ? v.toFixed(3) + " dex" : "—"; }
function fold(v) { return isNum(v) ? v.toFixed(2) + "×" : "—"; }
function num(v, d) { return isNum(v) ? v.toLocaleString("en-US", { maximumFractionDigits: d == null ? 0 : d }) : "—"; }
function verdictBadge(v) {
  const s = String(v || "—"), low = s.toLowerCase();
  let cls = "badge";
  if (/strong|farm|go\b|positive|attractive|worth/.test(low) && !/no|not|skip|avoid|negative/.test(low)) cls += " good";
  else if (/skip|avoid|no\b|negative|poor|weak/.test(low)) cls += " bad";
  else if (/watch|maybe|marginal|borderline|caution/.test(low)) cls += " warn";
  return '<span class="' + cls + '">' + esc(s) + "</span>";
}
const STATUS_LABEL = { ranked: "Ranked", screened: "Screened out",
  "token-usable": "Has usable token", "token-recorded": "Token recorded, unusable" };
function statusBadge(s) {
  const cls = s === "ranked" ? "badge teal" : s === "screened" ? "badge warn" : "badge";
  return '<span class="' + cls + '">' + esc(STATUS_LABEL[s] || s || "—") + "</span>";
}

/* ---------- state from query/hash (screenshot-friendly) ---------- */
const params = new URLSearchParams(location.search || (location.hash || "").replace(/^#/, ""));
const state = {
  view: ["board", "detail", "validation", "coverage"].includes(params.get("view")) ? params.get("view") : "board",
  slug: params.get("slug") || "",
  q: params.get("q") || "",
  category: params.get("category") || "",
  verdict: params.get("verdict") || "",
  watch: params.get("watchlist") === "1",
  sortKey: "rank", sortDir: 1,
  covQ: params.get("covq") || "",
  covStatus: params.get("status") || "",
};
function syncUrl() {
  const p = new URLSearchParams();
  if (state.view !== "board") p.set("view", state.view);
  if (state.view === "detail" && state.slug) p.set("slug", state.slug);
  if (state.view === "board") {
    if (state.q) p.set("q", state.q);
    if (state.category) p.set("category", state.category);
    if (state.verdict) p.set("verdict", state.verdict);
    if (state.watch) p.set("watchlist", "1");
  }
  if (state.view === "coverage" && state.covStatus) p.set("status", state.covStatus);
  const qs = p.toString();
  history.replaceState(null, "", location.pathname + (qs ? "?" + qs : ""));
}
function show(view) {
  state.view = view;
  ["board", "detail", "validation", "coverage"].forEach((v) => { $("view-" + v).hidden = v !== view; });
  document.querySelectorAll("[data-nav]").forEach((b) =>
    b.setAttribute("aria-current", b.dataset.nav === view || (view === "detail" && b.dataset.nav === "board") ? "page" : "false"));
  syncUrl();
  window.scrollTo(0, 0);
}

/* ---------- header / honesty banner ---------- */
function renderMeta() {
  const m = D.meta || {}, model = m.model || {};
  $("meta-strip").innerHTML =
    "<span>Snapshot <b>" + esc(m.asOf || "—") + "</b></span>" +
    "<span>Source <b>" + esc(m.source || "—") + "</b></span>" +
    "<span><b>" + num(m.boardCount) + "</b> ranked of <b>" + num(m.total) + "</b> protocols</span>" +
    "<span>Watchlist <b>" + num(m.watchlistCount) + "</b></span>" +
    "<span>TVL floor <b>" + money(m.floorUsd) + "</b></span>" +
    '<span class="formula">log₁₀(mcap) = ' + esc(model.intercept) + " + " + esc(model.slope) +
      " · (log₁₀ TVL − 8), trained on " + num(model.trainCount) + " token protocols</span>";
  const models = (D.validation || {}).models || [];
  const v2 = models.find((x) => /v2|huber|curve/i.test(x.key + " " + x.label)) || models[models.length - 1] || {};
  $("honesty").innerHTML =
    '<div class="big">Typical error ' + fold(v2.fold) + "</div>" +
    "<p>Held-out validation: the v2 size curve beats the v1 baseline, but a typical implied value is still off by about " +
    fold(v2.fold) + " (median " + dex(v2.medianDex) + ", Spearman " + (isNum(v2.spearman) ? v2.spearman.toFixed(3) : "—") +
    "). Treat ranks as a shortlist, not a price. Peer token share is descriptive context, <b>not</b> a launch probability. " +
    '<a href="?view=validation" data-go="validation">See validation →</a></p>';
  $("foot").innerHTML =
    "<span>Static snapshot dashboard — no live data. Implied values are model estimates, not market prices or investment advice.</span>" +
    "<span>" + num(m.total) + " protocols · as of " + esc(m.asOf || "—") + "</span>";
}

/* ---------- board ---------- */
function fillFilters() {
  const cats = [...new Set(D.board.map((r) => r.category).filter(Boolean))].sort();
  $("f-category").innerHTML = '<option value="">All categories</option>' +
    cats.map((c) => '<option value="' + esc(c) + '">' + esc(c) + "</option>").join("");
  const verdicts = [...new Set(D.board.map((r) => r.farm && r.farm.verdict).filter(Boolean))].sort();
  $("f-verdict").innerHTML = '<option value="">All verdicts</option>' +
    verdicts.map((v) => '<option value="' + esc(v) + '">' + esc(v) + "</option>").join("");
  $("q").value = state.q; $("f-category").value = state.category;
  $("f-verdict").value = state.verdict; $("f-watch").checked = state.watch;
}
function sortVal(r, key) {
  if (key === "netPerHour") return r.farm && isNum(r.farm.netPerHour) ? r.farm.netPerHour : -Infinity;
  return isNum(r[key]) ? r[key] : -Infinity;
}
function renderBoard() {
  const q = state.q.trim().toLowerCase();
  let rows = D.board.filter((r) => {
    if (state.category && r.category !== state.category) return false;
    if (state.verdict && (!r.farm || r.farm.verdict !== state.verdict)) return false;
    if (state.watch && !r.watchlist) return false;
    if (q) {
      const hay = [r.name, r.slug, r.category, (r.chains || []).join(" ")].join(" ").toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  rows.sort((a, b) => (sortVal(a, state.sortKey) - sortVal(b, state.sortKey)) * state.sortDir || a.rank - b.rank);
  document.querySelectorAll("[data-sort]").forEach((b) => {
    const active = b.dataset.sort === state.sortKey;
    b.innerHTML = esc(b.textContent.replace(/[▲▼]/g, "").trim()) +
      (active ? ' <span class="arrow">' + (state.sortDir === 1 ? "▲" : "▼") + "</span>" : "");
  });
  $("board-count").textContent = rows.length + " of " + D.board.length + " protocols";
  $("board-body").innerHTML = rows.length ? rows.map((r) =>
    '<tr class="clickable" data-slug="' + esc(r.slug) + '" tabindex="0" title="Open detail">' +
    '<td class="rank">' + num(r.rank) + "</td>" +
    '<td class="proto">' + esc(r.name) + (r.watchlist ? ' <span class="watch-star" title="Watchlist">★</span>' : "") +
      '<span class="slug">' + esc(r.slug) + "</span>" +
      ((r.chains || []).length ? '<span class="chains">' + esc(r.chains.slice(0, 3).join(" · ")) +
        (r.chains.length > 3 ? " +" + (r.chains.length - 3) : "") + "</span>" : "") + "</td>" +
    "<td>" + esc(r.category || "—") + "</td>" +
    '<td class="num">' + money(r.tvl) + "</td>" +
    '<td class="num">' + signedPct(r.change7d) + "</td>" +
    '<td class="num"><b>' + money(r.value) + "</b></td>" +
    '<td class="num">' + (isNum(r.multiple) ? r.multiple.toFixed(2) + "×" : "—") + "</td>" +
    '<td class="num">' + pct(r.peerShare, 0) + "</td>" +
    '<td class="num">' + (r.farm && isNum(r.farm.netPerHour)
        ? '<span class="' + (r.farm.netPerHour >= 0 ? "pos" : "neg") + '">' + money(r.farm.netPerHour) + "/h</span>" : "—") + "</td>" +
    "<td>" + verdictBadge(r.farm && r.farm.verdict) + "</td></tr>"
  ).join("") : '<tr><td colspan="10" class="empty">No protocols match these filters.</td></tr>';
  syncUrl();
}

/* ---------- detail ---------- */
const ASSUMPTIONS = "Scenario assumptions: $10k stake, 12-week campaign, 5% community allocation, " +
  "rewards pro-rata to TVL share. Gross scenario <b>before</b> launch probability, dilution, lockups, " +
  "and price movement — it answers “if a token launches at the implied value, what would farming pay?”, not “will it?”.";
function renderDetail(slug) {
  const r = D.board.find((x) => x.slug === slug);
  if (!r) {
    $("detail").innerHTML = '<div class="card section"><h2>Protocol not on the board</h2>' +
      '<p class="lede">“' + esc(slug) + '” is not among the ' + num(D.board.length) +
      ' ranked protocols. It may be screened out or already have a token — check Coverage.</p></div>';
    return;
  }
  const d = r.derivation || {}, f = r.farm || {}, m = D.meta || {}, model = m.model || {};
  const clampNote = r.clamped
    ? "Clamp applied: raw multiple sat outside the 0.01×–3× band, so the value was pulled to the band edge."
    : "No clamp: raw multiple already inside the 0.01×–3× band.";
  const peerW = isNum(r.peerShare) ? Math.min(100, r.peerShare * 100) : 0;
  const globW = isNum(r.globalPeerShare) ? Math.min(100, r.globalPeerShare * 100) : 0;
  $("detail").innerHTML =
    '<div class="card detail-head"><div>' +
      '<p class="eyebrow" style="color:var(--teal)">Rank #' + num(r.rank) + " of " + num(m.boardCount) +
        (r.watchlist ? " · ★ watchlist" : "") + "</p>" +
      "<h2>" + esc(r.name) + "</h2>" +
      '<p class="sub">' + esc(r.slug) + " · " + esc(r.category || "uncategorised") +
        ((r.chains || []).length ? " · " + esc(r.chains.join(", ")) : "") +
        (r.listedAt ? " · listed " + esc(r.listedAt) : "") +
        (isNum(r.ageYears) ? " · " + r.ageYears.toFixed(1) + " yrs old" : "") + "</p></div>" +
      '<div class="head-value"><div class="v">' + money(r.value) + "</div>" +
      '<div class="m">implied value · ' + (isNum(r.multiple) ? r.multiple.toFixed(2) + "× TVL" : "") +
      "<br>TVL " + money(r.tvl) + " · 7d " + (isNum(r.change7d) ? (r.change7d > 0 ? "+" : "") + r.change7d.toFixed(1) + "%" : "—") + "</div></div></div>" +

    '<div class="grid"><div class="card panel"><h3>How the value is derived</h3>' +
      '<div class="flow">' +
        step("TVL", money(r.tvl), "log₁₀ TVL − 8 = " + fmtLog(d.sizeLog)) + '<span class="arr">→</span>' +
        step("Size curve", money(r.rawValue), "log₁₀ = " + fmtLog(d.curveLog)) + '<span class="arr">→</span>' +
        step("Clamp 0.01–3×", r.clamped ? "applied" : "not needed", "log₁₀ = " + fmtLog(d.clampLog)) + '<span class="arr">→</span>' +
        step("Implied value", money(r.value), isNum(r.multiple) ? r.multiple.toFixed(2) + "× TVL" : "", true) +
      "</div>" +
      '<p class="note">Curve: log₁₀(mcap) = ' + esc(model.intercept) + " + " + esc(model.slope) +
        " · (log₁₀ TVL − 8), a Huber fit on " + num(model.trainCount) +
        " protocols with usable tokens. Bigger protocols carry <i>lower</i> mcap/TVL multiples (slope &lt; 1), " +
        "which is exactly what the v1 category-median model missed. " + clampNote + "</p></div>" +

    '<div class="card panel"><h3>Peer context — descriptive only</h3>' +
      barRow("Category peers", peerW, pct(r.peerShare, 0), "") +
      barRow("All protocols", globW, pct(r.globalPeerShare, 0), "global") +
      '<dl class="kv"><dt>Peers with a token</dt><dd>' + num(r.peerToken) + " of " + num(r.peerTotal) + "</dd>" +
      "<dt>Category</dt><dd>" + esc(r.category || "—") + "</dd></dl>" +
      '<div class="callout"><b>Not a launch probability.</b> This is the share of similar protocols that ' +
        "already have a token — context for how “normal” a launch would be here. No probability, AUC, or Brier " +
        "score is claimed for it, and it does not enter the valuation or the farm maths.</div></div></div>" +

    '<div class="grid"><div class="card panel"><h3>Farm verdict &amp; net cost</h3>' +
      "<p>" + verdictBadge(f.verdict) + (f.chain ? ' <span class="badge">' + esc(f.chain) + "</span>" : "") + "</p>" +
      '<dl class="kv" style="margin-top:12px">' +
      "<dt>Net per active hour</dt><dd>" + (isNum(f.netPerHour) ? money(f.netPerHour) + "/h" : "—") + "</dd>" +
      "<dt>Gross scenario reward</dt><dd>" + money(f.gross) + "</dd>" +
      "<dt>Estimated costs (gas, fees, time)</dt><dd>" + money(f.costs) + "</dd>" +
      "<dt>Active hours</dt><dd>" + (isNum(f.activeHours) ? f.activeHours.toFixed(1) + " h" : "—") + "</dd>" +
      "<dt>Break-even community allocation</dt><dd>" +
        (isNum(f.breakEvenAllocation) ? pct(f.breakEvenAllocation, 2) : "never at this size") + "</dd></dl>" +
      '<p class="note">Break-even allocation is the community share at which gross reward would just cover costs ' +
        "under the scenario below; compare it with the assumed 5%.</p></div>" +

    '<div class="card panel"><h3>Farm plan</h3>' +
      ((f.steps || []).length
        ? '<ol class="steps">' + f.steps.map((s) => "<li>" + esc(s) + "</li>").join("") + "</ol>"
        : '<p class="note">No farm steps recorded for this protocol.</p>') +
      "</div></div>" +

    '<div class="card assume"><b>Read this before farming.</b> ' + ASSUMPTIONS + "</div>";
  function step(k, v, dsc, final) {
    return '<div class="step' + (final ? " final" : "") + '"><div class="k">' + esc(k) +
      '</div><div class="val">' + esc(v) + '</div><div class="d">' + esc(dsc) + "</div></div>";
  }
  function fmtLog(v) { return isNum(v) ? v.toFixed(3) : "—"; }
  function barRow(label, w, txt, cls) {
    return '<div class="bar-row"><span>' + esc(label) + '</span><div class="bar-track">' +
      '<div class="bar-fill ' + cls + '" style="width:' + w.toFixed(1) + '%"></div></div>' +
      '<span class="pct">' + esc(txt) + "</span></div>";
  }
}
function openDetail(slug) { state.slug = slug; renderDetail(slug); show("detail"); }

/* ---------- validation ---------- */
function renderValidation() {
  const v = D.validation || {}, models = v.models || [], p = v.paired || {};
  const v2 = models.find((x) => /v2|huber|curve/i.test(x.key + " " + x.label)) || models[models.length - 1] || {};
  const best = (key, lower) => models.reduce((acc, x) =>
    isNum(x[key]) && (acc === null || (lower ? x[key] < acc : x[key] > acc)) ? x[key] : acc, null);
  const cell = (x, key, fmt, lower) =>
    '<td class="num' + (isNum(x[key]) && x[key] === best(key, lower) ? " best" : "") + '">' + fmt(x[key]) + "</td>";
  $("validation").innerHTML =
    '<div class="stat-row">' +
      stat("Typical error (v2)", fold(v2.fold), "Median held-out miss, as a multiple of true mcap", true) +
      stat("Median error", dex(v2.medianDex), "In log₁₀ terms; 0.301 dex = 2×") +
      stat("Rank correlation", isNum(v2.spearman) ? v2.spearman.toFixed(3) : "—", "Spearman, held-out — ordering is useful, not precise") +
      stat("Within 2×", pct(v2.within2, 0), "Share of held-out protocols predicted within a factor of two") +
    "</div>" +
    '<div class="card section"><h2>Held-out model comparison</h2>' +
      '<p class="lede">Models were scored on token protocols they were not fitted on. The v2 Huber size curve ' +
      "replaces v1's category-median multiple, which systematically overvalued large protocols and undervalued " +
      "small ones. v2 wins — but “wins” still leaves a typical " + fold(v2.fold) + " error, so implied values " +
      "are shortlist-grade estimates, never prices.</p>" +
      '<div class="scroll"><table class="models"><thead><tr><th>Model</th>' +
      '<th class="num">Median error</th><th class="num">Typical fold</th><th class="num">RMSE (dex)</th>' +
      '<th class="num">Within 2×</th><th class="num">Spearman</th></tr></thead><tbody>' +
      models.map((x) => "<tr><td><b>" + esc(x.label || x.key) + "</b></td>" +
        cell(x, "medianDex", dex, true) + cell(x, "fold", fold, true) +
        cell(x, "rmse", (n) => isNum(n) ? n.toFixed(3) : "—", true) +
        cell(x, "within2", (n) => pct(n, 0), false) +
        cell(x, "spearman", (n) => isNum(n) ? n.toFixed(3) : "—", false) + "</tr>").join("") +
      "</tbody></table></div></div>" +
    '<div class="card section"><h2>Paired comparison (same protocols, both models)</h2>' +
      '<dl class="kv">' +
      "<dt>Median paired error reduction (dex, positive favours v2)</dt><dd>" + (isNum(p.medianDiff) ? p.medianDiff.toFixed(3) : "—") + "</dd>" +
      "<dt>95% confidence interval</dt><dd>" + (isNum(p.ciLow) && isNum(p.ciHigh)
          ? "[" + p.ciLow.toFixed(3) + ", " + p.ciHigh.toFixed(3) + "]" : "—") + "</dd>" +
      "<dt>Share of protocols where v2 is closer</dt><dd>" + pct(p.winShare, 0) + "</dd></dl>" +
      '<p class="note" style="color:var(--ink2);font-size:13px;margin-top:10px">Pairing on the same held-out ' +
      "protocols removes protocol-mix effects; the interval shows the improvement is not a coin flip, " +
      "while its width shows how much room remains.</p></div>" +
    '<div class="card section"><h2>Caveats — read before trusting a rank</h2><ul class="caveats">' +
      (v.caveats || []).map((c) => "<li>" + esc(c) + "</li>").join("") +
      "<li>Peer token share is descriptive context only. It is <b>not</b> a launch probability and carries no AUC/Brier claim.</li>" +
      "<li>Farm net/hour assumes a launch at the implied value under the stated scenario; it is before launch probability and dilution.</li>" +
      "</ul></div>";
  function stat(k, val, d, hero) {
    return '<div class="card stat' + (hero ? " hero" : "") + '"><div class="k">' + esc(k) +
      '</div><div class="v">' + esc(val) + '</div><div class="d">' + esc(d) + "</div></div>";
  }
}

/* ---------- coverage ---------- */
function renderCoverageSummary() {
  const m = D.meta || {}, c = m.coverage || {};
  const card = (k, val, d) => '<div class="card stat"><div class="k">' + esc(k) + '</div><div class="v">' +
    num(val) + '</div><div class="d">' + esc(d) + "</div></div>";
  $("coverage-summary").innerHTML =
    '<div class="card section" style="margin-bottom:14px"><h2>Full universe: ' + num(m.total) + " protocols</h2>" +
    '<p class="lede">Every protocol in the ' + esc(m.asOf || "") + " snapshot is accounted for below — ranked, " +
    "screened out with a reason, or already tokenised. Nothing is silently dropped: " +
    num(c.ranked) + " ranked + " + num(c.screened) + " screened + " + num(c.tokenUsable) +
    " with a usable token + " + num(c.tokenNoUsable) + " with a recorded-but-unusable token = " + num(m.total) + ".</p></div>" +
    '<div class="cov-grid">' +
    card("Ranked (board)", c.ranked, "Pre-token, passed the screen") +
    card("Screened out", c.screened, "Pre-token, failed the screen — reason per row") +
    card("Usable token", c.tokenUsable, "Already tokenised; used to fit the curve") +
    card("Token recorded, unusable", c.tokenNoUsable, "Of " + num(c.tokenRecorded) + " recorded tokens; no usable mcap") +
    card("No token", c.noToken, "Ranked + screened") +
    card("Watchlist", m.watchlistCount, "Hand-picked, all on the board") +
    "</div>";
}
function renderCoverage() {
  const q = state.covQ.trim().toLowerCase();
  const rows = D.universe.filter((r) => {
    if (state.covStatus && r.status !== state.covStatus) return false;
    if (q && ![r.name, r.slug, r.category, r.reason].join(" ").toLowerCase().includes(q)) return false;
    return true;
  });
  $("cov-count").textContent = rows.length + " of " + D.universe.length + " protocols";
  $("cov-body").innerHTML = rows.length ? rows.map((r) =>
    "<tr" + (r.status === "ranked" ? ' class="clickable" data-slug="' + esc(r.slug) + '" tabindex="0"' : "") + ">" +
    '<td class="proto">' + esc(r.name) + (r.watchlist ? ' <span class="watch-star">★</span>' : "") +
      '<span class="slug">' + esc(r.slug) + "</span></td>" +
    "<td>" + esc(r.category || "—") + "</td>" +
    '<td class="num">' + money(r.tvl) + "</td>" +
    "<td>" + statusBadge(r.status) + "</td>" +
    '<td class="reason">' + esc(r.reason || "—") + "</td></tr>"
  ).join("") : '<tr><td colspan="5" class="empty">No protocols match.</td></tr>';
  syncUrl();
}

/* ---------- wiring ---------- */
function init() {
  renderMeta();
  fillFilters();
  renderBoard();
  renderValidation();
  renderCoverageSummary();
  $("cov-q").value = state.covQ;
  $("cov-status").value = state.covStatus;
  renderCoverage();
  if (state.view === "detail") renderDetail(state.slug);
  show(state.view);

  document.querySelectorAll("[data-nav]").forEach((b) =>
    b.addEventListener("click", () => show(b.dataset.nav)));
  document.addEventListener("click", (e) => {
    const go = e.target.closest("[data-go]");
    if (go) { e.preventDefault(); show(go.dataset.go); return; }
    const tr = e.target.closest("tr[data-slug]");
    if (tr) openDetail(tr.dataset.slug);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.matches && e.target.matches("tr[data-slug]")) openDetail(e.target.dataset.slug);
  });
  $("back-btn").addEventListener("click", () => show("board"));
  $("q").addEventListener("input", (e) => { state.q = e.target.value; renderBoard(); });
  $("f-category").addEventListener("change", (e) => { state.category = e.target.value; renderBoard(); });
  $("f-verdict").addEventListener("change", (e) => { state.verdict = e.target.value; renderBoard(); });
  $("f-watch").addEventListener("change", (e) => { state.watch = e.target.checked; renderBoard(); });
  document.querySelectorAll("[data-sort]").forEach((b) => b.addEventListener("click", () => {
    const key = b.dataset.sort;
    if (state.sortKey === key) state.sortDir *= -1;
    else { state.sortKey = key; state.sortDir = key === "rank" ? 1 : -1; }
    renderBoard();
  }));
  $("cov-q").addEventListener("input", (e) => { state.covQ = e.target.value; renderCoverage(); });
  $("cov-status").addEventListener("change", (e) => { state.covStatus = e.target.value; renderCoverage(); });
}
document.addEventListener("DOMContentLoaded", init);
