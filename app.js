const STORAGE_KEY = 'clicksby_pp_studio_v1';
const $ = (id) => document.getElementById(id);

const DEFAULT_STATE = {
  bookings: [],
  expenses: [],
  deletedBookings: [],
  deletedExpenses: [],
  settings: {
    homeCity: '',
    halfDayRate: 6000,
    fullDayRate: 12000,
    soundEnabled: true
  }
};

let state = loadState();
let viewMonthDate = new Date();
let selectedCalDate = todayISO();
let activeRecordFilter = 'all';
let currentInvoiceBookingId = null;
let pendingReminderBookingId = null;
let deferredInstallPrompt = null;
let packageManuallyEdited = false;
let cloudSyncHook = null;

function loadState() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    return {
      bookings: Array.isArray(raw.bookings) ? raw.bookings : [],
      expenses: Array.isArray(raw.expenses) ? raw.expenses : [],
      deletedBookings: Array.isArray(raw.deletedBookings) ? raw.deletedBookings.map(String) : [],
      deletedExpenses: Array.isArray(raw.deletedExpenses) ? raw.deletedExpenses.map(String) : [],
      settings: {
        homeCity: raw.settings?.homeCity || '',
        halfDayRate: Number(raw.settings?.halfDayRate) || 6000,
        fullDayRate: Number(raw.settings?.fullDayRate) || 12000,
        soundEnabled: raw.settings?.soundEnabled !== false
      }
    };
  } catch {
    return JSON.parse(JSON.stringify(DEFAULT_STATE));
  }
}

function saveState(skipCloud) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  renderAll();
  if (!skipCloud && typeof cloudSyncHook === 'function') {
    cloudSyncHook();
  }
}

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function addDaysISO(baseIso, offset) {
  const d = new Date(`${baseIso}T12:00:00`);
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function fmtDate(iso) {
  if (!iso) return '—';
  return new Date(`${iso}T12:00:00`).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
}

function inr(num) {
  return '₹' + Number(num || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 });
}

function esc(val) {
  return String(val ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[ch]));
}

function daysUntil(iso) {
  if (!iso) return 99999;
  const a = new Date(`${iso}T12:00:00`);
  const b = new Date(`${todayISO()}T12:00:00`);
  return Math.round((a - b) / 86400000);
}

function countdownChipText(iso) {
  const n = daysUntil(iso);
  if (n === 0) return '✦ TODAY';
  if (n === 1) return '✦ TOMORROW';
  if (n > 1) return `✦ IN ${n} DAYS`;
  return 'PAST';
}

function dateRangeList(startIso, endIso) {
  if (!startIso || !endIso || endIso < startIso) return [];
  const out = [];
  const cur = new Date(`${startIso}T12:00:00`);
  const end = new Date(`${endIso}T12:00:00`);
  while (cur <= end && out.length < 60) {
    out.push(`${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, '0')}-${String(cur.getDate()).padStart(2, '0')}`);
    cur.setDate(cur.getDate() + 1);
  }
  return out;
}

/* ==================== PHOTOGRAPHY SHUTTER SOUND & ANIMATIONS ==================== */
function playShutterSound() {
  if (!state.settings.soundEnabled) return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const clickBurst = (startOffset, freq, dur) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + startOffset);
      osc.frequency.exponentialRampToValueAtTime(90, now + startOffset + dur);
      gain.gain.setValueAtTime(0.16, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + dur);
    };

    clickBurst(0, 1200, 0.045);
    clickBurst(0.065, 860, 0.05);
    setTimeout(() => ctx.close().catch(() => {}), 260);
  } catch {
    // Audio playback optional if blocked
  }
}

let exposureCount = 1;

function triggerShutterCurtain() {
  const curtain = $('shutterCurtain');
  if (!curtain) return;
  curtain.classList.remove('snap');
  void curtain.offsetWidth;
  curtain.classList.add('snap');
  clearTimeout(window.__curtainTimer);
  window.__curtainTimer = setTimeout(() => curtain.classList.remove('snap'), 380);
}

function triggerCameraShutter(message) {
  const cam = $('heroCamBtn');
  const flash = $('shutterFlashOverlay');
  const polaroid = $('camPolaroidPop');
  if (cam) {
    cam.classList.remove('snapping');
    void cam.offsetWidth;
    cam.classList.add('snapping');
    setTimeout(() => cam.classList.remove('snapping'), 300);
  }
  if (polaroid) {
    polaroid.classList.remove('show');
    void polaroid.offsetWidth;
    polaroid.classList.add('show');
    clearTimeout(window.__polaroidTimer);
    window.__polaroidTimer = setTimeout(() => polaroid.classList.remove('show'), 1400);
  }
  if (flash) {
    flash.classList.remove('flash');
    void flash.offsetWidth;
    flash.classList.add('flash');
  }
  triggerShutterCurtain();
  exposureCount = exposureCount >= 36 ? 1 : exposureCount + 1;
  if ($('vfExpCounter')) {
    $('vfExpCounter').textContent = `EXP ${String(exposureCount).padStart(2, '0')}/36`;
  }
  playShutterSound();
  if (message) showToast(message);
}

function replayApertureIntro() {
  const splash = $('splashScreen');
  if (!splash) return;
  const clone = splash.cloneNode(true);
  clone.classList.remove('hide');
  splash.parentNode.replaceChild(clone, splash);
  const dismiss = () => {
    if (!clone.classList.contains('hide')) clone.classList.add('hide');
  };
  clone.querySelector('#splashSkipBtn')?.addEventListener('click', () => {
    playShutterSound();
    dismiss();
  });
  playShutterSound();
  setTimeout(dismiss, 2200);
}

