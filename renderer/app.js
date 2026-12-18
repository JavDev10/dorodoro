const CIRCUMFERENCE = 2 * Math.PI * 43; // ≈ 270.18

// ── Window (Tauri) ───────────────────────────
// window.__TAURI__ exists because tauri.conf.json sets withGlobalTauri.
// The app only runs inside Tauri: the timer below needs its commands.
const appWindow = window.__TAURI__?.window.getCurrentWindow();

function closeApp() {
  if (appWindow) appWindow.close();
  else window.close();
}

// Keeps the .app-drag / .app-no-drag semantics: a left-button press drags the
// window when the nearest marked ancestor is .app-drag and the target is not a control.
document.addEventListener('mousedown', e => {
  if (!appWindow || e.button !== 0) return;
  const region = e.target.closest('.app-drag, .app-no-drag');
  if (!region || !region.classList.contains('app-drag')) return;
  if (e.target.closest('button, input, a')) return;
  appWindow.startDragging();
});

// ── Audio ────────────────────────────────────
const SFX = {
  start:  new Audio('sounds/start_sound.mp3'),
  stop:   new Audio('sounds/stop_count_sound.mp3'),
  button: new Audio('sounds/button_sound2.mp3'),
};

let volume = 0.75;

function playSound(sfx) {
  const audio = SFX[sfx];
  audio.volume = volume;
  audio.currentTime = 0;
  audio.play().catch(() => {});
}

const STRINGS = {
  es: {
    'setup-title':      'Configurar Sesión',
    'setup-subtitle':   '¿Listo para trabajar?',
    'label-focus':      'Enfoque',
    'label-break':      'Descanso',
    'label-cycles':     'Ciclos',
    'btn-start':        'Iniciar Sesión',
    'mode-focus':       'ENFOQUE',
    'mode-break':       'DESCANSO',
    'break-subtitle':   'Hora de descansar',
    'btn-pause':        'Pausar',
    'btn-resume':       'Reanudar',
    'btn-stop':         'Detener',
    'settings-title':   'Configuración',
    'settings-theme':   'Tema',
    'settings-language':'Idioma',
    'settings-volume':  'Volumen',
    'stats-today':      'hoy',
    'stats-day':        'día',
    'stats-days':       'días',
    'stats-today-label':  'Pomodoros completados hoy',
    'stats-streak-label': 'Racha: días seguidos con al menos un pomodoro',
    'label-close':      'Cerrar',
    'label-back':       'Volver',
    'label-increase':   'Aumentar',
    'label-decrease':   'Disminuir',
    'update-btn':       'Actualizar',
    'update-title':     'Nueva versión {v} disponible',
    'update-installing':'Instalando…',
    'update-error':     'Error',
    'theme-xmas':       'Navidad',
    'theme-xmas-locked':'Inicia un pomodoro en diciembre para desbloquearlo',
    'toast-xmas':       '¡Tema Navidad desbloqueado!',
    'toast-use':        'Usar',
  },
  en: {
    'setup-title':      'Setup Session',
    'setup-subtitle':   'Ready for some deep work?',
    'label-focus':      'Focus',
    'label-break':      'Break',
    'label-cycles':     'Cycles',
    'btn-start':        'Start Session',
    'mode-focus':       'FOCUS',
    'mode-break':       'BREAK',
    'break-subtitle':   'Time to rest',
    'btn-pause':        'Pause',
    'btn-resume':       'Resume',
    'btn-stop':         'Stop',
    'settings-title':   'Settings',
    'settings-theme':   'Theme',
    'settings-language':'Language',
    'settings-volume':  'Volume',
    'stats-today':      'today',
    'stats-day':        'day',
    'stats-days':       'days',
    'stats-today-label':  'Pomodoros completed today',
    'stats-streak-label': 'Streak: days in a row with at least one pomodoro',
    'label-close':      'Close',
    'label-back':       'Back',
    'label-increase':   'Increase',
    'label-decrease':   'Decrease',
    'update-btn':       'Update',
    'update-title':     'Version {v} available',
    'update-installing':'Installing…',
    'update-error':     'Error',
    'theme-xmas':       'Christmas',
    'theme-xmas-locked':'Start a pomodoro in December to unlock it',
    'toast-xmas':       'Christmas theme unlocked!',
    'toast-use':        'Use it',
  }
};

const state = {
  focusMin: 25,
  breakMin: 5,
  cycles: 4,
  currentCycle: 0,
  view: 'home',
  prevView: 'home',
  lang: 'es',
  timeLeft: 0,
  totalTime: 0,
  isPaused: false,
  wasRunningBeforeSettings: false,
  timerGen: 0, // generation of the running Rust countdown; events from others are ignored
  updateVersion: null, // set when update_check finds a newer release
};

// ── View switching ──────────────────────────
function showView(name) {
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  document.getElementById('view-' + name).classList.add('active');
  state.view = name;
  if (name === 'home') renderStats(); // the day may have changed
}

// ── Stats ───────────────────────────────────
// localStorage 'dorodoro-stats' = { days: { 'YYYY-MM-DD': completedFocusCount } }
const STATS_KEY = 'dorodoro-stats';

function dayKey(d = new Date()) { // local date, not UTC
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function loadStats() {
  try { return JSON.parse(localStorage.getItem(STATS_KEY)) ?? { days: {} }; }
  catch (_) { return { days: {} }; }
}

function recordPomodoro() {
  const stats = loadStats();
  const key = dayKey();
  stats.days[key] = (stats.days[key] ?? 0) + 1;
  localStorage.setItem(STATS_KEY, JSON.stringify(stats));
  renderStats();
}

// Consecutive days with at least one pomodoro, ending today. If today has none
// yet, the streak still counts up to yesterday: it is only lost after a full day.
function currentStreak(days) {
  const d = new Date();
  if (!days[dayKey(d)]) d.setDate(d.getDate() - 1);
  let n = 0;
  while (days[dayKey(d)]) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

function renderStats() {
  const { days } = loadStats();
  const S = STRINGS[state.lang];
  const today = days[dayKey()] ?? 0;
  const streak = currentStreak(days);
  document.getElementById('stat-today').textContent = `${today} ${S['stats-today']}`;
  document.getElementById('stat-streak').textContent = `${streak} ${streak === 1 ? S['stats-day'] : S['stats-days']}`;
}

// ── Unlockable themes ───────────────────────
// localStorage 'dorodoro-unlocks' = { xmas: 'YYYY-MM-DD' } (day it was unlocked).
// "xmas" starts locked and unlocks for good the first time a focus phase
// starts in December (local time).
const UNLOCKS_KEY = 'dorodoro-unlocks';

function loadUnlocks() {
  try { return JSON.parse(localStorage.getItem(UNLOCKS_KEY)) ?? {}; }
  catch (_) { return {}; }
}

function isThemeUnlocked(name) {
  return name !== 'xmas' || !!loadUnlocks().xmas;
}

// Locked: disabled button with a lock icon and a hint tooltip
function renderUnlocks() {
  const btn = document.querySelector('.theme-btn[data-theme="xmas"]');
  const icon = btn.querySelector('.material-symbols-outlined');
  const locked = !isThemeUnlocked('xmas');
  const S = STRINGS[state.lang];
  btn.disabled = locked;
  icon.textContent = locked ? 'lock' : 'park';
  btn.title = locked ? S['theme-xmas-locked'] : '';
}

function checkSeasonalUnlocks() {
  if (new Date().getMonth() !== 11 || isThemeUnlocked('xmas')) return; // 11 = December
  const unlocks = loadUnlocks();
  unlocks.xmas = dayKey();
  localStorage.setItem(UNLOCKS_KEY, JSON.stringify(unlocks));
  renderUnlocks();
  showUnlockToast();
}

// Small toast at the top; "Use" switches to the theme. Hides itself after 6s.
let toastTimer = null;
function showUnlockToast() {
  const toast = document.getElementById('toast');
  const S = STRINGS[state.lang];
  document.getElementById('toast-text').textContent = S['toast-xmas'];
  document.getElementById('toast-use').textContent = S['toast-use'];
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, 6000);
}

function hideToast() {
  clearTimeout(toastTimer);
  document.getElementById('toast').classList.remove('show');
}

document.getElementById('toast-use').addEventListener('click', () => {
  hideToast();
  document.querySelector('.theme-btn[data-theme="xmas"]').click(); // applies + saves like a normal pick
});

// ── Formatting ──────────────────────────────
function formatTime(s) {
  const m = String(Math.floor(s / 60)).padStart(2, '0');
  const sec = String(s % 60).padStart(2, '0');
  return `${m}:${sec}`;
}

// ── Timer ring update ───────────────────────
function updateDisplay() {
  const timeStr = formatTime(state.timeLeft);
  const progress = state.totalTime > 0 ? state.timeLeft / state.totalTime : 1;
  const offset = CIRCUMFERENCE * (1 - progress);

  if (state.view === 'focus') {
    document.getElementById('focus-timer').textContent = timeStr;
    document.getElementById('focus-ring').setAttribute('stroke-dashoffset', offset);
  } else if (state.view === 'break') {
    document.getElementById('break-timer').textContent = timeStr;
    document.getElementById('break-ring').setAttribute('stroke-dashoffset', offset);
  }
}

function updateCycleIndicator() {
  const text = `${state.currentCycle + 1} / ${state.cycles}`;
  document.getElementById('focus-cycle-indicator').textContent = text;
  document.getElementById('break-cycle-indicator').textContent = text;
}

// ── Timer core ──────────────────────────────
// The countdown runs in Rust (src-tauri/src/timer.rs): it keeps time while
// WebView2 throttles a hidden page, and drives the taskbar progress bar.
// It emits 'timer-tick' once per second and 'timer-done' at zero.
const { invoke } = window.__TAURI__.core;
const { listen } = window.__TAURI__.event;

listen('timer-tick', ({ payload }) => {
  if (payload.generation !== state.timerGen) return;
  state.timeLeft = payload.left;
  updateDisplay();
});

listen('timer-done', ({ payload: generation }) => {
  if (generation !== state.timerGen) return;
  onTimerEnd();
});

async function startTimer() {
  state.isPaused = false;
  resetPauseButton();
  state.timerGen = await invoke('timer_start', { seconds: state.timeLeft });
}

function onTimerEnd() {
  playSound('stop');
  if (state.view === 'focus') {
    recordPomodoro(); // a pomodoro counts when its focus phase runs to zero
    // Always do break after focus
    beginBreak();
  } else if (state.view === 'break') {
    state.currentCycle++;
    if (state.currentCycle < state.cycles) {
      beginFocus();
    } else {
      // All cycles done → back to home
      state.currentCycle = 0;
      invoke('timer_stop'); // clears the taskbar progress
      showView('home');
    }
  }
}

// ── Session control ─────────────────────────
function beginFocus() {
  checkSeasonalUnlocks();
  state.timeLeft = state.focusMin * 60;
  state.totalTime = state.focusMin * 60;
  updateCycleIndicator();
  showView('focus');
  updateDisplay();
  startTimer();
}

function beginBreak() {
  state.timeLeft = state.breakMin * 60;
  state.totalTime = state.breakMin * 60;
  updateCycleIndicator();
  showView('break');
  updateDisplay();
  startTimer();
}

function pauseTimer(view) {
  state.isPaused = !state.isPaused;
  invoke(state.isPaused ? 'timer_pause' : 'timer_resume');
  updatePauseButton(view);
}

function updatePauseButton(view) {
  const S = STRINGS[state.lang];
  const icon = document.getElementById(view + '-pause-icon');
  const text = document.getElementById(view + '-pause-text');
  icon.textContent = state.isPaused ? 'play_arrow' : 'pause';
  text.textContent = state.isPaused ? S['btn-resume'] : S['btn-pause'];
}

function resetPauseButton() {
  const S = STRINGS[state.lang];
  ['focus', 'break'].forEach(v => {
    const icon = document.getElementById(v + '-pause-icon');
    const text = document.getElementById(v + '-pause-text');
    if (icon) icon.textContent = 'pause';
    if (text) text.textContent = S['btn-pause'];
  });
}

function stopSession() {
  invoke('timer_stop');
  state.currentCycle = 0;
  state.isPaused = false;
  resetPauseButton();
  showView('home');
}

// ── Input adjusters ─────────────────────────
// Limits and suffix live on the input's ▲ button (data-min/max/suffix).
function adjustInput(targetId, delta) {
  const input = document.getElementById(targetId);
  const { min, max, suffix } = document.querySelector(`.btn-up[data-target="${targetId}"]`).dataset;
  const val = Math.max(+min, Math.min(+max, parseInt(input.dataset.value) + delta));

  input.dataset.value = val;
  input.value = val + suffix;

  if (targetId === 'input-focus') state.focusMin = val;
  else if (targetId === 'input-break') state.breakMin = val;
  else if (targetId === 'input-cycles') state.cycles = val;
  saveSettings();
}

document.querySelectorAll('.btn-up, .btn-down').forEach(btn => {
  btn.addEventListener('click', () => adjustInput(btn.dataset.target, btn.classList.contains('btn-up') ? 1 : -1));
});

// Mouse wheel over a field (input or its arrows): up = +1, down = -1.
// ↑/↓ do the same while the field has keyboard focus.
['input-focus', 'input-break', 'input-cycles'].forEach(id => {
  const input = document.getElementById(id);
  input.parentElement.addEventListener('wheel', e => {
    e.preventDefault();
    if (e.deltaY) adjustInput(id, e.deltaY < 0 ? 1 : -1);
  }, { passive: false });
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      adjustInput(id, e.key === 'ArrowUp' ? 1 : -1);
    }
  });
});