function initBokehCanvas() {
  const canvas = $('bokehCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let w = window.innerWidth;
  let h = window.innerHeight;
  let orbs = [];

  const createOrb = () => ({
    x: Math.random() * w,
    y: Math.random() * h,
    r: Math.random() * 24 + 10,
    vx: (Math.random() - 0.5) * 0.25,
    vy: -(Math.random() * 0.26 + 0.08),
    a: Math.random() * 0.14 + 0.04,
    phase: Math.random() * Math.PI * 2
  });

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const count = Math.min(24, Math.max(12, Math.floor(w / 42)));
    orbs = Array.from({ length: count }, createOrb);
  }

  function frame() {
    ctx.clearRect(0, 0, w, h);
    for (const orb of orbs) {
      if (!reduced) {
        orb.x += orb.vx;
        orb.y += orb.vy;
        orb.phase += 0.02;
        if (orb.y < -40) {
          orb.y = h + 40;
          orb.x = Math.random() * w;
        }
      }
      const alpha = orb.a * (0.7 + 0.3 * Math.sin(orb.phase));
      const grad = ctx.createRadialGradient(orb.x, orb.y, orb.r * 0.15, orb.x, orb.y, orb.r);
      grad.addColorStop(0, `rgba(246, 224, 170, ${alpha * 0.35})`);
      grad.addColorStop(0.72, `rgba(207, 169, 99, ${alpha * 0.55})`);
      grad.addColorStop(0.9, `rgba(246, 224, 170, ${alpha * 0.85})`);
      grad.addColorStop(1, 'rgba(207, 169, 99, 0)');
      ctx.beginPath();
      ctx.arc(orb.x, orb.y, orb.r, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();
    }
    if (!reduced) requestAnimationFrame(frame);
  }

  resize();
  window.addEventListener('resize', resize, { passive: true });
  frame();
}

/* ==================== NAVIGATION & MODALS ==================== */
let currentActiveTab = 'home';

function openTab(tabName) {
  if (tabName !== currentActiveTab) {
    triggerShutterCurtain();
    currentActiveTab = tabName;
  }
  document.querySelectorAll('.view').forEach((v) => {
    v.classList.toggle('active', v.id === `view-${tabName}`);
  });
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    const active = btn.dataset.tab === tabName;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  if (tabName === 'calendar') renderCalendar();
  if (tabName === 'travel') populateExpenseBookingOptions();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function startNewBooking(prefillDate) {
  resetBookingForm(prefillDate);
  openTab('add');
}

function openModal(id) {
  const el = $(id);
  if (!el) return;
  el.classList.add('show');
  el.setAttribute('aria-hidden', 'false');
}

function closeModal(id) {
  const el = $(id);
  if (!el) return;
  el.classList.remove('show');
  el.setAttribute('aria-hidden', 'true');
}

function showToast(msg) {
  const el = $('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(window.__toastTimer);
  window.__toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
}

/* ==================== BOOKING HELPERS ==================== */
function getBookingPaid(b) {
  if (Array.isArray(b.payments) && b.payments.length) {
    return b.payments.reduce((sum, p) => sum + Number(p.amount || 0), 0);
  }
  return Number(b.advancePaid || 0);
}

function getBookingBalance(b) {
  return Math.max(0, Number(b.packagePrice || 0) - getBookingPaid(b));
}

function getBookingLinkedExpenses(bookingId) {
  return state.expenses
    .filter((e) => String(e.bookingId) === String(bookingId))
    .reduce((sum, e) => sum + Number(e.amount || 0), 0);
}

function isBookingCompleted(b) {
  const end = b.endDate || b.startDate;
  return b.status === 'Completed' || (end && end < todayISO());
}

/* ==================== RENDER CARDS ==================== */
function renderBookingCard(b) {
  const total = Number(b.packagePrice || 0);
  const paid = getBookingPaid(b);
  const due = Math.max(0, total - paid);
  const linkedExp = getBookingLinkedExpenses(b.id);
  const completed = isBookingCompleted(b);
  const statusLabel = completed ? 'Completed' : (b.status || 'Confirmed');
  const days = daysUntil(b.startDate);
  const isSoon = !completed && days >= 0 && days <= 7;
  const routeFrom = b.travelFrom || state.settings.homeCity || 'Home';
  const routeTo = b.location || 'Venue TBD';
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(routeTo)}`;

  return `
    <article class="card shoot-card ${isSoon ? 'soon' : ''}">
      <div class="shoot-card-top">
        <div>
          <h4>${esc(b.client)}</h4>
          <div class="shoot-meta">${esc(b.shootType || 'Shoot')}${b.workRole ? ' · ' + esc(b.workRole) : ''}</div>
        </div>
        <div class="badge-stack">
          <span class="status-pill ${completed ? 'completed' : ''}">${esc(statusLabel)}</span>
          ${isSoon ? `<span class="countdown-chip">${countdownChipText(b.startDate)}</span>` : ''}
        </div>
      </div>

      <div class="date-banner">
        <span>📅 <strong>${fmtDate(b.startDate)}</strong>${b.endDate && b.endDate !== b.startDate ? ` → <strong>${fmtDate(b.endDate)}</strong>` : ''}</span>
        <span>${b.departureTime ? '⏰ ' + esc(b.departureTime) : ''}</span>
      </div>

      <div class="route-box">
        <div class="route-line">
          <span class="route-path">🚗 ${esc(routeFrom)} → ${esc(routeTo)}</span>
          ${b.location ? `<a class="maps-link" href="${mapsUrl}" target="_blank" rel="noopener">Open Maps ↗</a>` : ''}
        </div>
        <div class="route-sub">
          Mode: ${esc(b.travelMode || 'Car')} · Travel Paid By: ${esc(b.travelPaidBy || 'Client Extra')}
          ${Number(b.travelCost) > 0 ? ` · Est. Travel ${inr(b.travelCost)}` : ''}
          ${b.stayInfo ? `<br>🏨 Stay: ${esc(b.stayInfo)}` : ''}
        </div>
      </div>

      <div class="money-strip">
        <div class="money-cell">
          <small>TOTAL DEAL</small>
          <b>${inr(total)}</b>
        </div>
        <div class="money-cell paid">
          <small>RECEIVED</small>
          <b>${inr(paid)}</b>
        </div>
        <div class="money-cell due">
          <small>BALANCE DUE</small>
          <b>${due === 0 ? '₹0 ✓' : inr(due)}</b>
        </div>
      </div>

      ${linkedExp > 0 ? `<div class="muted" style="margin-top:8px">Shoot Expenses Logged: <b style="color:var(--red)">${inr(linkedExp)}</b> · Shoot Net: <b style="color:var(--gold2)">${inr(paid - linkedExp)}</b></div>` : ''}
      ${b.notes ? `<p class="muted" style="margin:8px 0 0">${esc(b.notes)}</p>` : ''}

      <div class="card-actions">
        <button class="action-mini pay" type="button" onclick="openPaymentModal('${esc(b.id)}')">＋ Payment</button>
        <button class="action-mini" type="button" onclick="openInvoiceModal('${esc(b.id)}')">Invoice / WA</button>
        <button class="action-mini" type="button" onclick="editBooking('${esc(b.id)}')">Edit</button>
        <button class="action-mini danger" type="button" onclick="deleteBooking('${esc(b.id)}')">Delete</button>
      </div>
    </article>
  `;
}

function renderExpenseCard(e) {
  const linkedBooking = state.bookings.find((b) => String(b.id) === String(e.bookingId));
  const routeText = (e.from || e.to) ? `${e.from || '—'} → ${e.to || '—'}` : '';
  return `
    <article class="card expense-card">
      <div class="expense-top">
        <div>
          <h4 style="margin:0;font-size:15px">${esc(e.title)}</h4>
          <div class="muted" style="margin-top:3px">
            📅 ${fmtDate(e.date)} · ${esc(e.category)} · ${esc(e.mode || 'UPI')}
          </div>
        </div>
        <div class="expense-amt">− ${inr(e.amount)}</div>
      </div>
      <div class="muted" style="margin-top:7px">
        ${routeText ? `🛣 Route: <b style="color:#d6eef8">${esc(routeText)}</b> · ` : ''}
        Paid By: <b>${esc(e.paidBy || 'Me')}</b>
        ${linkedBooking ? ` · Shoot: <b style="color:var(--gold2)">${esc(linkedBooking.client)}</b>` : ' · General Freelance'}
      </div>
      ${e.note ? `<p class="muted" style="margin:6px 0 0">${esc(e.note)}</p>` : ''}
      <div class="card-actions">
        <button class="action-mini" type="button" onclick="editExpense('${esc(e.id)}')">Edit</button>
        <button class="action-mini danger" type="button" onclick="deleteExpense('${esc(e.id)}')">Delete</button>
      </div>
    </article>
  `;
}

/* ==================== RENDER ALL SECTIONS ==================== */
function renderAll() {
  const today = todayISO();
  const currentMonth = today.slice(0, 7);

  $('todayBadge').textContent = new Date().toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short'
  }).toUpperCase();

  // Demo banner visibility
  $('demoBanner').style.display = (state.bookings.length === 0 && state.expenses.length === 0) ? 'flex' : 'none';

  // Financial aggregations
  let totalDeal = 0;
  let totalReceived = 0;
  let totalPending = 0;
  let dueShootsCount = 0;

  state.bookings.forEach((b) => {
    const deal = Number(b.packagePrice || 0);
    const paid = getBookingPaid(b);
    const due = Math.max(0, deal - paid);
    totalDeal += deal;
    totalReceived += paid;
    totalPending += due;
    if (due > 0) dueShootsCount += 1;
  });

  const myExpenses = state.expenses
    .filter((e) => e.paidBy !== 'Client')
    .reduce((sum, e) => sum + Number(e.amount || 0), 0);
  const allExpenses = state.expenses.reduce((sum, e) => sum + Number(e.amount || 0), 0);
  const netProfit = totalReceived - myExpenses;
  const pct = totalDeal > 0 ? Math.min(100, Math.round((totalReceived / totalDeal) * 100)) : 0;

  $('kpiReceived').textContent = inr(totalReceived);
  $('kpiReceivedSub').textContent = `${pct}% of ${inr(totalDeal)}`;
  $('kpiPending').textContent = inr(totalPending);
  $('kpiPendingSub').textContent = `${dueShootsCount} shoot${dueShootsCount === 1 ? '' : 's'} due`;
  $('kpiExpenses').textContent = inr(allExpenses);
  $('kpiExpensesSub').textContent = `${state.expenses.length} expense entr${state.expenses.length === 1 ? 'y' : 'ies'}`;
  $('kpiProfit').textContent = inr(netProfit);
  $('kpiProfitSub').textContent = `Projected: ${inr(totalDeal - myExpenses)}`;

  $('kpiTotalDeal').textContent = inr(totalDeal);
  $('collectionPctLabel').textContent = `${pct}% collected`;
  $('collectionBar').style.width = `${pct}%`;

  const upcoming = state.bookings
    .filter((b) => !isBookingCompleted(b))
    .sort((a, b) => (a.startDate || '').localeCompare(b.startDate || ''));

  const monthDaysSet = new Set();
  state.bookings.forEach((b) => {
    dateRangeList(b.startDate, b.endDate || b.startDate).forEach((d) => {
      if (d.startsWith(currentMonth)) monthDaysSet.add(d);
    });
  });

  $('kpiUpcomingCount').textContent = upcoming.length;
  $('kpiMonthDays').textContent = monthDaysSet.size;

  $('homeUpcomingList').innerHTML = upcoming.length
    ? upcoming.slice(0, 3).map(renderBookingCard).join('')
    : '<div class="card empty-card">No upcoming shoots yet. Tap <b>＋ New Shoot</b> to add your first booking.</div>';

  const recentExp = [...state.expenses].sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, 3);
  $('homeRecentExpenses').innerHTML = recentExp.length
    ? recentExp.map(renderExpenseCard).join('')
    : '<div class="card empty-card">No expenses logged yet. Add travel, rental, or assistant costs anytime.</div>';

  renderCalendar();
  renderExpenses();
  renderRecords();
  populateExpenseBookingOptions();
}

/* ==================== CALENDAR ==================== */
function changeMonth(delta) {
  viewMonthDate.setMonth(viewMonthDate.getMonth() + delta);
  renderCalendar();
}

function jumpToToday() {
  viewMonthDate = new Date();
  selectedCalDate = todayISO();
  renderCalendar();
}

function renderCalendar() {
  const year = viewMonthDate.getFullYear();
  const month = viewMonthDate.getMonth();
  $('calMonthLabel').textContent = viewMonthDate.toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric'
  });

  const firstWeekday = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const today = todayISO();

  let html = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
    .map((d) => `<div class="cal-dayname">${d}</div>`)
    .join('');

  for (let i = 0; i < firstWeekday; i += 1) {
    html += '<div class="cal-day blank"></div>';
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const hasShoot = state.bookings.some((b) => iso >= b.startDate && iso <= (b.endDate || b.startDate));
    const hasExp = state.expenses.some((e) => e.date === iso);
    const isToday = iso === today;
    const isSel = iso === selectedCalDate;

    html += `
      <button type="button" class="cal-day ${isToday ? 'today' : ''} ${isSel ? 'selected' : ''}" data-iso="${iso}" onclick="selectCalendarDay('${iso}')">
        <span>${day}</span>
        <span class="cal-dots">
          ${hasShoot ? '<i class="dot shoot"></i>' : ''}
          ${hasExp ? '<i class="dot travel"></i>' : ''}
        </span>
      </button>
    `;
  }

  $('calendarGrid').innerHTML = html;
  renderSelectedDayPanel(selectedCalDate);
}

function selectCalendarDay(iso) {
  selectedCalDate = iso;
  document.querySelectorAll('#calendarGrid .cal-day').forEach((btn) => {
    btn.classList.toggle('selected', btn.dataset.iso === iso);
  });
  renderSelectedDayPanel(iso);
}

function renderSelectedDayPanel(iso) {
  const shoots = state.bookings.filter((b) => iso >= b.startDate && iso <= (b.endDate || b.startDate));
  const exps = state.expenses.filter((e) => e.date === iso);

  $('selectedDayPanel').innerHTML = `
    <div class="section-head">
      <div>
        <h3>${fmtDate(iso)}</h3>
        <p>${shoots.length} shoot${shoots.length === 1 ? '' : 's'} · ${exps.length} expense${exps.length === 1 ? '' : 's'}</p>
      </div>
      <button class="chip-btn" type="button" onclick="startNewBooking('${iso}')">＋ Shoot on Date</button>
    </div>
    ${shoots.map(renderBookingCard).join('')}
    ${exps.map(renderExpenseCard).join('')}
    ${!shoots.length && !exps.length ? '<div class="card empty-card">Nothing scheduled on this date yet.</div>' : ''}
  `;
}

/* ==================== BOOKING FORM & DAY PRICING ==================== */
function renderShootDaysEditor(seedDays) {
  const container = $('shootDaysContainer');
  const start = $('bStartDate').value;
  const end = $('bEndDate').value || start;
  const dates = dateRangeList(start, end);

  if (!dates.length) {
    container.innerHTML = '<div class="muted">Select valid start and end dates.</div>';
    $('bDateHint').textContent = 'End date must be on or after start date.';
    return;
  }

  $('bDateHint').textContent = `${fmtDate(start)}${end !== start ? ' → ' + fmtDate(end) : ''} · ${dates.length} day${dates.length === 1 ? '' : 's'}`;

  const seedMap = {};
  (seedDays || []).forEach((d) => { seedMap[d.date] = d.type; });
  container.querySelectorAll('select[data-day]').forEach((sel) => {
    if (!seedMap[sel.dataset.day]) seedMap[sel.dataset.day] = sel.value;
  });

  const half = state.settings.halfDayRate;
  const full = state.settings.fullDayRate;

  container.innerHTML = dates.map((d, idx) => {
    const type = seedMap[d] || 'Full Day';
    return `
      <div class="shoot-day-item">
        <div>
          <strong>Day ${idx + 1}</strong> · <span class="muted">${fmtDate(d)}</span>
        </div>
        <select data-day="${d}">
          <option value="Full Day" ${type === 'Full Day' ? 'selected' : ''}>Full Day (${inr(full)})</option>
          <option value="Half Day" ${type === 'Half Day' ? 'selected' : ''}>Half Day (${inr(half)})</option>
        </select>
      </div>
    `;
  }).join('');

  container.querySelectorAll('select[data-day]').forEach((sel) => {
    sel.addEventListener('change', () => {
      packageManuallyEdited = false;
      recalcPackageFromDays();
    });
  });

  if (!packageManuallyEdited) {
    recalcPackageFromDays();
  }
  checkDateConflicts();
}

function collectShootDays() {
  const half = state.settings.halfDayRate;
  const full = state.settings.fullDayRate;
  return [...$('shootDaysContainer').querySelectorAll('select[data-day]')].map((sel) => ({
    date: sel.dataset.day,
    type: sel.value,
    amount: sel.value === 'Half Day' ? half : full
  }));
}

function recalcPackageFromDays() {
  const sum = collectShootDays().reduce((s, d) => s + d.amount, 0);
  $('bPackagePrice').value = sum;
  updateFormBalancePreview();
}

function updateFormBalancePreview() {
  const pkg = Number($('bPackagePrice').value || 0);
  const adv = Number($('bAdvancePaid').value || 0);
  const due = Math.max(0, pkg - adv);
  $('bBalanceValue').textContent = inr(due);
}

function checkDateConflicts() {
  const id = $('editBookingId').value;
  const start = $('bStartDate').value;
  const end = $('bEndDate').value || start;
  const banner = $('conflictBanner');
  if (!start || end < start) {
    banner.style.display = 'none';
    return;
  }
  const conflicts = state.bookings.filter((b) => {
    if (String(b.id) === String(id)) return false;
    if (b.status === 'Completed') return false;
    const bEnd = b.endDate || b.startDate;
    return start <= bEnd && b.startDate <= end;
  });
  if (conflicts.length) {
    banner.style.display = 'block';
    banner.innerHTML = `⚠ Date overlap with: <b>${conflicts.map((c) => esc(c.client)).join(', ')}</b>`;
  } else {
    banner.style.display = 'none';
  }
}

function resetBookingForm(prefillDate) {
  $('bookingForm').reset();
  $('editBookingId').value = '';
  $('bookingFormHeading').textContent = 'New Shoot Booking';
  $('bSubmitBtn').textContent = 'Save Shoot Booking';
  $('bAdvancePaid').disabled = false;
  if (state.settings.homeCity) $('bTravelFrom').value = state.settings.homeCity;
  const dateVal = prefillDate || todayISO();
  $('bStartDate').value = dateVal;
  $('bEndDate').value = dateVal;
  packageManuallyEdited = false;
  renderShootDaysEditor([]);
  updateFormBalancePreview();
}

$('bookingForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const editId = $('editBookingId').value;
  const start = $('bStartDate').value;
  const end = $('bEndDate').value || start;
  if (end < start) {
    showToast('End date cannot be before start date');
    return;
  }

  const existing = editId ? state.bookings.find((b) => String(b.id) === String(editId)) : null;
  const id = editId || String(Date.now());
  const packagePrice = Number($('bPackagePrice').value || 0);
  const advanceInput = Number($('bAdvancePaid').value || 0);

  let payments = existing?.payments ? [...existing.payments] : [];
  if (!editId && advanceInput > 0) {
    payments = [{
      id: String(Date.now() + 1),
      amount: advanceInput,
      date: todayISO(),
      method: $('bPayMode').value,
      note: 'Initial / Advance payment'
    }];
  } else if (editId && !payments.length && advanceInput > 0) {
    payments = [{
      id: String(Date.now() + 1),
      amount: advanceInput,
      date: todayISO(),
      method: $('bPayMode').value,
      note: 'Advance payment'
    }];
  }

  const booking = {
    id,
    client: $('bClient').value.trim(),
    shootType: $('bType').value,
    workRole: $('bWorkRole').value,
    startDate: start,
    endDate: end,
    shootDays: collectShootDays(),
    packagePrice,
    advancePaid: payments.reduce((s, p) => s + Number(p.amount || 0), 0),
    payments,
    payMode: $('bPayMode').value,
    status: $('bStatus').value,
    travelFrom: $('bTravelFrom').value.trim(),
    location: $('bLocation').value.trim(),
    travelMode: $('bTravelMode').value,
    departureTime: $('bDepartureTime').value.trim(),
    travelCost: Number($('bTravelCost').value || 0),
    travelPaidBy: $('bTravelPaidBy').value,
    stayInfo: $('bStayInfo').value.trim(),
    notes: $('bNotes').value.trim(),
    updatedAt: Date.now()
  };

  if (existing) {
    const idx = state.bookings.findIndex((x) => String(x.id) === String(id));
    state.bookings[idx] = booking;
  } else {
    state.bookings.push(booking);
  }

  saveState();
  resetBookingForm();
  openTab('home');
  triggerCameraShutter(existing ? 'Shoot updated ✓' : 'Shoot booked ✓');
});

function editBooking(id) {
  const b = state.bookings.find((x) => String(x.id) === String(id));
  if (!b) return;
  openTab('add');
  $('editBookingId').value = b.id;
  $('bookingFormHeading').textContent = `Edit · ${b.client}`;
  $('bSubmitBtn').textContent = 'Update Shoot';
  $('bClient').value = b.client || '';
  $('bType').value = b.shootType || 'Wedding';
  $('bWorkRole').value = b.workRole || 'Direct Client';
  $('bStartDate').value = b.startDate || todayISO();
  $('bEndDate').value = b.endDate || b.startDate || todayISO();
  packageManuallyEdited = true;
  renderShootDaysEditor(b.shootDays || []);
  $('bPackagePrice').value = b.packagePrice || 0;
  $('bAdvancePaid').value = getBookingPaid(b);
  $('bAdvancePaid').disabled = Array.isArray(b.payments) && b.payments.length > 0;
  $('bPayMode').value = b.payMode || 'UPI';
  $('bStatus').value = b.status || 'Confirmed';
  $('bTravelFrom').value = b.travelFrom || '';
  $('bLocation').value = b.location || '';
  $('bTravelMode').value = b.travelMode || 'Car / Self Drive';
  $('bDepartureTime').value = b.departureTime || '';
  $('bTravelCost').value = b.travelCost || '';
  $('bTravelPaidBy').value = b.travelPaidBy || 'Client Extra';
  $('bStayInfo').value = b.stayInfo || '';
  $('bNotes').value = b.notes || '';
  updateFormBalancePreview();
}

function deleteBooking(id) {
  if (!window.confirm('Delete this shoot booking?')) return;
  state.bookings = state.bookings.filter((b) => String(b.id) !== String(id));
  state.deletedBookings = [...new Set([...(state.deletedBookings || []), String(id)])];
  saveState();
  showToast('Shoot deleted');
}

/* ==================== RECORD PAYMENT MODAL ==================== */
function openPaymentModal(bookingId) {
  const b = state.bookings.find((x) => String(x.id) === String(bookingId));
  if (!b) return;
  $('payBookingId').value = b.id;
  $('payModalClient').textContent = `${b.client} · ${fmtDate(b.startDate)}`;
  $('payDate').value = todayISO();
  $('payAmount').value = '';
  $('payNote').value = '';
  renderPaymentModalBody(b);
  openModal('paymentModal');
}

function renderPaymentModalBody(b) {
  const total = Number(b.packagePrice || 0);
  const paid = getBookingPaid(b);
  const due = Math.max(0, total - paid);

  $('payModalSummary').innerHTML = `
    <div class="money-cell"><small>PACKAGE</small><b>${inr(total)}</b></div>
    <div class="money-cell paid"><small>RECEIVED</small><b>${inr(paid)}</b></div>
    <div class="money-cell due"><small>BALANCE DUE</small><b>${inr(due)}</b></div>
  `;

  const payments = Array.isArray(b.payments) ? b.payments : [];
  $('payHistoryList').innerHTML = payments.length
    ? payments.map((p) => `
      <div class="pay-history-item">
        <div>
          <strong style="color:var(--green)">+ ${inr(p.amount)}</strong>
          <span class="muted"> · ${fmtDate(p.date)} · ${esc(p.method)}</span>
          ${p.note ? `<div class="muted">${esc(p.note)}</div>` : ''}
        </div>
        <button class="action-mini danger" type="button" onclick="deletePaymentEntry('${esc(b.id)}','${esc(p.id)}')">✕</button>
      </div>
    `).join('')
    : '<div class="muted">No individual payments recorded yet.</div>';
}

function fillRemainingBalance() {
  const id = $('payBookingId').value;
  const b = state.bookings.find((x) => String(x.id) === String(id));
  if (!b) return;
  const due = getBookingBalance(b);
  $('payAmount').value = due > 0 ? due : '';
}

$('addPaymentForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const id = $('payBookingId').value;
  const b = state.bookings.find((x) => String(x.id) === String(id));
  if (!b) return;
  const amt = Number($('payAmount').value || 0);
  if (amt <= 0) return;

  if (!Array.isArray(b.payments)) b.payments = [];
  b.payments.push({
    id: String(Date.now()),
    amount: amt,
    date: $('payDate').value || todayISO(),
    method: $('payMethod').value,
    note: $('payNote').value.trim()
  });
  b.advancePaid = getBookingPaid(b);
  b.updatedAt = Date.now();
  saveState();
  renderPaymentModalBody(b);
  $('payAmount').value = '';
  $('payNote').value = '';
  triggerCameraShutter(`Recorded ${inr(amt)} ✓`);
});

function deletePaymentEntry(bookingId, paymentId) {
  const b = state.bookings.find((x) => String(x.id) === String(bookingId));
  if (!b || !Array.isArray(b.payments)) return;
  b.payments = b.payments.filter((p) => String(p.id) !== String(paymentId));
  b.advancePaid = getBookingPaid(b);
  b.updatedAt = Date.now();
  saveState();
  renderPaymentModalBody(b);
  showToast('Payment entry removed');
}

/* ==================== EXPENSE FORM & BREAKDOWN ==================== */
function populateExpenseBookingOptions() {
  const sel = $('eBookingId');
  if (!sel) return;
  const currentVal = sel.value;
  sel.innerHTML = '<option value="">General Freelance Expense</option>' +
    state.bookings
      .slice()
      .sort((a, b) => (b.startDate || '').localeCompare(a.startDate || ''))
      .map((b) => `<option value="${esc(b.id)}">${esc(b.client)} (${fmtDate(b.startDate)})</option>`)
      .join('');
  sel.value = currentVal;
}

function resetExpenseForm() {
  $('expenseForm').reset();
  $('editExpenseId').value = '';
  $('expenseFormTitle').textContent = 'Add New Expense / Travel Entry';
  $('eSubmitBtn').textContent = 'Save Expense';
  $('eDate').value = todayISO();
  if (state.settings.homeCity) $('eFrom').value = state.settings.homeCity;
}

$('expenseForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const editId = $('editExpenseId').value;
  const id = editId || String(Date.now());
  const entry = {
    id,
    title: $('eTitle').value.trim(),
    date: $('eDate').value || todayISO(),
    amount: Number($('eAmount').value || 0),
    category: $('eCategory').value,
    bookingId: $('eBookingId').value,
    from: $('eFrom').value.trim(),
    to: $('eTo').value.trim(),
    paidBy: $('ePaidBy').value,
    mode: $('eMode').value,
    note: $('eNote').value.trim(),
    updatedAt: Date.now()
  };

  if (editId) {
    const idx = state.expenses.findIndex((x) => String(x.id) === String(id));
    if (idx >= 0) state.expenses[idx] = entry;
  } else {
    state.expenses.push(entry);
  }

  saveState();
  resetExpenseForm();
  showToast(editId ? 'Expense updated ✓' : 'Expense saved ✓');
});

function editExpense(id) {
  const e = state.expenses.find((x) => String(x.id) === String(id));
  if (!e) return;
  openTab('travel');
  populateExpenseBookingOptions();
  $('editExpenseId').value = e.id;
  $('expenseFormTitle').textContent = `Edit · ${e.title}`;
  $('eSubmitBtn').textContent = 'Update Expense';
  $('eTitle').value = e.title || '';
  $('eDate').value = e.date || todayISO();
  $('eAmount').value = e.amount || 0;
  $('eCategory').value = e.category || 'Other';
  $('eBookingId').value = e.bookingId || '';
  $('eFrom').value = e.from || '';
  $('eTo').value = e.to || '';
  $('ePaidBy').value = e.paidBy || 'Me';
  $('eMode').value = e.mode || 'UPI';
  $('eNote').value = e.note || '';
}

function deleteExpense(id) {
  if (!window.confirm('Delete this expense?')) return;
  state.expenses = state.expenses.filter((e) => String(e.id) !== String(id));
  state.deletedExpenses = [...new Set([...(state.deletedExpenses || []), String(id)])];
  saveState();
  showToast('Expense deleted');
}

function renderExpenses() {
  const total = state.expenses.reduce((s, e) => s + Number(e.amount || 0), 0);
  const mySpend = state.expenses
    .filter((e) => e.paidBy === 'Me' || e.paidBy === 'Shared')
    .reduce((s, e) => s + Number(e.amount || 0), 0);
  const clientReimburse = state.expenses
    .filter((e) => e.paidBy === 'Client Reimburse')
    .reduce((s, e) => s + Number(e.amount || 0), 0);

  $('expPageTotal').textContent = inr(total);
  $('expMyShare').textContent = `My Spend: ${inr(mySpend)}`;
  $('expClientReimburse').textContent = `Client Reimburse: ${inr(clientReimburse)}`;

  // Category breakdown bars
  const byCat = {};
  state.expenses.forEach((e) => {
    byCat[e.category] = (byCat[e.category] || 0) + Number(e.amount || 0);
  });
  const topCats = Object.entries(byCat).sort((a, b) => b[1] - a[1]).slice(0, 5);
  $('expenseCategoryBars').innerHTML = topCats.length
    ? topCats.map(([cat, amt]) => {
      const pct = total > 0 ? Math.round((amt / total) * 100) : 0;
      return `
        <div class="cat-bar-row">
          <div class="cat-bar-label"><span>${esc(cat)}</span><b>${inr(amt)} (${pct}%)</b></div>
          <div class="cat-bar-track"><div class="cat-bar-fill" style="width:${pct}%"></div></div>
        </div>
      `;
    }).join('')
    : '<div class="muted">Add expenses below to see category breakdown.</div>';

  const filter = $('expenseCategoryFilter').value;
  const travelCats = new Set(['Fuel / Petrol', 'Train / Bus', 'Flight', 'Cab / Auto', 'Toll & Parking', 'Hotel / Stay']);
  const gearCats = new Set(['Camera / Lens Rent', 'Assistant / 2nd Shooter', 'Drone / Gimbal', 'Editing / Album Print', 'Props / Location Rent', 'Props / Studio Rent']);

  const filtered = state.expenses
    .filter((e) => {
      if (filter === 'travel') return travelCats.has(e.category);
      if (filter === 'gear') return gearCats.has(e.category);
      if (filter === 'reimburse') return e.paidBy === 'Client Reimburse';
      return true;
    })
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  $('expenseLogCount').textContent = `${filtered.length} entr${filtered.length === 1 ? 'y' : 'ies'}`;
  $('expenseList').innerHTML = filtered.length
    ? filtered.map(renderExpenseCard).join('')
    : '<div class="card empty-card">No expenses match this filter.</div>';
}

/* ==================== LEDGER & SEARCH ==================== */
function setRecordFilter(filter) {
  activeRecordFilter = filter;
  document.querySelectorAll('#recordsFilterPills .filter-pill').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.filter === filter);
  });
  renderRecords();
}

function renderRecords() {
  const q = ($('recordsSearch')?.value || '').trim().toLowerCase();
  const rows = state.bookings
    .filter((b) => {
      const due = getBookingBalance(b);
      const completed = isBookingCompleted(b);
      if (activeRecordFilter === 'due' && due <= 0) return false;
      if (activeRecordFilter === 'paid' && due > 0) return false;
      if (activeRecordFilter === 'upcoming' && completed) return false;
      if (activeRecordFilter === 'completed' && !completed) return false;

      if (!q) return true;
      const hay = [b.client, b.location, b.travelFrom, b.shootType, b.notes, b.workRole].join(' ').toLowerCase();
      return hay.includes(q);
    })
    .sort((a, b) => (b.startDate || '').localeCompare(a.startDate || ''));

  $('recordsCountLabel').textContent = `${rows.length} shoot${rows.length === 1 ? '' : 's'} shown`;
  $('recordsList').innerHTML = rows.length
    ? rows.map(renderBookingCard).join('')
    : '<div class="card empty-card">No matching shoots found.</div>';
}

/* ==================== INVOICE & WHATSAPP SUMMARY ==================== */
function openInvoiceModal(id) {
  const b = state.bookings.find((x) => String(x.id) === String(id));
  if (!b) return;
  currentInvoiceBookingId = b.id;
  const total = Number(b.packagePrice || 0);
  const paid = getBookingPaid(b);
  const due = Math.max(0, total - paid);

  $('invoiceModalDate').textContent = `Issued: ${fmtDate(todayISO())}`;
  const daysRows = (b.shootDays || []).map((d, i) =>
    `<tr><td>Day ${i + 1} · ${fmtDate(d.date)} (${esc(d.type)})</td><td>${inr(d.amount)}</td></tr>`
  ).join('');

  $('invoiceBody').innerHTML = `
    <div style="margin-bottom:10px">
      <h4 style="margin:0;font-size:17px;color:var(--gold2)">${esc(b.client)}</h4>
      <div class="muted">${esc(b.shootType)} · ${esc(b.location || 'Venue TBD')}</div>
      <div class="muted">Dates: <b>${fmtDate(b.startDate)}</b>${b.endDate && b.endDate !== b.startDate ? ' → ' + fmtDate(b.endDate) : ''}</div>
      ${b.travelFrom ? `<div class="muted">Travel: ${esc(b.travelFrom)} → ${esc(b.location || '')} (${esc(b.travelMode)})</div>` : ''}
    </div>
    <table class="invoice-table">
      <thead><tr><th>Description</th><th>Amount</th></tr></thead>
      <tbody>
        ${daysRows || `<tr><td>${esc(b.shootType)} Package</td><td>${inr(total)}</td></tr>`}
        <tr><td><b>Total Package</b></td><td><b>${inr(total)}</b></td></tr>
        <tr><td style="color:var(--green)">Amount Received</td><td style="color:var(--green)">− ${inr(paid)}</td></tr>
        <tr><td style="color:var(--amber)"><b>Balance Due</b></td><td style="color:var(--amber)"><b>${inr(due)}</b></td></tr>
      </tbody>
    </table>
    <div class="muted">Generated by clicksby.pp · Freelance Photography</div>
  `;
  openModal('invoiceModal');
}

function copyWhatsAppSummary() {
  const b = state.bookings.find((x) => String(x.id) === String(currentInvoiceBookingId));
  if (!b) return;
  const total = Number(b.packagePrice || 0);
  const paid = getBookingPaid(b);
  const due = Math.max(0, total - paid);
  const msg = [
    `*clicksby.pp · Shoot & Payment Summary*`,
    `Client: ${b.client}`,
    `Shoot: ${b.shootType}`,
    `Date: ${fmtDate(b.startDate)}${b.endDate && b.endDate !== b.startDate ? ' to ' + fmtDate(b.endDate) : ''}`,
    b.location ? `Location: ${b.location}` : '',
    b.departureTime ? `Timing: ${b.departureTime}` : '',
    `Total Package: ${inr(total)}`,
    `Received: ${inr(paid)}`,
    `Balance Remaining: ${inr(due)}`
  ].filter(Boolean).join('\n');

  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(msg).then(() => showToast('WhatsApp summary copied ✓'));
  } else {
    showToast('Summary ready in invoice');
  }
}

function printInvoice() {
  const b = state.bookings.find((x) => String(x.id) === String(currentInvoiceBookingId));
  if (!b) return;
  const total = Number(b.packagePrice || 0);
  const paid = getBookingPaid(b);
  const due = Math.max(0, total - paid);
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>clicksby.pp Invoice</title><style>body{font-family:Arial,sans-serif;max-width:720px;margin:28px auto;padding:20px;color:#222}header{display:flex;justify-content:space-between;border-bottom:2px solid #cfa963;padding-bottom:12px}table{width:100%;border-collapse:collapse;margin-top:18px}th,td{padding:10px;border-bottom:1px solid #ddd;text-align:left}th:last-child,td:last-child{text-align:right}</style></head><body><header><div><h1 style="margin:0">clicksby.pp</h1><small>FREELANCE PHOTOGRAPHY</small></div><div><b>INVOICE / QUOTE</b><br><small>${fmtDate(todayISO())}</small></div></header><h2>${esc(b.client)}</h2><p>${esc(b.shootType)} · ${esc(b.location || '')}<br>Dates: ${fmtDate(b.startDate)}${b.endDate && b.endDate !== b.startDate ? ' → ' + fmtDate(b.endDate) : ''}</p><table><tr><th>Item</th><th>Amount</th></tr><tr><td>${esc(b.shootType)} Photography Package</td><td>${inr(total)}</td></tr><tr><td>Received</td><td>− ${inr(paid)}</td></tr><tr><td><b>Balance Due</b></td><td><b>${inr(due)}</b></td></tr></table><p style="margin-top:28px;color:#666">Thank you for booking with clicksby.pp!</p></body></html>`;

  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(frame);
  frame.contentDocument.open();
  frame.contentDocument.write(html);
  frame.contentDocument.close();
  frame.contentWindow.focus();
  frame.contentWindow.print();
  setTimeout(() => frame.remove(), 1500);
}

/* ==================== SETTINGS, BACKUP & SAMPLE DATA ==================== */
function openSettingsModal() {
  $('defaultHomeCity').value = state.settings.homeCity || '';
  $('rateHalfDay').value = state.settings.halfDayRate;
  $('rateFullDay').value = state.settings.fullDayRate;
  openModal('settingsModal');
}

function saveRates() {
  state.settings.homeCity = $('defaultHomeCity').value.trim();
  state.settings.halfDayRate = Number($('rateHalfDay').value || 6000);
  state.settings.fullDayRate = Number($('rateFullDay').value || 12000);
  saveState();
  renderShootDaysEditor();
  if (!$('editBookingId').value && state.settings.homeCity) $('bTravelFrom').value = state.settings.homeCity;
  if (!$('editExpenseId').value && state.settings.homeCity) $('eFrom').value = state.settings.homeCity;
  showToast('Freelance defaults saved ✓');
}

function exportBackup() {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `clicksby-pp-backup-${todayISO()}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('Backup exported ✓');
}

function importBackup(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(reader.result);
      if (!Array.isArray(parsed.bookings) || !Array.isArray(parsed.expenses)) {
        throw new Error('Invalid');
      }
      if (window.confirm('Restore this backup? Current app records will be replaced.')) {
        state.bookings = parsed.bookings;
        state.expenses = parsed.expenses;
        if (parsed.settings) state.settings = { ...state.settings, ...parsed.settings };
        saveState();
        closeModal('settingsModal');
        showToast('Backup restored ✓');
      }
    } catch {
      window.alert('Invalid backup JSON file.');
    }
    event.target.value = '';
  };
  reader.readAsText(file);
}

function clearAllData() {
  if (!window.confirm('Delete ALL bookings and expenses from this device and synced cloud?')) return;
  state.deletedBookings = [...new Set([...(state.deletedBookings || []), ...state.bookings.map((b) => String(b.id))])];
  state.deletedExpenses = [...new Set([...(state.deletedExpenses || []), ...state.expenses.map((e) => String(e.id))])];
  state.bookings = [];
  state.expenses = [];
  saveState();
  closeModal('settingsModal');
  showToast('All data cleared');
}

function loadSampleData() {
  const d1 = addDaysISO(todayISO(), 2);
  const d2 = addDaysISO(todayISO(), 3);
  const d3 = addDaysISO(todayISO(), 9);
  const past = addDaysISO(todayISO(), -5);

  state.bookings = [
    {
      id: 'sample-1',
      client: 'Rohan & Kavya Wedding',
      shootType: 'Wedding',
      workRole: 'Direct Client',
      startDate: d1,
      endDate: d2,
      shootDays: [
        { date: d1, type: 'Full Day', amount: 12000 },
        { date: d2, type: 'Full Day', amount: 12000 }
      ],
      packagePrice: 24000,
      advancePaid: 10000,
      payments: [
        { id: 'p1', amount: 10000, date: past, method: 'UPI', note: 'Booking advance' }
      ],
      payMode: 'UPI',
      status: 'Confirmed',
      travelFrom: 'Anand (Home)',
      location: 'Taj Aravali Resort, Udaipur',
      travelMode: 'Car / Self Drive',
      departureTime: '5:30 AM · Report 10:00 AM',
      travelCost: 3500,
      travelPaidBy: 'Client Extra',
      stayInfo: 'Hotel Lakeview Room 204 (Client arranged)',
      notes: 'Haldi + Sangeet Day 1, Wedding Phere Day 2.'
    },
    {
      id: 'sample-2',
      client: 'Meera & Dev Pre-Wedding',
      shootType: 'Pre-Wedding',
      workRole: 'Freelance Lead',
      startDate: d3,
      endDate: d3,
      shootDays: [{ date: d3, type: 'Half Day', amount: 6000 }],
      packagePrice: 8500,
      advancePaid: 3500,
      payments: [
        { id: 'p2', amount: 3500, date: todayISO(), method: 'Cash', note: 'Token amount' }
      ],
      payMode: 'Cash',
      status: 'Confirmed',
      travelFrom: 'Anand',
      location: 'Polo Forest, Himmatnagar',
      travelMode: 'Car / Self Drive',
      departureTime: '4:45 AM · Sunrise Shoot',
      travelCost: 1400,
      travelPaidBy: 'Included',
      stayInfo: 'Same day return',
      notes: '3 outfit changes + 60 sec cinematic reel.'
    }
  ];

  state.expenses = [
    {
      id: 'exp-1',
      title: 'Anand → Udaipur Fuel & Toll',
      date: d1,
      amount: 2800,
      category: 'Fuel / Petrol',
      bookingId: 'sample-1',
      from: 'Anand',
      to: 'Udaipur',
      paidBy: 'Client Reimburse',
      mode: 'UPI',
      note: 'Highway toll + full tank petrol'
    },
    {
      id: 'exp-2',
      title: '2nd Shooter (Assistant) Fee',
      date: d1,
      amount: 3000,
      category: 'Assistant / 2nd Shooter',
      bookingId: 'sample-1',
      from: '',
      to: '',
      paidBy: 'Me',
      mode: 'UPI',
      note: 'Candid shooter for Day 1'
    },
    {
      id: 'exp-3',
      title: '85mm f/1.4 Lens Rental',
      date: d3,
      amount: 900,
      category: 'Camera / Lens Rent',
      bookingId: 'sample-2',
      from: '',
      to: '',
      paidBy: 'Me',
      mode: 'Cash',
      note: '1 day rental'
    }
  ];

  saveState();
  triggerCameraShutter('Sample shoots loaded ✓');
}

/* ==================== REMINDER & PWA INSTALL ==================== */
function checkUpcomingReminder() {
  const next = state.bookings
    .filter((b) => !isBookingCompleted(b) && daysUntil(b.startDate) >= 0 && daysUntil(b.startDate) <= 3)
    .sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
  if (!next) return;
  const key = `clicksbypp_rem_${next.id}_${todayISO()}`;
  if (sessionStorage.getItem(key)) return;
  sessionStorage.setItem(key, '1');

  const n = daysUntil(next.startDate);
  pendingReminderBookingId = next.id;
  $('reminderBadge').textContent = n === 0 ? 'SHOOT TODAY' : n === 1 ? 'TOMORROW' : `IN ${n} DAYS`;
  $('reminderTitle').textContent = next.client;
  $('reminderBody').textContent = `${next.shootType} · ${fmtDate(next.startDate)} · Travel: ${next.travelFrom || state.settings.homeCity || 'Home'} → ${next.location || 'Venue'} · Balance Due: ${inr(getBookingBalance(next))}`;
  openModal('reminderModal');
}

function goToReminderShoot() {
  closeModal('reminderModal');
  openTab('records');
}

function triggerPwaInstall() {
  if (!deferredInstallPrompt) return;
  deferredInstallPrompt.prompt();
  deferredInstallPrompt.userChoice.finally(() => {
    deferredInstallPrompt = null;
    $('pwaInstallBtn').style.display = 'none';
  });
}

/* ==================== INITIALIZATION ==================== */
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  if ($('pwaInstallBtn')) $('pwaInstallBtn').style.display = 'inline-flex';
});

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

(function init() {
  // Splash dismiss
  const dismissSplash = () => {
    const s = $('splashScreen');
    if (s && !s.classList.contains('hide')) s.classList.add('hide');
  };
  $('splashSkipBtn')?.addEventListener('click', () => {
    playShutterSound();
    dismissSplash();
  });
  setTimeout(dismissSplash, 2200);

  // Sound toggle
  const syncSoundBtn = () => {
    $('soundToggleBtn').textContent = state.settings.soundEnabled ? '🔊' : '🔇';
  };
  syncSoundBtn();
  $('soundToggleBtn')?.addEventListener('click', () => {
    state.settings.soundEnabled = !state.settings.soundEnabled;
    syncSoundBtn();
    saveState();
    showToast(state.settings.soundEnabled ? 'Shutter sound ON' : 'Shutter sound muted');
  });

  // Replay camera aperture intro button
  $('replayIntroBtn')?.addEventListener('click', replayApertureIntro);

  // 3D Hero Camera click
  const camBtn = $('heroCamBtn');
  if (camBtn) {
    const snap = () => triggerCameraShutter('✦ Click! Ready to shoot');
    camBtn.addEventListener('click', snap);
    camBtn.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        snap();
      }
    });
  }

  // Touchscreen Tap-to-Focus Camera AF Reticle
  document.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button, a, input, select, textarea, label, #heroCamBtn')) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const reticle = document.createElement('div');
    reticle.className = 'tap-af-reticle';
    reticle.style.left = `${e.clientX}px`;
    reticle.style.top = `${e.clientY}px`;
    document.body.appendChild(reticle);
    setTimeout(() => reticle.remove(), 900);
  }, { passive: true });

  // Date & price listeners
  $('bStartDate').addEventListener('change', () => {
    if (!$('bEndDate').value || $('bEndDate').value < $('bStartDate').value) {
      $('bEndDate').value = $('bStartDate').value;
    }
    packageManuallyEdited = false;
    renderShootDaysEditor();
  });
  $('bEndDate').addEventListener('change', () => {
    packageManuallyEdited = false;
    renderShootDaysEditor();
  });
  $('bPackagePrice').addEventListener('input', () => {
    packageManuallyEdited = true;
    updateFormBalancePreview();
  });
  $('bAdvancePaid').addEventListener('input', updateFormBalancePreview);

  // Close modals on backdrop click or Escape
  ['paymentModal', 'invoiceModal', 'settingsModal', 'reminderModal'].forEach((id) => {
    const el = $(id);
    if (el) el.addEventListener('click', (e) => { if (e.target === el) closeModal(id); });
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      ['paymentModal', 'invoiceModal', 'settingsModal', 'reminderModal'].forEach(closeModal);
    }
  });

  initBokehCanvas();
  resetBookingForm();
  resetExpenseForm();
  renderAll();
  setTimeout(checkUpcomingReminder, 2600);
})();

/* ==================== CLOUD STORAGE (SUPABASE REALTIME SYNC) ==================== */
(async function initCloudSync() {
  const statusEl = $('cloudStatusText');
  const topBtn = $('cloudTopBtn');
  const setStatus = (msg, connected) => {
    if (statusEl) statusEl.textContent = msg;
    if (topBtn) {
      topBtn.classList.toggle('cloud-on', Boolean(connected));
      topBtn.title = connected ? 'Cloud Sync Active' : 'Cloud Sync (Tap to sign in)';
    }
  };

  if (!window.supabase) {
    setStatus('Offline mode active — data is saved on this device. Connect to internet for Cloud Sync.', false);
    return;
  }

  const SUPABASE_URL = 'https://kdetnlzkodsplfsbedxq.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_Ljf70zlTbDPrQUyMldoWUA_UN8HuO-m';
  const client = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

  let user = null;
  let syncing = false;
  let syncQueued = false;
  let realtimeChannel = null;
  let refreshRunning = false;

  const toggleAuthUi = (signedIn) => {
    if ($('cloudAuthFields')) $('cloudAuthFields').style.display = signedIn ? 'none' : 'grid';
    if ($('cloudSignInBtn')) $('cloudSignInBtn').style.display = signedIn ? 'none' : 'inline-flex';
    if ($('cloudSignUpBtn')) $('cloudSignUpBtn').style.display = signedIn ? 'none' : 'inline-flex';
    if ($('cloudSyncNowBtn')) $('cloudSyncNowBtn').style.display = signedIn ? 'inline-flex' : 'none';
    if ($('cloudSignOutBtn')) $('cloudSignOutBtn').style.display = signedIn ? 'inline-flex' : 'none';
  };

  function mergeById(remoteArr, localArr, deletedArr) {
    const removed = new Set((deletedArr || []).map(String));
    const map = new Map();
    (localArr || []).forEach((item) => {
      if (item && item.id != null && !removed.has(String(item.id))) {
        map.set(String(item.id), item);
      }
    });
    (remoteArr || []).forEach((item) => {
      if (!item || item.id == null || removed.has(String(item.id))) return;
      const key = String(item.id);
      const existing = map.get(key);
      if (!existing || Number(item.updatedAt || 0) >= Number(existing.updatedAt || 0)) {
        map.set(key, item);
      }
    });
    return [...map.values()];
  }

  function mapLegacyTravel(travelArr) {
    return (travelArr || []).map((t) => ({
      id: t.id,
      title: t.tripName || 'Travel Expense',
      date: t.tripDate || todayISO(),
      amount: Number(t.tripAmount || 0),
      category: t.tripCategory || 'Other',
      bookingId: '',
      from: '',
      to: t.tripRoute || '',
      paidBy: t.tripPaidBy || 'Me',
      mode: 'UPI',
      note: t.tripNote || ''
    }));
  }

  async function pullCloud() {
    if (!user) return;
    setStatus('Checking cloud for latest records…', true);
    const { data: row, error } = await client
      .from('studio_data')
      .select('app_data')
      .eq('user_id', user.id)
      .maybeSingle();
    if (error) throw error;

    const remote = row?.app_data || {};
    state.deletedBookings = [...new Set([
      ...(remote.deletedBookings || []),
      ...(state.deletedBookings || [])
    ].map(String))];
    state.deletedExpenses = [...new Set([
      ...(remote.deletedExpenses || []),
      ...(remote.deletedTravel || []),
      ...(state.deletedExpenses || [])
    ].map(String))];

    const remoteExpenses = Array.isArray(remote.expenses)
      ? remote.expenses
      : mapLegacyTravel(remote.travel);

    state.bookings = mergeById(remote.bookings, state.bookings, state.deletedBookings);
    state.expenses = mergeById(remoteExpenses, state.expenses, state.deletedExpenses);
    if (remote.settings) {
      state.settings = { ...remote.settings, ...state.settings };
    }
    saveState(true);
  }

  async function pushCloud() {
    if (!user) return;
    if (syncing) {
      syncQueued = true;
      return;
    }
    syncing = true;
    try {
      do {
        syncQueued = false;
        const snapshot = JSON.parse(JSON.stringify(state));
        const { error } = await client.from('studio_data').upsert({
          user_id: user.id,
          app_data: snapshot,
          updated_at: new Date().toISOString()
        }, { onConflict: 'user_id' });
        if (error) throw error;
        if (JSON.stringify(state) !== JSON.stringify(snapshot)) {
          syncQueued = true;
        }
      } while (syncQueued && user);
      setStatus(`✓ Synced as ${user.email}`, true);
    } catch (err) {
      setStatus(`Sync error: ${err.message}`, false);
    } finally {
      syncing = false;
    }
  }

  cloudSyncHook = pushCloud;

  async function activateAccount(account) {
    user = account;
    toggleAuthUi(true);
    try {
      await pullCloud();
      await pushCloud();
      if (realtimeChannel) await client.removeChannel(realtimeChannel);
      realtimeChannel = client
        .channel(`studio-data-${account.id}`)
        .on('postgres_changes', {
          event: '*',
          schema: 'public',
          table: 'studio_data',
          filter: `user_id=eq.${account.id}`
        }, async () => {
          if (!user || refreshRunning || syncing) return;
          refreshRunning = true;
          try {
            await pullCloud();
            setStatus(`✓ Synced as ${user.email}`, true);
          } catch (err) {
            setStatus(`Cloud refresh error: ${err.message}`, false);
          } finally {
            refreshRunning = false;
          }
        })
        .subscribe();
    } catch (err) {
      setStatus(`Cloud error: ${err.message}`, false);
    }
  }

  $('cloudSignInBtn')?.addEventListener('click', async () => {
    const email = $('cloudEmail').value.trim();
    const password = $('cloudPassword').value;
    if (!email || !password) return setStatus('Enter email and password to sign in.', false);
    setStatus('Signing in…', false);
    const { data, error } = await client.auth.signInWithPassword({ email, password });
    if (error) return setStatus(error.message, false);
    await activateAccount(data.user);
    showToast('Cloud Sync connected ✓');
  });

  $('cloudSignUpBtn')?.addEventListener('click', async () => {
    const email = $('cloudEmail').value.trim();
    const password = $('cloudPassword').value;
    if (!email || !password) return setStatus('Enter email and password to create account.', false);
    setStatus('Creating cloud account…', false);
    const { data, error } = await client.auth.signUp({ email, password });
    if (error) return setStatus(error.message, false);
    if (data.session) {
      await activateAccount(data.user);
      showToast('Cloud account ready ✓');
    } else {
      setStatus('Check your email to confirm your account, then sign in.', false);
    }
  });

  $('cloudSyncNowBtn')?.addEventListener('click', async () => {
    if (!user) return;
    try {
      await pullCloud();
      await pushCloud();
      showToast('Cloud synced ✓');
    } catch (err) {
      setStatus(`Sync error: ${err.message}`, false);
    }
  });

  $('cloudSignOutBtn')?.addEventListener('click', async () => {
    await client.auth.signOut();
    if (realtimeChannel) {
      await client.removeChannel(realtimeChannel);
      realtimeChannel = null;
    }
    user = null;
    toggleAuthUi(false);
    setStatus('Signed out. Local records remain saved on this device.', false);
    showToast('Signed out of Cloud');
  });

  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState === 'visible' && user && !syncing && !refreshRunning) {
      refreshRunning = true;
      try {
        await pullCloud();
        setStatus(`✓ Synced as ${user.email}`, true);
      } catch {
        // Keep silent on background resume
      } finally {
        refreshRunning = false;
      }
    }
  });

  setInterval(async () => {
    if (document.visibilityState !== 'visible' || !user || syncing || refreshRunning) return;
    refreshRunning = true;
    try {
      await pullCloud();
      setStatus(`✓ Synced as ${user.email}`, true);
    } catch {
      // Periodic check silent on transient network error
    } finally {
      refreshRunning = false;
    }
  }, 15000);

  try {
    const { data } = await client.auth.getSession();
    if (data?.session?.user) {
      await activateAccount(data.session.user);
    } else {
      toggleAuthUi(false);
    }
  } catch {
    toggleAuthUi(false);
  }
})();