// ── Keyboard shortcuts ──────────────────────
// Space: pause/resume · Esc: stop the session (or leave Settings)
document.addEventListener('keydown', e => {
  if (e.repeat) return;
  const running = state.view === 'focus' || state.view === 'break';
  if (e.code === 'Space' && running) {
    e.preventDefault(); // otherwise Space would also click the focused button
    playSound('button');
    pauseTimer(state.view);
  } else if (e.key === 'Escape' && running) {
    playSound('button');
    stopSession();
  } else if (e.key === 'Escape' && state.view === 'settings') {
    playSound('button');
    closeSettings();
  }
});

// ── Button wiring ───────────────────────────
document.getElementById('btn-start').addEventListener('click', () => {
  playSound('start');
  state.currentCycle = 0;
  beginFocus();
});

document.getElementById('focus-pause').addEventListener('click', () => { playSound('button'); pauseTimer('focus'); });
document.getElementById('focus-stop').addEventListener('click', () => { playSound('button'); stopSession(); });

document.getElementById('break-pause').addEventListener('click', () => { playSound('button'); pauseTimer('break'); });
document.getElementById('break-stop').addEventListener('click', () => { playSound('button'); stopSession(); });

// ── Settings navigation ─────────────────────
function openSettings() {
  state.prevView = state.view;
  // Auto-pause timer if it's running
  if ((state.view === 'focus' || state.view === 'break') && !state.isPaused) {
    state.wasRunningBeforeSettings = true;
    pauseTimer(state.view);
  } else {
    state.wasRunningBeforeSettings = false;
  }
  showView('settings');
}

function closeSettings() {
  showView(state.prevView);
  // Resume only if openSettings() paused it; a timer the user paused stays paused.
  if (state.wasRunningBeforeSettings) {
    state.wasRunningBeforeSettings = false;
    pauseTimer(state.view); // toggles isPaused off, resumes the Rust timer, fixes the button
  }
}

document.getElementById('home-settings-btn').addEventListener('click', () => { playSound('button'); openSettings(); });
document.getElementById('focus-settings-btn').addEventListener('click', () => { playSound('button'); openSettings(); });
document.getElementById('break-settings-btn').addEventListener('click', () => { playSound('button'); openSettings(); });
document.getElementById('settings-back-btn').addEventListener('click', () => { playSound('button'); closeSettings(); });

// ── Language system ─────────────────────────
function applyLang(lang) {
  state.lang = lang;
  document.documentElement.lang = lang;
  const S = STRINGS[lang];
  document.querySelectorAll('[data-i18n]').forEach(el => {
    if (el.textContent !== undefined) el.textContent = S[el.dataset.i18n] ?? el.textContent;
  });
  // Icon-only controls: translated accessible name + hover tooltip
  document.querySelectorAll('[data-i18n-label]').forEach(el => {
    const label = S[el.dataset.i18nLabel];
    if (label) { el.setAttribute('aria-label', label); el.title = label; }
  });
  // ▲/▼ adjusters: "Aumentar enfoque", "Decrease cycles"…
  const FIELD_LABEL = { 'input-focus': 'label-focus', 'input-break': 'label-break', 'input-cycles': 'label-cycles' };
  document.querySelectorAll('.btn-up, .btn-down').forEach(b => {
    const action = S[b.classList.contains('btn-up') ? 'label-increase' : 'label-decrease'];
    const label = `${action} ${S[FIELD_LABEL[b.dataset.target]].toLowerCase()}`;
    b.setAttribute('aria-label', label);
    b.title = label;
  });
  // Elements with visible text that only need a translated tooltip
  document.querySelectorAll('[data-i18n-title]').forEach(el => {
    el.title = S[el.dataset.i18nTitle] ?? el.title;
  });
  renderStats();
  renderUpdate();
  renderUnlocks();
  // Keep pause buttons in sync with current paused state
  ['focus', 'break'].forEach(v => {
    const text = document.getElementById(v + '-pause-text');
    if (text) text.textContent = state.isPaused ? S['btn-resume'] : S['btn-pause'];
  });
  // Update lang button styles
  const esBtn = document.getElementById('lang-es');
  const enBtn = document.getElementById('lang-en');
  const activeClass = ['bg-gradient-to-br', 'from-primary', 'to-primary-container', 'text-white', 'font-bold'];
  const inactiveClass = ['bg-surface-container', 'text-on-surface', 'font-medium'];
  if (lang === 'es') {
    esBtn.classList.add(...activeClass);    esBtn.classList.remove(...inactiveClass);
    enBtn.classList.remove(...activeClass); enBtn.classList.add(...inactiveClass);
  } else {
    enBtn.classList.add(...activeClass);    enBtn.classList.remove(...inactiveClass);
    esBtn.classList.remove(...activeClass); esBtn.classList.add(...inactiveClass);
  }
}

document.getElementById('lang-es').addEventListener('click', () => { playSound('button'); applyLang('es'); saveSettings(); });
document.getElementById('lang-en').addEventListener('click', () => { playSound('button'); applyLang('en'); saveSettings(); });

// Init: Spanish by default
applyLang('es');

// ── Theme system ────────────────────────────
const THEMES = {
  noqui: {
    pet:                      'img/noqui.webp',
    primary:                  '#805449',
    primaryContainer:         '#fec4b5',
    onPrimary:                '#fff7f6',
    surface:                  '#fff9ec',
    surfaceContainerLowest:   '#ffffff',
    surfaceContainerLow:      '#fbf3db',
    surfaceContainer:         '#f6eed3',
    surfaceContainerHigh:     '#f0e8cb',
    surfaceContainerHighest:  '#ebe3c2',
    tertiaryContainer:        '#fde9e8',
    onSurface:                '#37331c',
    onSurfaceVariant:         '#655f46',
    onTertiaryContainer:      '#635555',
    borderColor:              '#ffffff',
    ringTrack:                '#ebe3c2',
  },
  chloe: {
    pet:                      null, // TODO: add chloe pet
    primary:                  '#031926',
    primaryContainer:         '#7871A4',
    onPrimary:                '#F2EEF7',
    surface:                  '#A799B7',
    surfaceContainerLowest:   '#F2EEF7',
    surfaceContainerLow:      '#7871A4',
    surfaceContainer:         '#A799B7',
    surfaceContainerHigh:     '#ffff',
    surfaceContainerHighest:  '#A799B7',
    tertiaryContainer:        '#9888A5',
    onSurface:                '#031926',
    onSurfaceVariant:         '#031926',
    onTertiaryContainer:      '#F2EEF7',
    borderColor:              '#A799B7',
    ringTrack:                '#A799B7',
  },
  max: {
    pet:                      null, // TODO: add max pet
    primary:                  '#0094c6',
    primaryContainer:         '#005e7c',
    onPrimary:                '#e0f4ff',
    surface:                  '#040f16',
    surfaceContainerLowest:   '#000022',
    surfaceContainerLow:      '#001242',
    surfaceContainer:         '#001e54',
    surfaceContainerHigh:     '#002a6e',
    surfaceContainerHighest:  '#005e7c',
    tertiaryContainer:        '#001242',
    onSurface:                '#d0eef8',
    onSurfaceVariant:         '#7ab8d0',
    onTertiaryContainer:      '#7ab8d0',
    borderColor:              '#001242',
    ringTrack:                '#005e7c',
  },
  black: {
    pet:                      null, // TODO: add black pet
    primary:                  '#725ac1',
    primaryContainer:         '#8d86c9',
    onPrimary:                '#f7ece1',
    surface:                  '#15161b',
    surfaceContainerLowest:   '#18161e',
    surfaceContainerLow:      '#201e28',
    surfaceContainer:         '#282632',
    surfaceContainerHigh:     '#322f3e',
    surfaceContainerHighest:  '#3c3948',
    tertiaryContainer:        '#1a1730',
    onSurface:                '#f7ece1',
    onSurfaceVariant:         '#cac4ce',
    onTertiaryContainer:      '#cac4ce',
    borderColor:              '#201e28',
    ringTrack:                '#3c3948',
  },
  // Christmas: pine-green surfaces, gold accents, a cranberry card and a
  // cranberry "ribbon" frame on the timer views. Gold (not red) is the
  // primary so values and the brand stay readable on the dark green.
  xmas: {
    pet:                      'img/tree.svg', // tree whose lights blink (CSS inside the SVG)
    primary:                  '#e9b949', // gold
    primaryContainer:         '#b8323c', // cranberry
    onPrimary:                '#fff8e7',
    surface:                  '#14352a', // pine
    surfaceContainerLowest:   '#0d241c',
    surfaceContainerLow:      '#123026',
    surfaceContainer:         '#1b4335',
    surfaceContainerHigh:     '#21503f',
    surfaceContainerHighest:  '#2a5e4a',
    tertiaryContainer:        '#8e2430', // cranberry card
    onSurface:                '#fbf3e4', // snow cream
    onSurfaceVariant:         '#c9dccf',
    onTertiaryContainer:      '#f6dcc0',
    borderColor:              '#8e2430', // ribbon
    ringTrack:                '#2a5e4a',
  },
};

function applyTheme(name) {
  const t = THEMES[name];
  if (!t) return;

  // CSS overrides
  document.getElementById('theme-style').textContent = `
    .bg-surface                  { background-color: ${t.surface} !important; }
    .bg-surface-container-low    { background-color: ${t.surfaceContainerLow} !important; }
    .bg-surface-container-lowest { background-color: ${t.surfaceContainerLowest} !important; }
    .bg-surface-container        { background-color: ${t.surfaceContainer} !important; }
    .bg-surface-container-high   { background-color: ${t.surfaceContainerHigh} !important; }
    .bg-surface-container-highest{ background-color: ${t.surfaceContainerHighest} !important; }
    .bg-tertiary-container       { background-color: ${t.tertiaryContainer} !important; }
    .bg-primary-container        { background-color: ${t.primaryContainer} !important; }
    .text-primary                { color: ${t.primary} !important; }
    .text-on-surface             { color: ${t.onSurface} !important; }
    .text-on-surface-variant     { color: ${t.onSurfaceVariant} !important; }
    .text-on-primary             { color: ${t.onPrimary} !important; }
    .text-on-tertiary-container  { color: ${t.onTertiaryContainer} !important; }
    .from-primary                { --tw-gradient-from: ${t.primary} !important; }
    .to-primary-container        { --tw-gradient-to: ${t.primaryContainer} !important; }
    .border-white                { border-color: ${t.borderColor} !important; }
    input[type="range"]::-webkit-slider-thumb { background: ${t.primary} !important; }
    input[type="range"]::-moz-range-thumb     { background: ${t.primary} !important; }
  `;

  // SVG track circles
  document.getElementById('focus-track').setAttribute('stroke', t.ringTrack);
  document.getElementById('break-track').setAttribute('stroke', t.ringTrack);

  // Break ring (solid stroke)
  document.getElementById('break-ring').setAttribute('stroke', t.primary);

  // Focus ring gradient stops
  const stops = document.querySelectorAll('#timerGradient stop');
  if (stops[0]) stops[0].setAttribute('stop-color', t.primary);
  if (stops[1]) stops[1].setAttribute('stop-color', t.primaryContainer);

  // Pet mascot
  const petImg = document.getElementById('pet-image');
  if (t.pet) {
    petImg.src = t.pet;
    petImg.style.display = '';
  } else {
    petImg.style.display = 'none';
  }
}

// Theme button click handler
document.querySelectorAll('.theme-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    playSound('button');
    const name = btn.dataset.theme;
    applyTheme(name);

    document.querySelectorAll('.theme-btn').forEach(b => {
      b.classList.remove('bg-gradient-to-br', 'from-primary', 'to-primary-container', 'text-white', 'font-bold', 'active-theme');
      b.classList.add('bg-surface-container-high', 'text-on-surface', 'font-medium');
    });
    btn.classList.remove('bg-surface-container-high', 'text-on-surface', 'font-medium');
    btn.classList.add('bg-gradient-to-br', 'from-primary', 'to-primary-container', 'text-white', 'font-bold', 'active-theme');
    saveSettings();
  });
});

// Volume slider
document.getElementById('volume-slider').addEventListener('input', e => {
  volume = e.target.value / 100;
  saveSettings();
});

// ── Persistence ─────────────────────────────
function saveSettings() {
  localStorage.setItem('dorodoro', JSON.stringify({
    theme:     document.querySelector('.theme-btn.active-theme')?.dataset.theme ?? 'noqui',
    lang:      state.lang,
    volume:    Math.round(volume * 100),
    focusMin:  state.focusMin,
    breakMin:  state.breakMin,
    cycles:    state.cycles,
  }));
}

function loadSettings() {
  let saved;
  try { saved = JSON.parse(localStorage.getItem('dorodoro')); } catch (_) {}
  if (!saved) { applyTheme('noqui'); return; } // first launch: default theme + pet

  // Theme (a saved theme that is somehow still locked falls back to the default)
  if (saved.theme && !isThemeUnlocked(saved.theme)) saved.theme = 'noqui';
  if (saved.theme) {
    applyTheme(saved.theme);
    document.querySelectorAll('.theme-btn').forEach(b => {
      const active = b.dataset.theme === saved.theme;
      b.classList.toggle('bg-gradient-to-br',        active);
      b.classList.toggle('from-primary',             active);
      b.classList.toggle('to-primary-container',     active);
      b.classList.toggle('text-white',               active);
      b.classList.toggle('font-bold',                active);
      b.classList.toggle('active-theme',             active);
      b.classList.toggle('bg-surface-container-high',!active);
      b.classList.toggle('text-on-surface',          !active);
      b.classList.toggle('font-medium',              !active);
    });
  }

  // Language
  if (saved.lang) applyLang(saved.lang);

  // Volume
  if (saved.volume != null) {
    volume = saved.volume / 100;
    document.getElementById('volume-slider').value = saved.volume;
  }

  // Timer inputs
  function setInput(id, val, suffix) {
    const input = document.getElementById(id);
    input.dataset.value = val;
    input.value = val + suffix;
  }
  if (saved.focusMin) { state.focusMin = saved.focusMin; setInput('input-focus',  saved.focusMin, ' min'); }
  if (saved.breakMin) { state.breakMin = saved.breakMin; setInput('input-break',  saved.breakMin, ' min'); }
  if (saved.cycles)   { state.cycles   = saved.cycles;   setInput('input-cycles', saved.cycles,   '');     }
}

// ── Updates ─────────────────────────────────
// src-tauri/src/updater.rs. A failed check (offline, no release yet) is ignored.
function renderUpdate() {
  if (!state.updateVersion) return;
  const btn = document.getElementById('update-btn');
  const label = STRINGS[state.lang]['update-title'].replace('{v}', state.updateVersion);
  btn.classList.replace('hidden', 'flex');
  btn.title = label;
  btn.setAttribute('aria-label', label);
}

setTimeout(() => {
  invoke('update_check')
    .then(version => { state.updateVersion = version; renderUpdate(); })
    .catch(err => console.warn('update check failed:', err));
}, 3000); // after startup, so it never slows the first paint

document.getElementById('update-btn').addEventListener('click', async () => {
  const btn = document.getElementById('update-btn');
  const text = document.getElementById('update-text');
  const S = STRINGS[state.lang];
  btn.disabled = true;
  text.textContent = S['update-installing'];
  try {
    await invoke('update_install'); // on Windows the app exits and the installer runs
  } catch (err) {
    console.warn('update failed:', err);
    text.textContent = S['update-error'];
    btn.disabled = false;
  }
});

loadSettings();
