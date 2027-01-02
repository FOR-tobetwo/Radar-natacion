const API_URL = 'https://script.google.com/macros/s/AKfycbydcV8vvfBfH0AGbYz6msZ2uYBDqVjWv5974948hxtyoxzSkuU3tdLUzww2dovAMOiT/exec';

const CACHE_PREFIX = 'radar_natacion_v1_';
const CLUBES_SUGERIDOS = [];
const CLUBES_RELEVOS_PERMITIDOS = ['C.N. XATIVA', 'C.N. TRENCAONES ALZIRA'];
const PCT_UMBRAL_FIJO = 5;

const CLUB_ALIAS_MAP = new Map([
  ['trencaones', 'C.N. TRENCAONES ALZIRA'],
  ['c n trencaones alzira', 'C.N. TRENCAONES ALZIRA'],
  ['c n trencaones', 'C.N. TRENCAONES ALZIRA'],
  ['xativa', 'C.N. XATIVA'],
  ['c n xativa', 'C.N. XATIVA']
]);

const state = {
  view: 'nadador',
  mem: {},
  preloading: false,
  colFilters: {},
  tableSorts: [],
  selectedClub: '',
  rankIndexCache: null,
  rankIndexRef: null
};

const esc = s => String(s ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

const normTxt = s => String(s ?? '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ')
  .trim();

function canonicalClubName(raw) {
  const clean = String(raw ?? '').replace(/\s+/g, ' ').trim();
  const k = normTxt(clean);
  if (!k) return '';
  if (CLUB_ALIAS_MAP.has(k)) return CLUB_ALIAS_MAP.get(k);
  if (k.includes('trencaones')) return 'C.N. TRENCAONES ALZIRA';
  if (k === 'xativa' || k.endsWith(' xativa') || k.includes('c n xativa')) return 'C.N. XATIVA';
  return clean;
}

const normPrueba = s => String(s ?? '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/\b0+(\d+)\b/g, '$1')
  .replace(/\s+/g, ' ')
  .trim();

function extractEstiloOrden(pruebaRaw) {
  const t = normTxt(pruebaRaw);
  if (t.includes('libre')) return 1;
  if (t.includes('espalda')) return 2;
  if (t.includes('braza')) return 3;
  if (t.includes('mariposa')) return 4;
  if (t.includes('estilos') || t.includes('estados')) return 5;
  return 99;
}

function extractDistanciaOrden(pruebaRaw) {
  const m = String(pruebaRaw ?? '').match(/\b(\d{2,4})\b/);
  return m ? Number(m[1]) : 99999;
}

function extractPiscinaOrden(piscRaw) {
  const p = normPiscina(piscRaw);
  if (p === '25m') return 1;
  if (p === '50m') return 2;
  return 9;
}

const normPiscina = s => {
  const t = String(s ?? '').toLowerCase();
  if (t.includes('50')) return '50m';
  if (t.includes('25')) return '25m';
  return String(s ?? '').trim();
};

const toNum = v => {
  const n = Number(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};

const fmtCent = c => {
  const n = toNum(c);
  if (n <= 0) return '-';
  const min = Math.floor(n / 6000);
  const seg = ((n % 6000) / 100).toFixed(2).padStart(5, '0').replace('.', ',');
  return min > 0 ? `${String(min).padStart(2, '0')}:${seg}` : `${seg}s`;
};

const fmtDiffCent = diff => {
  const n = Math.round(toNum(diff));
  const sign = n < 0 ? '-' : '+';
  return `${sign}${fmtCent(Math.abs(n))}`;
};

function parseFechaMs(val) {
  const raw = String(val ?? '').trim();
  if (!raw) return null;
  const iso = raw.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
  if (iso) return Date.UTC(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
  const es = raw.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
  if (es) return Date.UTC(Number(es[3]), Number(es[2]) - 1, Number(es[1]));
  const cleaned = raw.replace(/\s+GMT.*$/i, '').trim();
  const d = new Date(cleaned || raw);
  if (Number.isNaN(d.getTime())) return null;
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
}

function isoInputToUtcMs(yyyyMmDd) {
  if (!yyyyMmDd) return null;
  const m = String(yyyyMmDd).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function fmtFechaDato(val) {
  const raw = String(val ?? '').trim();
  if (!raw) return '';
  const es = raw.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
  if (es) {
    const dd = es[1].padStart(2, '0');
    const mm = es[2].padStart(2, '0');
    const yyyy = es[3];
    if (dd === '01' && mm === '01') return yyyy;
    return `${dd}/${mm}/${yyyy}`;
  }
  const iso = raw.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
  if (iso) {
    const yyyy = iso[1];
    const mm = iso[2].padStart(2, '0');
    const dd = iso[3].padStart(2, '0');
    if (dd === '01' && mm === '01') return yyyy;
    return `${dd}/${mm}/${yyyy}`;
  }
  const cleaned = raw.replace(/\s+GMT.*$/i, '').trim();
  const d = new Date(cleaned || raw);
  if (Number.isNaN(d.getTime())) return raw;
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = String(d.getFullYear());
  if (dd === '01' && mm === '01') return yyyy;
  return `${dd}/${mm}/${yyyy}`;
}

function fmtAnioRecord(val) {
  if (val instanceof Date) return String(val.getFullYear());
  const raw = String(val ?? '').trim();
  if (!raw) return '-';
  const es = raw.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
  if (es) return es[3];
  const iso = raw.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
  if (iso) return iso[1];
  const yr = raw.match(/\b(19|20)\d{2}\b/);
  return yr ? yr[0] : raw;
}

function anioFechaMark(mark) {
  const raw = String(mark?.Fecha ?? mark?.fecha ?? '').trim();
  if (raw) {
    const es = raw.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
    if (es) return Number(es[3]);
    const iso = raw.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
    if (iso) return Number(iso[1]);
    const yrMatch = raw.match(/\b(20\d{2})\b/);
    if (yrMatch) return Number(yrMatch[1]);
  }
  const temp = String(mark?.Temporada ?? '').match(/20(\d{2})/);
  if (temp) return 2000 + Number(temp[1]);
  return null;
}

const tramoPorAnio = (anio, mark = null) => {
  const nacimiento = Number(anio);
  const anioMarca = mark ? anioFechaMark(mark) : null;
  if (Number.isFinite(nacimiento) && nacimiento > 1900 && anioMarca) {
    const edad = anioMarca - nacimiento;
    if (edad <= 12) return '12';
    if (edad === 13) return '13';
    if (edad === 14) return '14';
    if (edad === 15) return '15';
    if (edad >= 16) return 'ABS';
  }
  if (nacimiento === 2013) return '13';
  if (nacimiento === 2012) return '14';
  return 'ABS';
};

function getLugar(r) {
  return String(
    r.Lugar ?? r.Sede ?? r.Ciudad ?? r.Localidad ?? r.Campeonato ?? r.Competicion ?? ''
  ).trim() || '-';
}

function getAqua(r) {
  if (!r || typeof r !== 'object') return 0;
  const direct = r.AQUA ?? r.Aqua ?? r.aqua ?? r.Puntos_AQUA ?? r.Ptos_AQUA ?? r.AQUA_Pts ?? r.AQUA_PTS ?? r.FINA ?? r.Fina ?? r.Puntos ?? r.Ptos ?? '';
  let raw = direct;
  if (raw === '' || raw === null || raw === undefined) {
    for (const [k, v] of Object.entries(r)) {
      const kl = String(k).trim().toLowerCase().replace(/[^a-z0-9]/g, '');
      if (kl === 'aqua' || kl === 'aquapts' || kl === 'aquapuntos' || kl === 'puntosaqua' || kl === 'ptosaqua' || kl === 'fina' || kl === 'finapts') {
        if (v !== '' && v !== null && v !== undefined) {
          raw = v;
          break;
        }
      }
    }
  }
  if (typeof raw === 'object' && raw !== null) {
    raw = raw.value ?? raw.val ?? raw.pts ?? '';
  }
  const cleaned = String(raw ?? '').replace(/[^0-9,.-]/g, '').replace(',', '.');
  const n = Number(cleaned);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

function fmtAmbitoLabel(amb) {
  const s = String(amb ?? '').trim();
  const u = s.toUpperCase();
  if (u === 'AUT') return 'Autonómica';
  if (u === 'EST' || u === 'ESP') return 'Nacional';
  return s || '-';
}

function fmtFechaHoraEs(isoStr) {
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return String(isoStr || '');
  return d.toLocaleString('es-ES', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

const HEAVY_QUERY_MSG = 'La selección de filtros actual tardará un rato. ¿Quiere continuar?';

function confirmHeavyQuery(message = HEAVY_QUERY_MSG) {
  const modal = document.getElementById('radarConfirmModal');
  const msgEl = document.getElementById('radarModalMsg');
  const okBtn = document.getElementById('radarModalOk');
  const cancelBtn = document.getElementById('radarModalCancel');
  if (!modal || !okBtn || !cancelBtn) {
    try { return window.confirm(message); } catch { return true; }
  }
  if (msgEl) msgEl.textContent = message;
  modal.classList.add('open');
  return new Promise(resolve => {
    const cleanup = ans => {
      modal.classList.remove('open');
      okBtn.removeEventListener('click', onOk);
      cancelBtn.removeEventListener('click', onCancel);
      resolve(ans);
    };
    const onOk = () => {
      cleanup(true);
      setStatus('ESPERA, accediendo a la información…', false, true);
    };
    const onCancel = () => cleanup(false);
    okBtn.addEventListener('click', onOk);
    cancelBtn.addEventListener('click', onCancel);
  });
}

function setStatus(msg, isError = false, isBusy = false) {
  const el = document.getElementById('status');
  if (!el) return;
  const isWaitWarning = isError || isBusy || /espera|cargando|accediendo/i.test(String(msg || ''));
  el.textContent = msg;
  el.style.color = isWaitWarning ? '#b91c1c' : '#334155';
  el.style.fontWeight = isWaitWarning ? '700' : '400';
}

async function yieldToPaint(msg = 'ESPERA, accediendo a la información…', showResultsPlaceholder = false) {
  setStatus(msg, false, true);
  if (showResultsPlaceholder) {
    const rc = document.getElementById('resultsCard');
    if (rc && !rc.querySelector('.table-wrap')) {
      rc.innerHTML = `<div class="empty">${esc(msg)}</div>`;
    }
  }
  await new Promise(resolve => setTimeout(resolve, 0));
}

function getUmbralPct() {
  const el = document.getElementById('pctUmbral');
  if (!el) return PCT_UMBRAL_FIJO;
  const n = Number(el.value);
  return Number.isFinite(n) ? n : PCT_UMBRAL_FIJO;
}

function renderMetaBar(meta) {
  const el = document.getElementById('metaBar');
  if (!el) return;
  const cfg = (meta && meta.config) || meta || {};
  const rawRfen = cfg.ultima_chicos || cfg.ultima_chicas || '';
  const isoMatch = String(rawRfen).match(/\d{4}-\d{2}-\d{2}T[^\s)]+/);
  if (isoMatch) {
    el.textContent = `Última actualización RFEN: ${fmtFechaHoraEs(isoMatch[0])}`;
    return;
  }
  el.textContent = 'Última actualización RFEN: no disponible';
}

function readStorage(tab) {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + tab);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Date.now() - parsed.ts > 6 * 60 * 60 * 1000) return null;
    return parsed.data;
  } catch {
    return null;
  }
}

function writeStorage(tab, data) {
  try {
    localStorage.setItem(CACHE_PREFIX + tab, JSON.stringify({ ts: Date.now(), data }));
  } catch {}
}

async function fetchStaticTab(tab) {
  if (tab === 'esp') {
    await yieldToPaint('ESPERA, accediendo a la información…');
    const manifestRes = await fetch('./data/esp_manifest.json', { cache: 'no-store' });
    if (!manifestRes.ok) return null;
    const manifest = await manifestRes.json();
    const parts = Array.isArray(manifest.parts) ? manifest.parts : [];
    if (!parts.length) return null;

    const allRows = [];
    for (let i = 0; i < parts.length; i++) {
      const partFile = parts[i];
      await yieldToPaint(`ESPERA, accediendo a la información… (${i + 1}/${parts.length})`);
      const partRes = await fetch(`./data/${encodeURIComponent(partFile)}`, { cache: 'no-store' });
      if (!partRes.ok) return null;
      const partJson = await partRes.json();
      if (Array.isArray(partJson.rows)) allRows.push(...partJson.rows);
    }
    return { ok: true, rows: allRows };
  }

  const res = await fetch(`./data/${encodeURIComponent(tab)}.json`, { cache: 'no-store' });
  if (!res.ok) return null;
  return await res.json();
}

async function loadTab(tab, force = false) {
  if (!force && state.mem[tab]) return state.mem[tab];
  if (!force) {
    const cached = readStorage(tab);
    if (cached) {
      state.mem[tab] = cached;
      return cached;
    }
  }

  let json = null;
  if (!force) {
    try {
      json = await fetchStaticTab(tab);
    } catch {
      json = null;
    }
  }

  if (!json) {
    if (!API_URL || API_URL.includes('PON_AQUI')) {
      throw new Error(`No hay datos estáticos para ${tab} y falta API_URL.`);
    }
    const url = `${API_URL}${API_URL.includes('?') ? '&' : '?'}tab=${encodeURIComponent(tab)}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status} al pedir ${tab}`);
    json = await res.json();
  }

  if (json.ok === false) throw new Error(json.error || `Error en pestaña ${tab}`);
  const data = tab === 'meta' ? (json.config ? json : { ok: true, config: json }) : (json.rows || []);
  state.mem[tab] = data;
  state.rankIndexCache = null;
  if (tab !== 'esp') writeStorage(tab, data);
  return data;
}

async function ensureTabs(tabs, force = false) {
  await yieldToPaint('ESPERA, accediendo a la información…');
  for (const t of tabs) {
    await loadTab(t, force);
  }
  setStatus('Datos cargados.');
  populateDatalists();
}

function poolByAmb(amb) {
  if (amb === 'ESP') return (state.mem.esp || []).map(r => ({ ...r, _amb: 'ESP' }));
  return (state.mem.cv || []).map(r => ({ ...r, _amb: 'CV' }));
}

function poolIndividual() {
  const esp = (state.mem.esp || []).map(r => ({ ...r, _amb: 'ESP' }));
  const cv = (state.mem.cv || []).map(r => ({ ...r, _amb: 'CV' }));
  return [...esp, ...cv];
}

function athleteKey(r) {
  return String(r.RFEN_ID || '').trim() || `${normTxt(r.Nadador)}|${r.Anio}`;
}

function buildClubApiMap() {
  const byAthlete = new Map();
  const byName = new Map();
  for (const r of state.mem.clubes || []) {
    const clubApi = canonicalClubName(r.Club_API ?? '');
    if (!clubApi) continue;
    const ak = athleteKey(r);
    if (ak && !byAthlete.has(ak)) byAthlete.set(ak, clubApi);
    const nk = normTxt(r.Nadador);
    if (nk && !byName.has(nk)) byName.set(nk, clubApi);
  }
  return { byAthlete, byName };
}

function resolveClubApi(row, clubApiMap) {
  if (!clubApiMap) return '';
  const ak = athleteKey(row);
  if (ak && clubApiMap.byAthlete.has(ak)) return clubApiMap.byAthlete.get(ak);
  const nk = normTxt(row.Nadador);
  if (nk && clubApiMap.byName.has(nk)) return clubApiMap.byName.get(nk);
  return '';
}

function matchesSelectedClub(row, clubInputRaw, clubApiMap) {
  const targetCanon = normTxt(canonicalClubName(clubInputRaw));
  if (!targetCanon) return true;

  const cDb = normTxt(canonicalClubName(row.Club));
  const cApi = normTxt(canonicalClubName(row.Club_API || resolveClubApi(row, clubApiMap)));
  const cGrp = normTxt(canonicalClubName(row.Club_Grupo));
  return cDb === targetCanon || cApi === targetCanon || cGrp === targetCanon ||
    cDb.includes(targetCanon) || cApi.includes(targetCanon) || cGrp.includes(targetCanon);
}

function getAllDbClubs() {
  const map = new Map();
  const addClub = raw => {
    const canon = canonicalClubName(raw);
    const key = normTxt(canon);
    if (!key || key === 'xativa' || map.has(key)) return;
    map.set(key, canon);
  };

  for (const r of state.mem.cv || []) addClub(r.Club);
  for (const r of state.mem.esp || []) addClub(r.Club);
  for (const r of state.mem.clubes || []) addClub(r.Club_API);
  for (const sug of CLUBES_SUGERIDOS) addClub(sug);

  return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1], 'es'));
}

function getRelClubs() {
  const map = new Map();
  for (const club of CLUBES_RELEVOS_PERMITIDOS) {
    map.set(normTxt(club), club);
  }
  return [...map.entries()];
}

function bestMarkPerAthlete(rows, extraScope = '', byAqua = false) {
  const best = new Map();
  for (const r of rows) {
    const scope = extraScope || `${normPrueba(r.Prueba)}|${normPiscina(r.Piscina)}|${String(r.Genero || '').trim()}`;
    const key = `${athleteKey(r)}|${scope}`;
    const prev = best.get(key);
    const c = toNum(r.Cent);
    if (c <= 0) continue;

    if (byAqua) {
      const aq = getAqua(r);
      const prevAq = prev ? getAqua(prev) : -1;
      if (!prev || aq > prevAq || (aq === prevAq && c < toNum(prev.Cent))) {
        best.set(key, r);
      }
    } else if (!prev || c < toNum(prev.Cent)) {
      best.set(key, r);
    }
  }
  return [...best.values()];
}

function buildRankIndex(pool) {
  const groups = new Map();
  for (const r of pool) {
    const c = toNum(r.Cent);
    if (c <= 0) continue;
    const key = `${normPrueba(r.Prueba)}|${normPiscina(r.Piscina)}|${String(r.Genero || '').trim()}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }

  const buildBestPosMap = rows => {
    const best = new Map();
    for (const r of rows) {
      const c = toNum(r.Cent);
      if (c <= 0) continue;
      const ak = athleteKey(r);
      const prev = best.get(ak);
      if (!prev || c < toNum(prev.Cent)) best.set(ak, r);
    }
    const sorted = [...best.values()].sort((a, b) => toNum(a.Cent) - toNum(b.Cent));
    const posMap = new Map();
    sorted.forEach((item, idx) => {
      posMap.set(athleteKey(item), String(idx + 1));
    });
    return posMap;
  };

  const rankMaps = new Map();
  for (const [key, rows] of groups.entries()) {
    const esp = rows.filter(x => x._amb === 'ESP');
    const cv = rows.filter(x => x._amb === 'CV');
    rankMaps.set(key, {
      espInf: buildBestPosMap(esp.filter(x => [2012, 2013].includes(Number(x.Anio)))),
      espEdad: new Map([2012, 2013].map(yr => [yr, buildBestPosMap(esp.filter(x => Number(x.Anio) === yr))])),
      cvInf: buildBestPosMap(cv.filter(x => [2012, 2013].includes(Number(x.Anio)))),
      cvEdad: new Map([2012, 2013].map(yr => [yr, buildBestPosMap(cv.filter(x => Number(x.Anio) === yr))]))
    });
  }
  return rankMaps;
}

function getCachedRankIndex() {
  const ref = `${(state.mem.esp || []).length}|${(state.mem.cv || []).length}`;
  if (state.rankIndexCache && state.rankIndexRef === ref) {
    return state.rankIndexCache;
  }
  const idx = buildRankIndex(poolIndividual());
  state.rankIndexCache = idx;
  state.rankIndexRef = ref;
  return idx;
}

function calcFourRanksFast(mark, rankIndex) {
  const key = `${normPrueba(mark.Prueba)}|${normPiscina(mark.Piscina)}|${String(mark.Genero || '').trim()}`;
  const entry = rankIndex.get(key);
  if (!entry) return { espInf: '-', espEdad: '-', cvInf: '-', cvEdad: '-' };
  const ak = athleteKey(mark);
  const yr = Number(mark.Anio);
  return {
    espInf: entry.espInf.get(ak) || '-',
    espEdad: entry.espEdad.get(yr)?.get(ak) || '-',
    cvInf: entry.cvInf.get(ak) || '-',
    cvEdad: entry.cvEdad.get(yr)?.get(ak) || '-'
  };
}

function formatRankBadgeHtml(val) {
  const n = Number(String(val ?? '').trim());
  const txt = esc(val ?? '-');
  if (n === 1) return `<span class="rank-medal rank-1">${txt}</span>`;
  if (n === 2) return `<span class="rank-medal rank-2">${txt}</span>`;
  if (n === 3) return `<span class="rank-medal rank-3">${txt}</span>`;
  if (n > 0 && n <= 10) return `<span class="rank-top10">${txt}</span>`;
  return txt;
}

function populateDatalists() {
  const nadDl = document.getElementById('dlNadadores');
  const prDl = document.getElementById('dlPruebas');
  const clubDl = document.getElementById('dlClubes');
  const relClubDl = document.getElementById('dlClubesRel');

  if (clubDl) {
    const clubs = getAllDbClubs();
    clubDl.innerHTML = clubs.map(([, label]) => `<option value="${esc(label)}"></option>`).join('');
  }

  if (relClubDl) {
    const relClubs = getRelClubs();
    relClubDl.innerHTML = relClubs.map(([, label]) => `<option value="${esc(label)}"></option>`).join('');
  }

  const pool = poolIndividual();
  if (nadDl && pool.length) {
    const mapNames = new Map();
    for (const r of pool) {
      const raw = String(r.Nadador || '').trim();
      const key = normTxt(raw);
      if (key && !mapNames.has(key)) mapNames.set(key, raw);
    }
    const nombres = [...mapNames.values()].sort((a, b) => a.localeCompare(b, 'es'));
    nadDl.innerHTML = nombres.map(n => `<option value="${esc(n)}"></option>`).join('');
  }

  if (prDl && pool.length) {
    const pruebas = [...new Set(pool.map(r => String(r.Prueba || '').replace(/\s+/g, ' ').trim()).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, 'es'));
    prDl.innerHTML = pruebas.map(p => `<option value="${esc(p)}"></option>`).join('');
  }
}

async function preloadForFilters() {
  if (state.preloading) return;
  state.preloading = true;
  try {
    await yieldToPaint('ESPERA, accediendo a la información…');
    await loadTab('cv');
    populateDatalists();
    await loadTab('esp');
    populateDatalists();
    await loadTab('clubes').catch(() => null);
    populateDatalists();
    setStatus('Datos cargados.');
    if (state.view === 'top3') {
      document.getElementById('btnGo')?.click();
    }
  } catch {
    setStatus('Listo.');
  } finally {
    state.preloading = false;
  }
}

function matchesMultiFilter(hayRaw, filterRaw) {
  const raw = String(filterRaw ?? '').trim();
  if (!raw) return true;
  const terms = raw.split(',').map(t => normTxt(t)).filter(Boolean);
  if (!terms.length) return true;
  const hay = normTxt(hayRaw);
  return terms.some(term => hay.includes(term));
}

function renderExcelTable({ columns, rows, topHtml = '', summaryFn = null, pageSize = 250 }) {
  const container = document.getElementById('resultsCard');
  state.colFilters = {};
  state.tableSorts = [];

  const sortOptionsHtml = `<option value="">(ninguno)</option>` +
    columns.map(c => `<option value="${esc(c.key)}">${esc(c.label.replace(/\n/g, ' '))}</option>`).join('');

  const thead = `<tr><th class="col-nowrap" style="text-align:center;">#</th>${columns.map(c => {
    let filterHtml = '';
    if (c.filterable) {
      if (c.filterType === 'select' && Array.isArray(c.options)) {
        filterHtml = `<select class="th-filter" data-col-filter="${esc(c.key)}">
          ${c.options.map(o => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join('')}
        </select>`;
      } else {
        filterHtml = `<input class="th-filter" data-col-filter="${esc(c.key)}" placeholder="Filtrar (ej. libre,braza)" />`;
      }
    }
    const labelHtml = c.labelHtml
      ? c.labelHtml
      : esc(c.label).replace(/\n/g, '<br />');
    const nowrapCls = c.nowrap ? ' class="col-nowrap"' : '';
    return `<th${nowrapCls}${c.align ? ` style="text-align:${c.align}"` : ''}>
      <div class="th-sort" data-sort="${esc(c.key)}">${labelHtml}<span class="sort-arrow"></span></div>
      ${filterHtml}
    </th>`;
  }).join('')}</tr>`;

  container.innerHTML = `
    ${topHtml}
    <div class="sort-panel" id="sortPanel">
      <strong>Ordenar por:</strong>
      <select id="sortKey1">${sortOptionsHtml}</select>
      <select id="sortDir1"><option value="asc">Asc ▲</option><option value="desc">Desc ▼</option></select>
      <select id="sortKey2">${sortOptionsHtml}</select>
      <select id="sortDir2"><option value="asc">Asc ▲</option><option value="desc">Desc ▼</option></select>
      <select id="sortKey3">${sortOptionsHtml}</select>
      <select id="sortDir3"><option value="asc">Asc ▲</option><option value="desc">Desc ▼</option></select>
      <button class="ghost" id="btnApplySort" type="button">Aplicar orden</button>
      <button class="ghost" id="btnEstiloDistPis" type="button" title="Estilo → Distancia → Piscina">Estilo + Dist + Piscina</button>
      <button class="ghost" id="btnClearSort" type="button">Quitar orden</button>
      <span class="sort-hint" style="color:#b91c1c;font-weight:700;">Tip: Shift+clic en cabecera añade criterio; comas en filtros concatenan valores.</span>
    </div>
    <div class="controls" style="margin-bottom:8px;">
      <button class="ghost" id="btnResetCols" type="button">Limpiar filtros de columnas</button>
      <span id="rowCountLabel" style="font-size:12px;color:#b91c1c;font-weight:700">0 filas</span>
      <span id="summaryLabel" style="font-size:12px;color:#b91c1c;font-weight:700"></span>
      <button class="ghost" id="btnShowMore" type="button" style="display:none;">Mostrar siguientes 250</button>
      <button class="ghost" id="btnShowAll" type="button" style="display:none;">Mostrar todas</button>
    </div>
    <div class="table-wrap"><table><thead>${thead}</thead><tbody id="excelTbody"></tbody></table></div>`;

  const tbodyEl = document.getElementById('excelTbody');
  const countEl = document.getElementById('rowCountLabel');
  const summaryEl = document.getElementById('summaryLabel');
  const btnMore = document.getElementById('btnShowMore');
  const btnAll = document.getElementById('btnShowAll');
  let shownLimit = pageSize;

  if (btnMore) {
    btnMore.onclick = () => {
      shownLimit = (shownLimit ?? rows.length) + pageSize;
      drawBody();
    };
  }
  if (btnAll) {
    btnAll.onclick = () => {
      shownLimit = null;
      drawBody();
    };
  }

  function syncSortPanelInputs() {
    for (let i = 0; i < 3; i++) {
      const kEl = document.getElementById(`sortKey${i + 1}`);
      const dEl = document.getElementById(`sortDir${i + 1}`);
      if (!kEl || !dEl) continue;
      const item = state.tableSorts[i];
      kEl.value = item ? item.key : '';
      dEl.value = item ? item.dir : 'asc';
    }
  }

  function updateArrows() {
    container.querySelectorAll('th[data-sort], .th-sort[data-sort]').forEach(el => {
      const key = el.dataset.sort;
      const arrow = el.querySelector('.sort-arrow');
      if (!arrow) return;
      const idx = state.tableSorts.findIndex(s => s.key === key);
      if (idx >= 0) {
        const dirSym = state.tableSorts[idx].dir === 'asc' ? '▲' : '▼';
        arrow.textContent = state.tableSorts.length > 1 ? ` ${idx + 1}${dirSym}` : ` ${dirSym}`;
      } else {
        arrow.textContent = '';
      }
    });
  }

  function getSortTuple(row, col, key) {
    if (key === 'pr') {
      const prRaw = row.Prueba ?? col.val(row);
      return {
        estilo: extractEstiloOrden(prRaw),
        dist: extractDistanciaOrden(prRaw),
        txt: String(prRaw ?? '')
      };
    }
    if (key === 'pis') {
      return { pis: extractPiscinaOrden(row.Piscina ?? col.val(row)) };
    }
    const v = col.sortVal ? col.sortVal(row) : col.val(row);
    return { val: v };
  }

  function compareTuples(a, b, key, dir) {
    const mul = dir === 'desc' ? -1 : 1;
    if (key === 'pr') {
      if (a.estilo !== b.estilo) return (a.estilo - b.estilo) * mul;
      if (a.dist !== b.dist) return (a.dist - b.dist) * mul;
      return a.txt.localeCompare(b.txt, 'es') * mul;
    }
    if (key === 'pis') {
      return (a.pis - b.pis) * mul;
    }
    const va = a.val;
    const vb = b.val;
    if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * mul;
    return String(va ?? '').localeCompare(String(vb ?? ''), 'es') * mul;
  }

  function drawBody() {
    let list = rows.filter(r => {
      for (const c of columns) {
        if (!c.filterable) continue;
        const fv = state.colFilters[c.key];
        if (!fv || fv === 'ALL') continue;
        if (c.filterType === 'select') {
          const val = c.filterVal ? c.filterVal(r) : String(c.val(r) ?? '');
          if (val !== fv) return false;
        } else {
          const hay = c.filterVal ? c.filterVal(r) : c.val(r);
          if (!matchesMultiFilter(hay, fv)) return false;
        }
      }
      return true;
    });

    if (state.tableSorts.length) {
      const activeCols = state.tableSorts
        .map(s => ({ ...s, col: columns.find(c => c.key === s.key) }))
        .filter(x => x.col);

      if (activeCols.length) {
        const decorated = list.map((r, idx) => ({
          r,
          idx,
          tuples: activeCols.map(x => getSortTuple(r, x.col, x.key))
        }));

        decorated.sort((a, b) => {
          for (let i = 0; i < activeCols.length; i++) {
            const cmp = compareTuples(a.tuples[i], b.tuples[i], activeCols[i].key, activeCols[i].dir);
            if (cmp !== 0) return cmp;
          }
          return a.idx - b.idx;
        });

        list = decorated.map(d => d.r);
      }
    }

    const total = list.length;
    const limit = shownLimit ?? total;
    const visibleList = list.slice(0, limit);

    if (countEl) {
      countEl.textContent = total > visibleList.length
        ? `Mostrando ${visibleList.length} de ${total} filas`
        : `${total} filas`;
    }
    if (summaryEl) {
      summaryEl.textContent = typeof summaryFn === 'function' ? summaryFn(list) : '';
    }
    if (btnMore && btnAll) {
      const remaining = total - visibleList.length;
      if (remaining > 0) {
        const step = Math.min(pageSize, remaining);
        btnMore.textContent = `Mostrar siguientes ${step}`;
        btnMore.style.display = '';
        btnAll.textContent = `Mostrar todas (${total})`;
        btnAll.style.display = '';
      } else {
        btnMore.style.display = 'none';
        btnAll.style.display = 'none';
      }
    }
    updateArrows();

    tbodyEl.innerHTML = visibleList.length
      ? visibleList.map((r, idx) => `<tr><td class="col-nowrap" style="text-align:center;color:#64748b;font-weight:600;">${idx + 1}</td>${columns.map(c => {
          const nowrapCls = c.nowrap ? ' class="col-nowrap"' : '';
          return `<td${nowrapCls}${c.align ? ` style="text-align:${c.align}"` : ''}>${c.html ? c.html(r) : esc(c.val(r))}</td>`;
        }).join('')}</tr>`).join('')
      : `<tr><td colspan="${columns.length + 1}">Sin resultados con estos filtros.</td></tr>`;
  }

  document.getElementById('btnApplySort').onclick = () => {
    shownLimit = pageSize;
    const next = [];
    for (let i = 0; i < 3; i++) {
      const k = document.getElementById(`sortKey${i + 1}`)?.value || '';
      const d = document.getElementById(`sortDir${i + 1}`)?.value || 'asc';
      if (k && !next.some(s => s.key === k)) next.push({ key: k, dir: d });
    }
    state.tableSorts = next;
    drawBody();
  };

  document.getElementById('btnEstiloDistPis').onclick = () => {
    shownLimit = pageSize;
    const next = [];
    if (columns.some(c => c.key === 'pr')) next.push({ key: 'pr', dir: 'asc' });
    if (columns.some(c => c.key === 'pis')) next.push({ key: 'pis', dir: 'asc' });
    state.tableSorts = next;
    syncSortPanelInputs();
    drawBody();
  };

  document.getElementById('btnClearSort').onclick = () => {
    shownLimit = pageSize;
    state.tableSorts = [];
    syncSortPanelInputs();
    drawBody();
  };

  document.getElementById('btnResetCols').onclick = () => {
    shownLimit = pageSize;
    state.colFilters = {};
    container.querySelectorAll('[data-col-filter]').forEach(el => {
      el.value = el.tagName === 'SELECT' ? 'ALL' : '';
    });
    drawBody();
  };

  container.querySelectorAll('[data-col-filter]').forEach(el => {
    const handler = () => {
      state.colFilters[el.dataset.colFilter] = el.value;
      shownLimit = pageSize;
      drawBody();
    };
    el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', handler);
  });

  container.querySelectorAll('[data-sort]').forEach(th => {
    th.onclick = ev => {
      const key = th.dataset.sort;
      const existingIdx = state.tableSorts.findIndex(s => s.key === key);
      if (ev.shiftKey) {
        if (existingIdx >= 0) {
          state.tableSorts[existingIdx].dir = state.tableSorts[existingIdx].dir === 'asc' ? 'desc' : 'asc';
        } else if (state.tableSorts.length < 3) {
          state.tableSorts.push({ key, dir: 'asc' });
        }
      } else if (existingIdx === 0 && state.tableSorts.length === 1) {
        state.tableSorts[0].dir = state.tableSorts[0].dir === 'asc' ? 'desc' : 'asc';
      } else {
        state.tableSorts = [{ key, dir: 'asc' }];
      }
      syncSortPanelInputs();
      drawBody();
    };
  });

  drawBody();
}

function evalMinima(mark, ambito, umbralPct) {
  const mins = state.mem.minimas || [];
  const m = mins.find(x =>
    String(x.Ambito || '').trim() === ambito &&
    normPrueba(x.Prueba) === normPrueba(mark.Prueba) &&
    normPiscina(x.Piscina) === normPiscina(mark.Piscina) &&
    String(x.Genero || '').trim() === String(mark.Genero || '').trim() &&
    String(x.Anio_O_Cat || '').trim() === String(mark.Anio || '').trim()
  );
  if (!m) return { kind: 'none', badge: '<span class="badge">Sin mínima</span>', meta: '-' };

  const esManual = /manual/i.test(String(mark.Crono || ''));
  const exigeElec = ambito === 'EST' || /electr/i.test(String(m.Notas || ''));
  if (esManual && exigeElec) {
    return { kind: 'bad', badge: '<span class="badge bad">MANUAL excluido</span>', meta: `Mín ${esc(m.Marca_Minima)}` };
  }

  const minCent = toNum(m.Cent_Minima);
  const c = toNum(mark.Cent);
  if (minCent <= 0 || c <= 0) return { kind: 'none', badge: '-', meta: '-' };

  const diffCent = c - minCent;
  const diffTxt = fmtDiffCent(diffCent);

  if (c <= minCent) return { kind: 'ok', badge: `<span class="badge ok">SUPERADA (${diffTxt})</span>`, meta: `Mín ${esc(m.Marca_Minima)}` };
  const pct = (diffCent / minCent) * 100;
  if (pct <= umbralPct) return { kind: 'near', badge: `<span class="badge near">Próxima (${diffTxt})</span>`, meta: `Mín ${esc(m.Marca_Minima)}` };
  return { kind: 'none', badge: `<span class="badge">${diffTxt}</span>`, meta: `Mín ${esc(m.Marca_Minima)}` };
}

function matchAmbitoRecord(rawAmb, target) {
  const a = normTxt(rawAmb);
  if (target === 'AUT') return a === 'aut' || a === 'mma' || a === 'cv' || a.includes('autonom');
  if (target === 'EST') return a === 'est' || a === 'esp' || a.includes('estatal') || a.includes('nacional');
  return false;
}

const STOP_HOLDER_TOKENS = new Set([
  'de', 'del', 'la', 'las', 'el', 'los', 'y', 'cn', 'c', 'club', 'natacion', 'valenciano', 'valenciana'
]);

function holderNameTokens(raw) {
  const cleaned = normTxt(String(raw ?? '').replace(/\([^)]*\)/g, ' '));
  return cleaned.split(' ').filter(t => t.length >= 2 && !STOP_HOLDER_TOKENS.has(t));
}

function matchesHolderName(holderRaw, qNorm) {
  if (!qNorm) return false;
  const holderClean = normTxt(String(holderRaw ?? '').replace(/\([^)]*\)/g, ' '));
  if (!holderClean) return false;
  if (holderClean === qNorm || holderClean.includes(qNorm) || qNorm.includes(holderClean)) return true;

  const hTokens = holderNameTokens(holderRaw);
  const qTokens = holderNameTokens(qNorm);
  if (!hTokens.length || !qTokens.length) return false;
  if (hTokens.every(t => qTokens.includes(t)) || qTokens.every(t => hTokens.includes(t))) return true;

  const firstMatch = hTokens[0] === qTokens[0];
  const hSet = new Set(hTokens.slice(1));
  const qSet = new Set(qTokens.slice(1));
  if (firstMatch && [...hSet].some(t => qSet.has(t))) return true;
  if (hTokens.length === 1 && qTokens.includes(hTokens[0])) return true;
  return false;
}

function pickBestRecord(recs, ambito, mark, cat) {
  const candidates = recs.filter(r =>
    matchAmbitoRecord(r.Ambito, ambito) &&
    normPrueba(r.Prueba) === normPrueba(mark.Prueba) &&
    normPiscina(r.Piscina) === normPiscina(mark.Piscina) &&
    String(r.Genero || '').trim() === String(mark.Genero || '').trim() &&
    (!cat || String(r.Anio_O_Cat || '').trim() === cat)
  );
  if (!candidates.length) return null;
  candidates.sort((a, b) => (parseFechaMs(b.Fecha) ?? 0) - (parseFechaMs(a.Fecha) ?? 0));
  return candidates[0];
}

function getRecordsVigentesMark(mark) {
  const recs = state.mem.records || [];
  const startTramo = tramoPorAnio(mark.Anio, mark);
  const nadNorm = normTxt(mark.Nadador);
  const c = toNum(mark.Cent);
  const items = [];

  const escalones = ['12', '13', '14', '15', 'ABS'];
  let startIdx = escalones.indexOf(startTramo);
  if (startIdx < 0) startIdx = escalones.indexOf('ABS');

  const catsToCheck = new Set(escalones.slice(startIdx));
  for (const r of recs) {
    if (
      normPrueba(r.Prueba) === normPrueba(mark.Prueba) &&
      normPiscina(r.Piscina) === normPiscina(mark.Piscina) &&
      String(r.Genero || '').trim() === String(mark.Genero || '').trim() &&
      ['12', '13'].includes(String(r.Anio_O_Cat || '').trim()) &&
      matchesHolderName(r.Nadador_O_Club, nadNorm)
    ) {
      catsToCheck.add(String(r.Anio_O_Cat).trim());
    }
  }

  const orderedCats = escalones.filter(cat => catsToCheck.has(cat));

  for (const cat of orderedCats) {
    const recAut = pickBestRecord(recs, 'AUT', mark, cat);
    const recEst = pickBestRecord(recs, 'EST', mark, cat);

    if (recAut) {
      const recCent = toNum(recAut.Cent_Record);
      const diffCent = recCent > 0 ? c - recCent : 0;
      const holder = String(recAut.Nadador_O_Club || '').trim();
      const ostenta = matchesHolderName(holder, nadNorm);
      const superado = ostenta || (recCent > 0 && c <= recCent);
      items.push({ ambito: 'AUT', cat: recAut.Anio_O_Cat || cat, diffCent, ostenta, superado, rec: recAut });
      if (!superado && !ostenta) break;
    }

    if (recEst) {
      const recCent = toNum(recEst.Cent_Record);
      const diffCent = recCent > 0 ? c - recCent : 0;
      const holder = String(recEst.Nadador_O_Club || '').trim();
      const ostenta = matchesHolderName(holder, nadNorm);
      const superado = ostenta || (recCent > 0 && c <= recCent);
      items.push({ ambito: 'EST', cat: recEst.Anio_O_Cat || cat, diffCent, ostenta, superado, rec: recEst });
      if (!superado && !ostenta) break;
    }
  }

  const heldForMark = recs.filter(r =>
    normPrueba(r.Prueba) === normPrueba(mark.Prueba) &&
    normPiscina(r.Piscina) === normPiscina(mark.Piscina) &&
    String(r.Genero || '').trim() === String(mark.Genero || '').trim() &&
    ['12', '13'].includes(String(r.Anio_O_Cat || '').trim()) &&
    matchesHolderName(r.Nadador_O_Club, nadNorm)
  );
  for (const hr of heldForMark) {
    const already = items.some(it =>
      it.rec === hr || (
        matchAmbitoRecord(hr.Ambito, it.ambito) &&
        String(it.cat) === String(hr.Anio_O_Cat) &&
        String(it.rec.Marca_Record) === String(hr.Marca_Record)
      )
    );
    if (!already) {
      const amb = matchAmbitoRecord(hr.Ambito, 'AUT') ? 'AUT' : 'EST';
      const recCent = toNum(hr.Cent_Record);
      const diffCent = recCent > 0 ? c - recCent : 0;
      items.push({ ambito: amb, cat: hr.Anio_O_Cat, diffCent, ostenta: true, superado: true, rec: hr });
    }
  }

  if (!items.length) {
    const fallback = pickBestRecord(recs, 'AUT', mark, '') || pickBestRecord(recs, 'EST', mark, '');
    if (fallback) {
      const amb = matchAmbitoRecord(fallback.Ambito, 'AUT') ? 'AUT' : 'EST';
      const recCent = toNum(fallback.Cent_Record);
      const diffCent = recCent > 0 ? c - recCent : 0;
      const holder = String(fallback.Nadador_O_Club || '').trim();
      const ostenta = matchesHolderName(holder, nadNorm);
      const superado = ostenta || (recCent > 0 && c <= recCent);
      items.push({ ambito: amb, cat: fallback.Anio_O_Cat || startTramo, diffCent, ostenta, superado, rec: fallback });
    }
  }
  return items;
}

function getRecordsOstentadosPorNadador(qNorm, marks = []) {
  if (!qNorm) return [];
  const recs = state.mem.records || [];
  const byName = recs.filter(r => matchesHolderName(r.Nadador_O_Club, qNorm));
  if (byName.length) return byName;

  const uniqueNames = [...new Set((marks || []).map(m => normTxt(m.Nadador)).filter(Boolean))];
  if (!uniqueNames.length) return [];
  return recs.filter(r => uniqueNames.some(n => matchesHolderName(r.Nadador_O_Club, n)));
}

function compararRelevoReal(def, sex, sumaCent) {
  const sources = [
    { name: 'RFEN', rows: state.mem.relevos_rfen || [] },
    { name: 'FNCV', rows: state.mem.relevos_fncv || [] },
    { name: 'Clubes', rows: state.mem.relevos_club || [] }
  ];

  for (const src of sources) {
    const refs = src.rows
      .filter(r =>
        normPrueba(r.Prueba) === normPrueba(def.nombre) &&
        normPiscina(r.Piscina) === def.pisc &&
        String(r.Genero || '').trim() === sex &&
        toNum(r.Cent) > 0
      )
      .sort((a, b) => toNum(a.Cent) - toNum(b.Cent));

    if (!refs.length) continue;

    const last = refs[refs.length - 1];
    const lastCent = toNum(last.Cent);
    const pos = refs.filter(r => toNum(r.Cent) < sumaCent).length + 1;

    if (sumaCent <= lastCent) {
      return { label: `#${pos} / ${refs.length + 1} (${src.name})`, detail: `Dentro del listado ${src.name} (último: ${fmtCent(lastCent)})` };
    }

    const diff = sumaCent - lastCent;
    return { label: `Fuera de TOP ${refs.length} (${src.name})`, detail: `Último (#${refs.length}): ${fmtCent(lastCent)} · +${fmtCent(diff)} atrás` };
  }

  return { label: '-', detail: 'Sin listado de referencia' };
}

const ESTADO_OPTIONS = [
  { value: 'ALL', label: 'Todos' },
  { value: 'ok', label: 'SUPERADA' },
  { value: 'near', label: 'Próxima' },
  { value: 'bad', label: 'MANUAL excluido' },
  { value: 'none', label: 'Sin mínima / resto' }
];

const AMB_SELECT_HTML = `
  <select id="selAmb">
    <option value="CV" selected>CV</option>
    <option value="ESP">ESP</option>
  </select>`;

const SEX_SELECT_HTML = `
  <select id="selSex">
    <option value="ALL">Sexo (M+F)</option>
    <option value="M">M</option>
    <option value="F">F</option>
  </select>`;

const CLUB_INPUT_HTML = `
  <label>Club:
    <input id="qClub" list="dlClubes" autocomplete="off" value="${esc(state.selectedClub)}" placeholder="Escribe o elige club" style="min-width:230px" />
  </label>
  <datalist id="dlClubes"></datalist>`;

function bindClubInput(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.oninput = () => { state.selectedClub = el.value; };
}

function renderFilters() {
  const f = document.getElementById('filtersCard');

  if (state.view === 'nadador') {
    f.innerHTML = `
      <div class="controls">
        ${AMB_SELECT_HTML}
        <label>Nadador:
          <input id="qNad" list="dlNadadores" autocomplete="off" placeholder="Escribe o elige de la lista" style="min-width:260px" />
        </label>
        <datalist id="dlNadadores"></datalist>
        ${CLUB_INPUT_HTML}
        ${SEX_SELECT_HTML}
        <button class="primary" id="btnGo">Buscar mejores marcas</button>
      </div>`;
    populateDatalists();
    bindClubInput('qClub');

    document.getElementById('btnGo').onclick = async () => {
      try {
        await yieldToPaint('ESPERA, accediendo a la información…', true);
        await ensureTabs(['esp', 'cv', 'clubes']);
        await yieldToPaint('ESPERA, accediendo a la información…', false);

        const clubApiMap = buildClubApiMap();
        const amb = document.getElementById('selAmb').value;
        const clubRaw = document.getElementById('qClub')?.value || '';
        const q = normTxt(document.getElementById('qNad').value);
        if (!q && !String(clubRaw || '').trim()) {
          const ok = await confirmHeavyQuery();
          if (!ok) { setStatus('Consulta cancelada.'); return; }
        }
        const sex = document.getElementById('selSex')?.value || 'ALL';
        const pool = poolByAmb(amb);
        const filtered = pool.filter(r =>
          matchesSelectedClub(r, clubRaw, clubApiMap) &&
          (!q || normTxt(r.Nadador).includes(q)) &&
          (sex === 'ALL' || String(r.Genero || '').trim() === sex)
        );
        const rankIndex = getCachedRankIndex();
        const bestRows = bestMarkPerAthlete(filtered).map(r => ({
          ...r,
          Club: canonicalClubName(r.Club) || r.Club,
          _rk: calcFourRanksFast(r, rankIndex),
          _lugar: getLugar(r),
          _aqua: getAqua(r),
          _fec: fmtFechaDato(r.Fecha),
          _ms: parseFechaMs(r.Fecha) ?? 0
        }));
        if (!bestRows.length) {
          document.getElementById('resultsCard').innerHTML = '<div class="empty">Sin coincidencias.</div>';
          setStatus('Datos cargados.');
          return;
        }
        renderExcelTable({
          rows: bestRows,
          columns: [
            { key: 'nad', label: 'Nadador', val: r => r.Nadador, filterable: true },
            { key: 'club', label: 'Club', val: r => r.Club, filterable: true },
            { key: 'anio', nowrap: true, label: 'Año', val: r => r.Anio, sortVal: r => toNum(r.Anio), filterable: true },
            { key: 'pr', label: 'Prueba', val: r => r.Prueba, filterable: true },
            { key: 'pis', nowrap: true, label: 'Piscina', val: r => normPiscina(r.Piscina), filterable: true, filterType: 'select', options: [{ value: 'ALL', label: 'Todas' }, { value: '25m', label: '25m' }, { value: '50m', label: '50m' }] },
            { key: 'marca', label: 'Mejor marca', val: r => r.Marca, sortVal: r => toNum(r.Cent), html: r => `<strong>${esc(r.Marca)}</strong>` },
            { key: 'ce', align: 'center', label: 'Posición\nCV Edad', val: r => r._rk.cvEdad, sortVal: r => toNum(r._rk.cvEdad) || 99999, html: r => formatRankBadgeHtml(r._rk.cvEdad) },
            { key: 'ci', align: 'center', label: 'Posición\nCV 2012+13', val: r => r._rk.cvInf, sortVal: r => toNum(r._rk.cvInf) || 99999, html: r => formatRankBadgeHtml(r._rk.cvInf) },
            { key: 'ee', align: 'center', label: 'Posición\nESP Edad', val: r => r._rk.espEdad, sortVal: r => toNum(r._rk.espEdad) || 99999, html: r => formatRankBadgeHtml(r._rk.espEdad) },
            { key: 'ei', align: 'center', label: 'Posición\nESP 2012+13', val: r => r._rk.espInf, sortVal: r => toNum(r._rk.espInf) || 99999, html: r => formatRankBadgeHtml(r._rk.espInf) },
            { key: 'aqua', label: 'AQUA', val: r => r._aqua || '-', sortVal: r => r._aqua, filterable: true },
            { key: 'crono', label: 'Crono', val: r => r.Crono, filterable: true },
            { key: 'fec', nowrap: true, label: 'Fecha', val: r => r._fec, sortVal: r => r._ms ?? (parseFechaMs(r.Fecha) ?? 0), filterable: true },
            { key: 'lugar', label: 'Lugar', val: r => r._lugar, filterable: true }
          ]
        });
        setStatus('Datos cargados.');
      } catch (e) { setStatus(e.message, true); }
    };
  } else if (state.view === 'topx') {
    f.innerHTML = `
      <div class="controls">
        ${AMB_SELECT_HTML}
        <label>Selecciona tu prueba:
          <input id="txPr" list="dlPruebas" autocomplete="off" placeholder="Elige o escribe prueba" style="min-width:170px" />
        </label>
        <datalist id="dlPruebas"></datalist>
        <select id="txPis"><option>25m</option><option>50m</option></select>
        <select id="txSex"><option>M</option><option>F</option></select>
        <select id="txEdad"><option value="ALL">2012+2013</option><option value="2012">2012 (15 años)</option><option value="2013">2013 (14 años)</option></select>
        <label>TOP X: <input id="txN" type="number" value="20" min="1" max="60" style="width:70px" /></label>
        <button class="primary" id="btnGo">Filtrar</button>
      </div>`;
    populateDatalists();
    document.getElementById('btnGo').onclick = async () => {
      try {
        await yieldToPaint('ESPERA, accediendo a la información…', true);
        await ensureTabs(['esp', 'cv']);
        const amb = document.getElementById('selAmb').value;
        const pr = normPrueba(document.getElementById('txPr').value || 'Braza 050');
        const pis = document.getElementById('txPis').value;
        const sex = document.getElementById('txSex').value;
        const edad = document.getElementById('txEdad').value;
        const n = Math.min(60, Math.max(1, Number(document.getElementById('txN').value || 20)));

        const filtered = poolByAmb(amb).filter(r =>
          normPrueba(r.Prueba) === pr &&
          normPiscina(r.Piscina) === pis &&
          String(r.Genero || '').trim() === sex &&
          (edad === 'ALL' || String(r.Anio) === edad)
        );

        const rows = bestMarkPerAthlete(filtered, `${pr}|${pis}|${sex}`)
          .sort((a, b) => toNum(a.Cent) - toNum(b.Cent))
          .slice(0, n)
          .map((r, i) => ({
            ...r,
            Club: canonicalClubName(r.Club) || r.Club,
            _pos: i + 1,
            _fec: fmtFechaDato(r.Fecha),
            _lugar: getLugar(r),
            _aqua: getAqua(r)
          }));

        renderExcelTable({
          rows,
          columns: [
            { key: 'pos', label: '#', val: r => r._pos, sortVal: r => r._pos },
            { key: 'nad', label: 'Nadador', val: r => r.Nadador, filterable: true },
            { key: 'club', label: 'Club', val: r => r.Club, filterable: true },
            { key: 'anio', nowrap: true, label: 'Año', val: r => r.Anio, sortVal: r => toNum(r.Anio), filterable: true },
            { key: 'marca', label: 'Marca', val: r => r.Marca, sortVal: r => toNum(r.Cent), html: r => `<strong>${esc(r.Marca)}</strong>` },
            { key: 'aqua', label: 'AQUA', val: r => r._aqua || '-', sortVal: r => r._aqua, filterable: true },
            { key: 'crono', label: 'Crono', val: r => r.Crono, filterable: true },
            { key: 'fec', nowrap: true, label: 'Fecha', val: r => r._fec, filterable: true },
            { key: 'lugar', label: 'Lugar', val: r => r._lugar, filterable: true }
          ]
        });
      } catch (e) { setStatus(e.message, true); }
    };
  } else if (state.view === 'top3') {
    f.innerHTML = `
      <div class="controls">
        ${AMB_SELECT_HTML}
        <select id="t3Sex"><option>M</option><option>F</option></select>
        <select id="t3Anio">
          <option value="ALL">2012+2013</option>
          <option value="2012">2012 (15 años)</option>
          <option value="2013">2013 (14 años)</option>
        </select>
        <button class="primary" id="btnGo">Ver TOP 3</button>
      </div>
      <div class="sub-panel">
        <h4>Filtros opcionales por piscina y rango de fechas</h4>
        <div class="controls" style="margin-bottom:8px;">
          <label><input type="checkbox" id="t3Use25" /> Activar filtro 25m</label>
          <label>Desde: <input id="t3From25" type="date" /></label>
          <label>Hasta: <input id="t3To25" type="date" /></label>
        </div>
        <div class="controls" style="margin-bottom:8px;">
          <label><input type="checkbox" id="t3Use50" /> Activar filtro 50m</label>
          <label>Desde: <input id="t3From50" type="date" /></label>
          <label>Hasta: <input id="t3To50" type="date" /></label>
        </div>
        <div class="controls">
          <label>
            <input type="checkbox" id="t3CesaAqua" />
            Aplicar criterio CESA (combinar 50m + 25m y ordenar por mejor AQUA)
          </label>
        </div>
      </div>`;

    const chkCesa = document.getElementById('t3CesaAqua');
    chkCesa.onchange = () => {
      if (chkCesa.checked) {
        document.getElementById('t3From50').value = '2026-07-01';
        document.getElementById('t3To50').value = '2026-12-31';
        document.getElementById('t3From25').value = '2026-10-01';
        document.getElementById('t3To25').value = '2026-12-31';
        document.getElementById('t3Use50').checked = true;
        document.getElementById('t3Use25').checked = true;
        document.getElementById('btnGo').click();
      } else {
        document.getElementById('t3Use50').checked = false;
        document.getElementById('t3Use25').checked = false;
      }
    };

    const runTop3 = async () => {
      try {
        await yieldToPaint('ESPERA, accediendo a la información…', true);
        await ensureTabs(['esp', 'cv']);
        const amb = document.getElementById('selAmb').value;
        const sex = document.getElementById('t3Sex').value;
        const anio = document.getElementById('t3Anio').value;
        const use25 = document.getElementById('t3Use25').checked;
        const from25 = isoInputToUtcMs(document.getElementById('t3From25').value);
        const to25 = isoInputToUtcMs(document.getElementById('t3To25').value);
        const use50 = document.getElementById('t3Use50').checked;
        const from50 = isoInputToUtcMs(document.getElementById('t3From50').value);
        const to50 = isoInputToUtcMs(document.getElementById('t3To50').value);
        const cesaAqua = document.getElementById('t3CesaAqua').checked;

        const pool = poolByAmb(amb).filter(r =>
          String(r.Genero || '').trim() === sex &&
          (anio === 'ALL' || String(r.Anio) === anio)
        );
        const rows = pool.filter(r => {
          const pisc = normPiscina(r.Piscina);
          const ms = parseFechaMs(r.Fecha);
          if (pisc === '25m' && use25) {
            if (ms === null || (from25 !== null && ms < from25) || (to25 !== null && ms > to25)) return false;
          }
          if (pisc === '50m' && use50) {
            if (ms === null || (from50 !== null && ms < from50) || (to50 !== null && ms > to50)) return false;
          }
          return true;
        });

        const medals = ['1.', '2.', '3.'];
        const groups = new Map();
        for (const r of rows) {
          const k = cesaAqua ? normPrueba(r.Prueba) : `${normPrueba(r.Prueba)}|${normPiscina(r.Piscina)}`;
          if (!groups.has(k)) groups.set(k, []);
          groups.get(k).push(r);
        }

        const estiloOrder = prRaw => {
          const t = normTxt(prRaw);
          if (t.includes('estilos') || t.includes('estados')) return 1;
          if (t.includes('mariposa')) return 2;
          if (t.includes('braza')) return 3;
          if (t.includes('espalda')) return 4;
          if (t.includes('libre')) return 5;
          return 99;
        };

        const estiloLabel = prRaw => {
          const t = normTxt(prRaw);
          if (t.includes('estilos') || t.includes('estados')) return 'Estilos';
          if (t.includes('mariposa')) return 'Mariposa';
          if (t.includes('braza')) return 'Braza';
          if (t.includes('espalda')) return 'Espalda';
          if (t.includes('libre')) return 'Libre';
          return 'Otras pruebas';
        };

        const distOrder = prRaw => {
          const d = extractDistanciaOrden(prRaw);
          const seq = [50, 100, 200, 400, 800, 1500];
          const idx = seq.indexOf(d);
          return idx >= 0 ? idx : 100 + d;
        };

        const piscOrder = piscRaw => {
          const p = normPiscina(piscRaw);
          if (p === '50m') return 1;
          if (p === '25m') return 2;
          return 9;
        };

        const entries = [...groups.entries()]
          .map(([k, list]) => {
            const [prueba, piscLabel] = cesaAqua ? [k, '50m+25m (AQUA)'] : k.split('|');
            const top3 = bestMarkPerAthlete(list, `${k}|${sex}|${anio}|${amb}`, cesaAqua)
              .sort((a, b) => cesaAqua ? (getAqua(b) - getAqua(a) || toNum(a.Cent) - toNum(b.Cent)) : (toNum(a.Cent) - toNum(b.Cent)))
              .slice(0, 3);
            const piscNorm = cesaAqua ? 'ALL' : normPiscina(piscLabel);
            const cardHtml = `
              <div class="top3-card">
                <div class="top3-head"><h4>${esc(prueba)}</h4><span class="top3-pis">${esc(piscLabel)}</span></div>
                ${top3.map((x, i) => `
                  <div class="top3-row">
                    <span class="top3-pos">${formatRankBadgeHtml(i + 1)}</span>
                    <div>
                      <strong>${esc(x.Nadador)}</strong>
                      <span class="top3-club">${esc(canonicalClubName(x.Club) || x.Club)} · ${esc(x.Anio)} · ${esc(normPiscina(x.Piscina))}</span>
                      <span class="top3-club">${esc(getLugar(x))}${fmtFechaDato(x.Fecha) ? ` · ${esc(fmtFechaDato(x.Fecha))}` : ''}</span>
                    </div>
                    <div class="top3-mark">${esc(x.Marca)}<span class="top3-aqua">${getAqua(x) ? `${getAqua(x)} ptos AQUA` : '-'}</span></div>
                  </div>`).join('')}
              </div>`;
            return {
              estiloRank: estiloOrder(prueba),
              estiloName: estiloLabel(prueba),
              distRank: distOrder(prueba),
              piscRank: piscOrder(piscNorm),
              piscNorm,
              prueba,
              cardHtml
            };
          })
          .sort((a, b) =>
            (a.estiloRank - b.estiloRank) ||
            (a.distRank - b.distRank) ||
            (a.piscRank - b.piscRank) ||
            a.prueba.localeCompare(b.prueba, 'es')
          );

        const byEstilo = new Map();
        for (const item of entries) {
          if (!byEstilo.has(item.estiloName)) byEstilo.set(item.estiloName, []);
          byEstilo.get(item.estiloName).push(item);
        }

        const sectionsHtml = [...byEstilo.entries()].map(([estiloName, items]) => {
          const piscGroups = cesaAqua
            ? [['50m+25m (AQUA)', items]]
            : ['50m', '25m']
                .map(p => [p, items.filter(x => x.piscNorm === p)])
                .filter(([, arr]) => arr.length > 0);

          const rowsHtml = piscGroups.map(([pLabel, arr]) => `
            <div class="top3-style-row" style="margin-bottom:12px;">
              <div style="font-size:12px;font-weight:700;color:#475569;margin:0 0 6px 2px;">${esc(estiloName)} · ${esc(pLabel)}</div>
              <div class="top3-list" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:12px;">
                ${arr.map(x => x.cardHtml).join('')}
              </div>
            </div>`).join('');

          return `
            <section class="top3-style-section" style="margin-bottom:20px;">
              <h3 style="margin:0 0 8px 0;padding-bottom:4px;border-bottom:1px solid #cbd5e1;">${esc(estiloName)}</h3>
              ${rowsHtml}
            </section>`;
        }).join('');

        document.getElementById('resultsCard').innerHTML = sectionsHtml
          ? `<div class="top3-sections">${sectionsHtml}</div>`
          : '<div class="empty">Sin resultados para esos filtros.</div>';
        setStatus('Datos cargados.');
      } catch (e) { setStatus(e.message, true); }
    };

    document.getElementById('btnGo').onclick = runTop3;
    runTop3();
  } else if (state.view === 'radar') {
    f.innerHTML = `
      <div class="controls" style="align-items:center;gap:10px;">
        ${AMB_SELECT_HTML}
        <label>Nadador:
          <input id="rNad" list="dlNadadores" autocomplete="off" placeholder="Escribe o elige de la lista" style="min-width:260px" />
        </label>
        <datalist id="dlNadadores"></datalist>
        ${CLUB_INPUT_HTML}
        <select id="rEdad">
          <option value="ALL">2012+2013</option>
          <option value="2012">2012 (15 años)</option>
          <option value="2013">2013 (14 años)</option>
        </select>
        ${SEX_SELECT_HTML}
        <div style="display:flex;flex-direction:column;gap:4px;">
          <label><input type="checkbox" id="rSoloAut" /> Solo mínima Autonómica superada</label>
          <label><input type="checkbox" id="rSoloEst" /> Solo mínima Nacional superada</label>
        </div>
        <button class="primary" id="btnGo">Analizar</button>
      </div>`;
    populateDatalists();
    bindClubInput('qClub');

    document.getElementById('btnGo').onclick = async () => {
      try {
        await yieldToPaint('ESPERA, accediendo a la información…', true);
        await ensureTabs(['esp', 'cv', 'clubes', 'minimas', 'records']);
        await yieldToPaint('ESPERA, accediendo a la información…', false);

        const clubApiMap = buildClubApiMap();
        const amb = document.getElementById('selAmb').value;
        const clubRaw = document.getElementById('qClub')?.value || '';
        const qRaw = document.getElementById('rNad').value.trim();
        if (!qRaw && !String(clubRaw || '').trim()) {
          const ok = await confirmHeavyQuery();
          if (!ok) { setStatus('Análisis cancelado.'); return; }
          await yieldToPaint('ESPERA, accediendo a la información…', true);
        }
        const q = normTxt(qRaw);
        const edad = document.getElementById('rEdad').value;
        const umbral = getUmbralPct();
        const soloAut = document.getElementById('rSoloAut').checked;
        const soloEst = document.getElementById('rSoloEst').checked;

        const sex = document.getElementById('selSex')?.value || 'ALL';
        const filtered = poolByAmb(amb).filter(r =>
          matchesSelectedClub(r, clubRaw, clubApiMap) &&
          (!q || normTxt(r.Nadador).includes(q)) &&
          (edad === 'ALL' || String(r.Anio) === edad) &&
          (sex === 'ALL' || String(r.Genero || '').trim() === sex)
        );
        const marks = bestMarkPerAthlete(filtered).map(m => ({
          ...m,
          _aut: evalMinima(m, 'AUT', umbral),
          _est: evalMinima(m, 'EST', umbral),
          _recItems: getRecordsVigentesMark(m),
          _aqua: getAqua(m),
          _lugar: getLugar(m),
          _fec: fmtFechaDato(m.Fecha)
        })).filter(m => (!soloAut || m._aut.kind === 'ok') && (!soloEst || m._est.kind === 'ok'));

        const heldRecs = getRecordsOstentadosPorNadador(q, marks);
        const recsLoaded = (state.mem.records || []).length;
        const holderBanner = q
          ? `<div class="holder-box">
              <strong>Récords vigentes que ostenta ${esc(qRaw)}:</strong>
              ${heldRecs.length
                ? heldRecs.map(r => `<span class="badge rec">${esc(fmtAmbitoLabel(r.Ambito))} ${esc(r.Anio_O_Cat)} · ${esc(r.Prueba)} (${esc(r.Piscina)}) · ${esc(r.Marca_Record)}</span>`).join(' ')
                : `Ninguno registrado en la tabla de récords vigentes (filas cargadas: ${recsLoaded}).`}
            </div>`
          : '';

        renderExcelTable({
          topHtml: holderBanner,
          rows: marks,
          summaryFn: list => {
            const autOk = list.filter(x => x._aut?.kind === 'ok').length;
            const estOk = list.filter(x => x._est?.kind === 'ok').length;
            const estManual = list.filter(x => x._est?.kind === 'bad').length;
            return `· AUT superada: ${autOk} · EST superada: ${estOk} · EST manual excluido: ${estManual}`;
          },
          columns: [
            { key: 'nad', label: 'Nadador', val: r => `${r.Nadador} (${r.Anio})`, filterable: true, html: r => `<span class="cell-nad-wrap">${esc(r.Nadador)}<span class="cell-nad-year">${esc(r.Anio)}</span></span>` },
            { key: 'pr', label: 'Prueba', val: r => `${r.Prueba} · ${normPiscina(r.Piscina)}`, filterable: true, html: r => `<span class="cell-pr-wrap">${esc(r.Prueba)}<span class="cell-pr-pis">${esc(normPiscina(r.Piscina))}</span></span>` },
            { key: 'marca', label: 'Marca', val: r => r.Marca, sortVal: r => toNum(r.Cent), html: r => `<strong>${esc(r.Marca)}</strong> <span style="color:#64748b">(${esc(r.Crono)})</span>` },
            { key: 'aqua', label: 'AQUA', val: r => r._aqua || '-', sortVal: r => r._aqua, filterable: true },
            { key: 'fec', nowrap: true, label: 'Fecha', val: r => r._fec, filterable: true },
            { key: 'lugar', label: 'Lugar', val: r => r._lugar, filterable: true },
            { key: 'aut', label: 'Autonómica', val: r => r._aut.meta, filterable: true, filterType: 'select', filterVal: r => r._aut.kind, options: ESTADO_OPTIONS, html: r => `${r._aut.badge}<div style="font-size:11px;color:#64748b">${r._aut.meta}</div>` },
            { key: 'est', label: 'Nacional', val: r => r._est.meta, filterable: true, filterType: 'select', filterVal: r => r._est.kind, options: ESTADO_OPTIONS, html: r => `${r._est.badge}<div style="font-size:11px;color:#64748b">${r._est.meta}</div>` },
            {
              key: 'rec',
              label: 'Récords vigentes',
              val: r => r._recItems.map(h => `${fmtAmbitoLabel(h.ambito)} ${h.cat} ${h.rec.Nadador_O_Club} ${h.ostenta ? 'OSTENTA' : ''}`).join(' | ') || '-',
              filterable: true,
              html: r => r._recItems.length
                ? r._recItems.map(h => {
                    const diffTxt = toNum(h.rec.Cent_Record) > 0 ? ` (${fmtDiffCent(h.diffCent)})` : '';
                    const ambLbl = fmtAmbitoLabel(h.ambito);
                    const tag = h.ostenta ? `OSTENTA ${ambLbl} ${h.cat}` : (h.superado ? `BATE ${ambLbl} ${h.cat}${diffTxt}` : `Ref ${ambLbl} ${h.cat}${diffTxt}`);
                    return `<div class="rec-item"><span class="badge ${h.superado ? 'rec' : ''}">${esc(tag)}</span><span class="rec-line">${esc(h.rec.Marca_Record)} · <strong>${esc(h.rec.Nadador_O_Club)}</strong> (${esc(fmtAnioRecord(h.rec.Fecha))})</span></div>`;
                  }).join('')
                : '-'
            }
          ]
        });
        setStatus('Datos cargados.');
      } catch (e) { setStatus(e.message, true); }
    };
  } else if (state.view === 'aut') {
    f.innerHTML = `
      <div class="controls">
        <label>Nadador:
          <input id="aNad" list="dlNadadores" autocomplete="off" placeholder="Escribe o elige de la lista" style="min-width:260px" />
        </label>
        <datalist id="dlNadadores"></datalist>
        ${CLUB_INPUT_HTML}
        ${SEX_SELECT_HTML}
        <button class="primary" id="btnGo">Ver acceso al Autonómico</button>
      </div>`;
    populateDatalists();
    bindClubInput('qClub');

    document.getElementById('btnGo').onclick = async () => {
      try {
        await yieldToPaint('ESPERA, accediendo a la información…', true);
        await ensureTabs(['cv', 'clubes', 'minimas']);
        const clubApiMap = buildClubApiMap();
        const q = normTxt(document.getElementById('aNad').value);
        const clubRaw = document.getElementById('qClub')?.value || '';
        const umbral = getUmbralPct();
        const sex = document.getElementById('selSex')?.value || 'ALL';
        const filtered = (state.mem.cv || []).filter(r =>
          matchesSelectedClub(r, clubRaw, clubApiMap) &&
          (!q || normTxt(r.Nadador).includes(q)) &&
          (sex === 'ALL' || String(r.Genero || '').trim() === sex)
        );
        const rows = bestMarkPerAthlete(filtered).map(r => ({
          ...r,
          _st: evalMinima(r, 'AUT', umbral),
          _aqua: getAqua(r),
          _lugar: getLugar(r),
          _fec: fmtFechaDato(r.Fecha)
        }));
        renderExcelTable({
          rows,
          columns: [
            { key: 'nad', label: 'Nadador', val: r => r.Nadador, filterable: true },
            { key: 'pr', label: 'Prueba', val: r => r.Prueba, filterable: true },
            { key: 'pis', nowrap: true, label: 'Piscina', val: r => normPiscina(r.Piscina), filterable: true, filterType: 'select', options: [{ value: 'ALL', label: 'Todas' }, { value: '25m', label: '25m' }, { value: '50m', label: '50m' }] },
            { key: 'marca', label: 'Marca', val: r => r.Marca, sortVal: r => toNum(r.Cent), html: r => `<strong>${esc(r.Marca)}</strong>` },
            { key: 'aqua', label: 'AQUA', val: r => r._aqua || '-', sortVal: r => r._aqua, filterable: true },
            { key: 'crono', label: 'Crono', val: r => r.Crono, filterable: true },
            { key: 'fec', nowrap: true, label: 'Fecha', val: r => r._fec, filterable: true },
            { key: 'lugar', label: 'Lugar', val: r => r._lugar, filterable: true },
            { key: 'est', label: 'Estado Autonómica', val: r => r._st.meta, filterable: true, filterType: 'select', filterVal: r => r._st.kind, options: ESTADO_OPTIONS, html: r => r._st.badge },
            { key: 'ref', label: 'Referencia', val: r => r._st.meta, filterable: true }
          ]
        });
      } catch (e) { setStatus(e.message, true); }
    };
  } else if (state.view === 'nacional') {
    f.innerHTML = `
      <div class="controls">
        ${AMB_SELECT_HTML}
        ${CLUB_INPUT_HTML}
        <select id="nEdad">
          <option value="ALL">2012+2013</option>
          <option value="2012">2012 (15 años)</option>
          <option value="2013">2013 (14 años)</option>
        </select>
        <select id="nSex">
          <option value="ALL">Sexo (M+F)</option>
          <option value="M">M</option>
          <option value="F">F</option>
        </select>
        <select id="nModo">
          <option value="nadador">Por nadador (25m / 50m / Ambas)</option>
          <option value="prueba">Por prueba y piscina (cupo)</option>
        </select>
        <select id="nPis">
          <option value="ALL">Todas piscinas</option>
          <option value="25m">Solo 25m</option>
          <option value="50m">Solo 50m</option>
          <option value="BOTH">Ambas (25m y 50m)</option>
        </select>
        <label id="nCupoWrap" style="display:none;">Cupo / Límite:
          <input id="nCupo" type="number" min="0" value="0" style="width:72px" title="0 = sin límite" />
        </label>
        <button class="primary" id="btnGo">Calcular listas</button>
      </div>`;
    populateDatalists();
    bindClubInput('qClub');

    const modoSel = document.getElementById('nModo');
    const cupoWrap = document.getElementById('nCupoWrap');
    const pisSel = document.getElementById('nPis');
    const syncModoUi = () => {
      const isPrueba = modoSel.value === 'prueba';
      cupoWrap.style.display = isPrueba ? '' : 'none';
      if (pisSel) {
        const bothOpt = pisSel.querySelector('option[value="BOTH"]');
        if (bothOpt) bothOpt.textContent = isPrueba ? 'Ambas juntas (25m+50m)' : 'Ambas (25m y 50m)';
      }
    };
    modoSel.onchange = syncModoUi;
    syncModoUi();

    document.getElementById('btnGo').onclick = async () => {
      try {
        await yieldToPaint('ESPERA, accediendo a la información…', true);
        await ensureTabs(['esp', 'cv', 'clubes', 'minimas']);
        await yieldToPaint('ESPERA, accediendo a la información…', false);

        const clubApiMap = buildClubApiMap();
        const amb = document.getElementById('selAmb').value;
        const clubRaw = document.getElementById('qClub')?.value || '';
        const edad = document.getElementById('nEdad').value;
        const sex = document.getElementById('nSex').value;
        if (!String(clubRaw || '').trim() && sex === 'ALL') {
          const ok = await confirmHeavyQuery();
          if (!ok) { setStatus('Cálculo cancelado.'); return; }
        }
        const modo = document.getElementById('nModo').value;
        const pisFilter = document.getElementById('nPis').value;
        const cupo = Math.max(0, Number(document.getElementById('nCupo')?.value || 0));
        const umbral = getUmbralPct();

        const filtered = poolByAmb(amb).filter(r =>
          matchesSelectedClub(r, clubRaw, clubApiMap) &&
          (edad === 'ALL' || String(r.Anio) === edad) &&
          (sex === 'ALL' || String(r.Genero || '').trim() === sex)
        );

        const estOkMarks = bestMarkPerAthlete(filtered)
          .map(m => ({ ...m, _est: evalMinima(m, 'EST', umbral) }))
          .filter(m => m._est.kind === 'ok');

        if (!estOkMarks.length) {
          document.getElementById('resultsCard').innerHTML = '<div class="empty">Ninguna marca supera la mínima Nacional (electrónico) con estos filtros.</div>';
          setStatus('Datos cargados.');
          return;
        }

        if (modo === 'nadador') {
          const byAth = new Map();
          for (const m of estOkMarks) {
            const ak = athleteKey(m);
            if (!byAth.has(ak)) {
              byAth.set(ak, {
                Nadador: m.Nadador,
                Club: canonicalClubName(m.Club) || m.Club,
                Anio: m.Anio,
                Genero: String(m.Genero || '').trim(),
                min25: 0,
                min50: 0,
                pr25: new Set(),
                pr50: new Set(),
                prUnicas: new Set()
              });
            }
            const item = byAth.get(ak);
            const p = normPiscina(m.Piscina);
            const prNorm = normPrueba(m.Prueba);
            item.prUnicas.add(prNorm);
            if (p === '25m') { item.min25 += 1; item.pr25.add(m.Prueba); }
            else if (p === '50m') { item.min50 += 1; item.pr50.add(m.Prueba); }
          }

          let rows = [...byAth.values()].map(x => ({
            ...x,
            minTotal: x.min25 + x.min50,
            unicas: x.prUnicas.size,
            detalle25: [...x.pr25].sort((a, b) => a.localeCompare(b, 'es')).join(', ') || '-',
            detalle50: [...x.pr50].sort((a, b) => a.localeCompare(b, 'es')).join(', ') || '-'
          }));

          if (pisFilter === '25m') rows = rows.filter(r => r.min25 > 0);
          else if (pisFilter === '50m') rows = rows.filter(r => r.min50 > 0);
          else if (pisFilter === 'BOTH') rows = rows.filter(r => r.min25 > 0 && r.min50 > 0);

          rows.sort((a, b) => (b.minTotal - a.minTotal) || a.Nadador.localeCompare(b.Nadador, 'es'));

          renderExcelTable({
            rows,
            summaryFn: list => {
              const solo25 = list.filter(x => x.min25 > 0 && x.min50 === 0).length;
              const solo50 = list.filter(x => x.min50 > 0 && x.min25 === 0).length;
              const ambas = list.filter(x => x.min25 > 0 && x.min50 > 0).length;
              return `· Nadadores: ${list.length} · Solo 25m: ${solo25} · Solo 50m: ${solo50} · Ambas: ${ambas}`;
            },
            columns: [
              { key: 'nad', label: 'Nadador', val: r => r.Nadador, filterable: true },
              { key: 'club', label: 'Club', val: r => r.Club, filterable: true },
              { key: 'anio', align: 'center', nowrap: true, label: 'Año', val: r => r.Anio, sortVal: r => toNum(r.Anio), filterable: true },
              { key: 'sex', align: 'center', nowrap: true, label: 'Sexo', val: r => r.Genero, filterable: true, filterType: 'select', options: [{ value: 'ALL', label: 'Todos' }, { value: 'M', label: 'M' }, { value: 'F', label: 'F' }] },
              { key: 'uni', align: 'center', nowrap: true, label: 'Pruebas\núnicas', val: r => r.unicas, sortVal: r => r.unicas, html: r => `<strong>${r.unicas}</strong>` },
              { key: 'm25', align: 'center', nowrap: true, label: 'Mín. 25m', val: r => r.min25, sortVal: r => r.min25 },
              { key: 'm50', align: 'center', nowrap: true, label: 'Mín. 50m', val: r => r.min50, sortVal: r => r.min50 },
              { key: 'tot', align: 'center', nowrap: true, label: 'Total\n(25+50)', val: r => r.minTotal, sortVal: r => r.minTotal },
              { key: 'd25', label: 'Pruebas 25m', val: r => r.detalle25, filterable: true },
              { key: 'd50', label: 'Pruebas 50m', val: r => r.detalle50, filterable: true }
            ]
          });
        } else {
          const byPrueba = new Map();
          for (const m of estOkMarks) {
            const p = normPiscina(m.Piscina);
            const g = String(m.Genero || '').trim();
            const key = `${normPrueba(m.Prueba)}|${g}`;
            if (!byPrueba.has(key)) {
              byPrueba.set(key, {
                Prueba: String(m.Prueba || '').replace(/\s+/g, ' ').trim(),
                Genero: g,
                c25: 0,
                c50: 0,
                ath25: new Set(),
                ath50: new Set(),
                athBoth: new Set()
              });
            }
            const item = byPrueba.get(key);
            const ak = athleteKey(m);
            item.athBoth.add(ak);
            if (p === '25m') { item.c25 += 1; item.ath25.add(ak); }
            else if (p === '50m') { item.c50 += 1; item.ath50.add(ak); }
          }

          let rows = [...byPrueba.values()].map(x => {
            const totalMarks = x.c25 + x.c50;
            const totalUnicos = x.athBoth.size;
            const countRef = pisFilter === '25m' ? x.ath25.size : (pisFilter === '50m' ? x.ath50.size : totalUnicos);
            let estadoHtml = '-';
            let estadoTxt = '-';
            if (cupo > 0) {
              const diff = countRef - cupo;
              if (diff < 0) { estadoTxt = `En cupo (${diff})`; estadoHtml = `<span class="badge ok">En cupo (${countRef}/${cupo})</span>`; }
              else if (diff === 0) { estadoTxt = `En límite (0)`; estadoHtml = `<span class="badge near">En límite (${countRef}/${cupo})</span>`; }
              else { estadoTxt = `Excede (+${diff})`; estadoHtml = `<span class="badge bad">Excede (+${diff})</span>`; }
            }
            return { ...x, totalMarks, totalUnicos, countRef, estadoTxt, estadoHtml };
          });

          if (pisFilter === '25m') rows = rows.filter(r => r.c25 > 0);
          else if (pisFilter === '50m') rows = rows.filter(r => r.c50 > 0);

          rows.sort((a, b) =>
            extractEstiloOrden(a.Prueba) - extractEstiloOrden(b.Prueba) ||
            extractDistanciaOrden(a.Prueba) - extractDistanciaOrden(b.Prueba) ||
            a.Genero.localeCompare(b.Genero, 'es')
          );

          renderExcelTable({
            rows,
            summaryFn: list => {
              const sum25 = list.reduce((acc, x) => acc + x.c25, 0);
              const sum50 = list.reduce((acc, x) => acc + x.c50, 0);
              return `· Pruebas: ${list.length} · Mínimas 25m: ${sum25} · Mínimas 50m: ${sum50} · Total: ${sum25 + sum50}`;
            },
            columns: [
              { key: 'pr', label: 'Prueba', val: r => r.Prueba, filterable: true },
              { key: 'sex', align: 'center', nowrap: true, label: 'Sexo', val: r => r.Genero, filterable: true, filterType: 'select', options: [{ value: 'ALL', label: 'Todos' }, { value: 'M', label: 'M' }, { value: 'F', label: 'F' }] },
              { key: 'uni', align: 'center', nowrap: true, label: 'Nadadores\núnicos', val: r => r.totalUnicos, sortVal: r => r.totalUnicos, html: r => `<strong>${r.totalUnicos}</strong>` },
              { key: 'c25', align: 'center', nowrap: true, label: 'Mín. 25m', val: r => r.c25, sortVal: r => r.c25 },
              { key: 'c50', align: 'center', nowrap: true, label: 'Mín. 50m', val: r => r.c50, sortVal: r => r.c50 },
              { key: 'tot', align: 'center', nowrap: true, label: 'Ambas\n(25+50)', val: r => r.totalMarks, sortVal: r => r.totalMarks },
              { key: 'est', align: 'center', label: cupo > 0 ? `Estado cupo\n(${cupo})` : 'Estado cupo', val: r => r.estadoTxt, html: r => r.estadoHtml }
            ]
          });
        }
        setStatus('Datos cargados.');
      } catch (e) { setStatus(e.message, true); }
    };
  } else if (state.view === 'relevos') {
    f.innerHTML = `
      <div class="controls">
        <label>Club:
          <input id="relClub" list="dlClubesRel" autocomplete="off" value="" placeholder="C.N. XATIVA o C.N. TRENCAONES ALZIRA" style="min-width:260px" />
        </label>
        <datalist id="dlClubesRel"></datalist>
        <select id="relSex"><option>M</option><option>F</option></select>
        <button class="primary" id="btnGo">Calcular relevos</button>
      </div>`;
    populateDatalists();
    document.getElementById('btnGo').onclick = async () => {
      try {
        await yieldToPaint('ESPERA, accediendo a la información…', true);
        await ensureTabs(['cv', 'esp', 'clubes', 'relevos_club', 'relevos_fncv', 'relevos_rfen']);
        populateDatalists();
        const clubRaw = document.getElementById('relClub').value;
        const targetCanon = normTxt(canonicalClubName(clubRaw));
        const sex = document.getElementById('relSex').value;
        const pool = (state.mem.clubes || []).filter(r => {
          if (String(r.Genero || '').trim() !== sex) return false;
          if (!targetCanon) return true;
          const cApi = normTxt(canonicalClubName(r.Club_API));
          const cGrp = normTxt(canonicalClubName(r.Club_Grupo));
          return cApi === targetCanon || cGrp === targetCanon;
        });
        const defs = [
          { nombre: '4x50 Libre', pisc: '25m', postas: ['Libre 050', 'Libre 050', 'Libre 050', 'Libre 050'] },
          { nombre: '4x100 Libre', pisc: '25m', postas: ['Libre 100', 'Libre 100', 'Libre 100', 'Libre 100'] },
          { nombre: '4x200 Libre', pisc: '25m', postas: ['Libre 200', 'Libre 200', 'Libre 200', 'Libre 200'] },
          { nombre: '4x100 Estilos', pisc: '25m', postas: ['Espalda 100', 'Braza 100', 'Mariposa 100', 'Libre 100'] }
        ];
        const comp = [], incomp = [];
        for (const d of defs) {
          const usados = new Set(), elegidos = [], faltan = [];
          for (const pr of d.postas) {
            const cand = pool
              .filter(s => normPiscina(s.Piscina) === d.pisc && normPrueba(s.Prueba) === normPrueba(pr) && !usados.has(athleteKey(s)))
              .sort((a, b) => toNum(a.Cent) - toNum(b.Cent))[0];
            if (cand) { usados.add(athleteKey(cand)); elegidos.push(cand); }
            else { faltan.push(pr); }
          }
          if (elegidos.length === 4) {
            const suma = elegidos.reduce((acc, x) => acc + toNum(x.Cent), 0);
            const cmp = compararRelevoReal(d, sex, suma);
            comp.push(`<tr>
              <td><strong>${esc(d.nombre)}</strong> (${d.pisc})</td>
              <td><strong>${fmtCent(suma)}</strong></td>
              <td><div><strong>${esc(cmp.label)}</strong></div><div style="font-size:11px;color:#64748b">${esc(cmp.detail)}</div></td>
              <td>${elegidos.map(e => `${esc(e.Nadador)} (${esc(e.Marca)} · ${esc(getLugar(e))})`).join(' · ')}</td>
            </tr>`);
          } else {
            incomp.push(`<tr><td>${esc(d.nombre)} (${d.pisc})</td><td>Faltan ${4 - elegidos.length} postas (${esc(faltan.join(', '))})</td></tr>`);
          }
        }
        document.getElementById('resultsCard').innerHTML = `
          <h3>Relevos completos (comparativa vs listados reales)</h3>
          <div class="table-wrap"><table><thead><tr><th>Relevo</th><th>Suma</th><th>Referencia real</th><th>Alineación</th></tr></thead><tbody>${
            comp.join('') || '<tr><td colspan="4">Ningún relevo completo con este filtro.</td></tr>'
          }</tbody></table></div>
          <details>
            <summary>Relevos incompletos (${incomp.length})</summary>
            <div class="table-wrap"><table><thead><tr><th>Relevo</th><th>Motivo</th></tr></thead><tbody>${
              incomp.join('') || '<tr><td colspan="2">Todos completos.</td></tr>'
            }</tbody></table></div>
          </details>`;
      } catch (e) { setStatus(e.message, true); }
    };
  } else if (state.view === 'historicos') {
    f.innerHTML = `
      <div class="controls">
        ${AMB_SELECT_HTML}
        <label>Nadador:
          <input id="hNad" list="dlNadadores" autocomplete="off" placeholder="Escribe o elige de la lista" style="min-width:260px" />
        </label>
        <datalist id="dlNadadores"></datalist>
        ${SEX_SELECT_HTML}
        <button class="primary" id="btnGo">Ver evolución</button>
      </div>`;
    populateDatalists();
    document.getElementById('btnGo').onclick = async () => {
      try {
        await yieldToPaint('ESPERA, accediendo a la información…', true);
        await ensureTabs(['esp', 'cv']);
        const amb = document.getElementById('selAmb').value;
        const q = normTxt(document.getElementById('hNad').value);
        if (!q) {
          const ok = await confirmHeavyQuery();
          if (!ok) { setStatus('Consulta cancelada.'); return; }
        }
        const sex = document.getElementById('selSex')?.value || 'ALL';
        const rows = poolByAmb(amb)
          .filter(r => (!q || normTxt(r.Nadador).includes(q)) && (sex === 'ALL' || String(r.Genero || '').trim() === sex))
          .map(r => ({ ...r, _ms: parseFechaMs(r.Fecha) ?? 0, _fec: fmtFechaDato(r.Fecha), _lugar: getLugar(r), _aqua: getAqua(r) }))
          .sort((a, b) =>
            normPrueba(a.Prueba).localeCompare(normPrueba(b.Prueba), 'es') ||
            normPiscina(a.Piscina).localeCompare(normPiscina(b.Piscina), 'es') ||
            (a._ms - b._ms)
          )
          ;

        if (!rows.length) {
          document.getElementById('resultsCard').innerHTML = '<div class="empty">Sin registros históricos para ese filtro.</div>';
          return;
        }

        renderExcelTable({
          rows,
          columns: [
            { key: 'pr', label: 'Prueba', val: r => r.Prueba, filterable: true },
            { key: 'pis', nowrap: true, label: 'Piscina', val: r => normPiscina(r.Piscina), filterable: true, filterType: 'select', options: [{ value: 'ALL', label: 'Todas' }, { value: '25m', label: '25m' }, { value: '50m', label: '50m' }] },
            { key: 'fec', label: 'Fecha', val: r => r._fec, sortVal: r => r._ms, filterable: true },
            { key: 'nad', label: 'Nadador', val: r => r.Nadador, filterable: true },
            { key: 'marca', label: 'Marca', val: r => r.Marca, sortVal: r => toNum(r.Cent), html: r => `<strong>${esc(r.Marca)}</strong>` },
            { key: 'aqua', label: 'AQUA', val: r => r._aqua || '-', sortVal: r => r._aqua, filterable: true },
            { key: 'crono', label: 'Crono', val: r => r.Crono, filterable: true },
            { key: 'lugar', label: 'Lugar', val: r => r._lugar, filterable: true }
          ]
        });
      } catch (e) { setStatus(e.message, true); }
    };
  }
}

document.querySelectorAll('#tabs button[data-view]').forEach(btn => {
  btn.onclick = () => {
    document.querySelectorAll('#tabs button[data-view]').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    state.view = btn.dataset.view;
    renderFilters();
    if (state.view !== 'top3') {
      document.getElementById('resultsCard').innerHTML = '<div class="empty">Pulsa el botón de búsqueda para consultar.</div>';
    }
  };
});

const btnClearCache = document.getElementById('btnClearCache');
if (btnClearCache) {
  btnClearCache.onclick = () => {
    state.mem = {};
    state.rankIndexCache = null;
    try {
      Object.keys(localStorage)
        .filter(k => k.startsWith(CACHE_PREFIX))
        .forEach(k => localStorage.removeItem(k));
    } catch {}
    setStatus('Caché local limpiada.');
  };
}

function getActiveFiltersSummaryForPdf() {
  const parts = [];
  const val = id => String(document.getElementById(id)?.value ?? '').trim();
  const chk = id => Boolean(document.getElementById(id)?.checked);

  const amb = val('selAmb');
  if (amb) parts.push(`Ámbito:${amb}`);

  if (state.view === 'nadador') {
    const nad = val('qNad');
    const club = val('qClub');
    const sex = val('selSex');
    if (nad) parts.push(`Nad:${nad}`);
    if (club) parts.push(`Club:${club}`);
    if (sex && sex !== 'ALL') parts.push(`Sex:${sex}`);
  } else if (state.view === 'topx') {
    const pr = val('txPr');
    const pis = val('txPis');
    const sex = val('txSex');
    const edad = val('txEdad');
    const n = val('txN');
    if (pr) parts.push(`Pr:${pr}`);
    if (pis) parts.push(pis);
    if (sex) parts.push(`Sex:${sex}`);
    if (edad) parts.push(edad === 'ALL' ? '12+13' : edad);
    if (n) parts.push(`TOP${n}`);
  } else if (state.view === 'top3') {
    const sex = val('t3Sex');
    const anio = val('t3Anio');
    const cesa = chk('t3CesaAqua');
    const u25 = chk('t3Use25');
    const f25 = val('t3From25');
    const t25 = val('t3To25');
    const u50 = chk('t3Use50');
    const f50 = val('t3From50');
    const t50 = val('t3To50');
    if (sex) parts.push(`Sex:${sex}`);
    if (anio) parts.push(anio === 'ALL' ? '12+13' : anio);
    if (cesa) parts.push('CESA AQUA');
    if (u25) parts.push(`25m:${f25 || '..'}..${t25 || '..'}`);
    if (u50) parts.push(`50m:${f50 || '..'}..${t50 || '..'}`);
  } else if (state.view === 'radar') {
    const nad = val('rNad');
    const club = val('qClub');
    const edad = val('rEdad');
    const sex = val('selSex');
    if (nad) parts.push(`Nad:${nad}`);
    if (club) parts.push(`Club:${club}`);
    if (edad) parts.push(edad === 'ALL' ? '12+13' : edad);
    if (sex && sex !== 'ALL') parts.push(`Sex:${sex}`);
    if (chk('rSoloAut')) parts.push('Mín AUT');
    if (chk('rSoloEst')) parts.push('Mín EST');
  } else if (state.view === 'aut') {
    const nad = val('aNad');
    const club = val('qClub');
    const sex = val('selSex');
    if (nad) parts.push(`Nad:${nad}`);
    if (club) parts.push(`Club:${club}`);
    if (sex && sex !== 'ALL') parts.push(`Sex:${sex}`);
  } else if (state.view === 'nacional') {
    const club = val('qClub');
    const edad = val('nEdad');
    const sex = val('nSex');
    const modo = val('nModo');
    const pis = val('nPis');
    const cupo = val('nCupo');
    if (club) parts.push(`Club:${club}`);
    if (edad) parts.push(edad === 'ALL' ? '12+13' : edad);
    if (sex && sex !== 'ALL') parts.push(`Sex:${sex}`);
    if (modo) parts.push(modo === 'prueba' ? 'X prueba' : 'X nad');
    if (pis && pis !== 'ALL') parts.push(`Pis:${pis}`);
    if (modo === 'prueba' && Number(cupo) > 0) parts.push(`Cupo:${cupo}`);
  } else if (state.view === 'relevos') {
    const club = val('relClub');
    const sex = val('relSex');
    if (club) parts.push(`Club:${club}`);
    if (sex) parts.push(`Sex:${sex}`);
  } else if (state.view === 'historicos') {
    const nad = val('hNad');
    const sex = val('selSex');
    if (nad) parts.push(`Nad:${nad}`);
    if (sex && sex !== 'ALL') parts.push(`Sex:${sex}`);
  }

  const colParts = Object.entries(state.colFilters || {})
    .filter(([, v]) => v && v !== 'ALL')
    .map(([k, v]) => `${k}:${v}`);
  if (colParts.length) parts.push(`Col(${colParts.join(',')})`);

  let summary = parts.join(' · ').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!summary) summary = 'Sin filtros';
  if (summary.length > 95) summary = summary.slice(0, 92).trimEnd() + '…';
  return summary;
}

function buildPrintArea() {
  const printArea = document.getElementById('printArea');
  const resultsCard = document.getElementById('resultsCard');
  if (!printArea || !resultsCard) return false;

  const hasContent = Boolean(
    resultsCard.querySelector('.table-wrap table tbody tr, .top3-list .top3-card, .top3-style-section')
  );
  if (!hasContent) {
    setStatus('No hay resultados cargados para exportar a PDF.', true);
    return false;
  }

  const activeTab = document.querySelector('#tabs button[data-view].active');
  const viewTitle = activeTab ? activeTab.textContent.trim() : 'Consulta';
  const metaText = document.getElementById('metaBar')?.textContent?.trim() || '';
  const rowCountText = document.getElementById('rowCountLabel')?.textContent?.trim() || '';
  const footerText = document.querySelector('footer.site-footer')?.textContent?.trim() || '';
  const nowEs = new Date().toLocaleString('es-ES', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });

  const clone = resultsCard.cloneNode(true);
  clone.querySelectorAll('#btnResetCols, .sort-panel, .th-filter, .sort-arrow').forEach(el => el.remove());

  const isTop3View = state.view === 'top3';
  const cesaActive = Boolean(document.getElementById('t3CesaAqua')?.checked);

  if (isTop3View) {
    const sections = [...clone.querySelectorAll('.top3-style-section')];
    if (sections.length) {
      const printStyleBlock = `
        <style>
          .print-top3-wrap { width: 100%; }
          .print-top3-page { page-break-after: always; break-after: page; }
          .print-top3-page:last-child { page-break-after: auto; break-after: auto; }
          .print-top3-page .top3-style-section { margin-bottom: 14px !important; page-break-inside: avoid; break-inside: avoid; }
          .print-top3-page .top3-style-section h3 { font-size: 15px; margin: 0 0 8px 0 !important; padding-bottom: 4px !important; border-bottom: 1.5px solid #0f172a !important; }
          .print-top3-page .top3-style-row { margin-bottom: 10px !important; }
          .print-top3-page .top3-list { display: grid !important; grid-template-columns: repeat(3, minmax(0, 1fr)) !important; gap: 8px !important; }
          .print-top3-page .top3-card { border: 1px solid #cbd5e1; border-radius: 6px; padding: 6px 8px; break-inside: avoid; page-break-inside: avoid; font-size: 10px; }
          .print-top3-page .top3-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px; }
          .print-top3-page .top3-head h4 { margin: 0; font-size: 11px; }
          .print-top3-page .top3-pis { font-size: 9px; color: #475569; }
          .print-top3-page .top3-row { display: flex; gap: 5px; align-items: flex-start; padding: 3px 0; border-top: 1px solid #f1f5f9; }
          .print-top3-page .top3-club { display: block; font-size: 8.5px; color: #475569; line-height: 1.2; }
          .print-top3-page .top3-mark { margin-left: auto; text-align: right; font-size: 10px; white-space: nowrap; }
          .print-top3-page .top3-aqua { display: block; font-size: 8.5px; color: #64748b; }
          .print-top3-page .top3-pool-page { page-break-after: always; break-after: page; }
          .print-top3-page .top3-pool-page:last-child { page-break-after: auto; break-after: auto; }
        </style>`;

      const pagesHtml = [];

      if (cesaActive) {
        const nonLibre = [];
        const libreSections = [];
        for (const sec of sections) {
          const title = normTxt(sec.querySelector('h3')?.textContent || '');
          if (title === 'libre') libreSections.push(sec.outerHTML);
          else nonLibre.push(sec.outerHTML);
        }
        for (let i = 0; i < nonLibre.length; i += 2) {
          const pair = nonLibre.slice(i, i + 2).join('');
          pagesHtml.push(`<div class="print-top3-page">${pair}</div>`);
        }
        for (const libreHtml of libreSections) {
          pagesHtml.push(`<div class="print-top3-page">${libreHtml}</div>`);
        }
      } else {
        for (const sec of sections) {
          const title = sec.querySelector('h3')?.outerHTML || '';
          const titleNorm = normTxt(sec.querySelector('h3')?.textContent || '');
          const rows = [...sec.querySelectorAll('.top3-style-row')];

          if (titleNorm === 'libre' && rows.length > 1) {
            rows.forEach((rowEl, idx) => {
              const heading = idx === 0 ? title : `${title}<div style="font-size:11px;color:#475569;margin-bottom:6px;">(continuación)</div>`;
              pagesHtml.push(`<div class="print-top3-page">${heading}${rowEl.outerHTML}</div>`);
            });
          } else {
            const bodyRows = rows.map(r => r.outerHTML).join('');
            pagesHtml.push(`<div class="print-top3-page">${title}${bodyRows}</div>`);
          }
        }
      }

      clone.innerHTML = `${printStyleBlock}<div class="print-top3-wrap">${pagesHtml.join('')}</div>`;
    }
  }
  clone.querySelectorAll('table').forEach(tbl => {
    const ths = [...tbl.querySelectorAll('thead th')];
    const lugarIdx = ths.findIndex(th => /lugar/i.test(th.textContent || ''));
    const nadIdx = ths.findIndex(th => /nadador/i.test(th.textContent || ''));
    if (nadIdx >= 0) {
      ths[nadIdx].classList.add('col-nad');
      tbl.querySelectorAll('tbody tr').forEach(tr => {
        const td = tr.children[nadIdx];
        if (td) td.classList.add('col-nad');
      });
    }
    const prIdx = ths.findIndex(th => /^\s*prueba\b/i.test(th.textContent || ''));
    if (prIdx >= 0) {
      ths[prIdx].classList.add('col-pr');
      tbl.querySelectorAll('tbody tr').forEach(tr => {
        const td = tr.children[prIdx];
        if (td) td.classList.add('col-pr');
      });
    }
    if (lugarIdx >= 0) {
      ths[lugarIdx].classList.add('col-lugar');
      tbl.querySelectorAll('tbody tr').forEach(tr => {
        const td = tr.children[lugarIdx];
        if (!td) return;
        td.classList.add('col-lugar');
        const txt = (td.textContent || '').trim();
        const words = txt.split(/\s+/).filter(Boolean);
        const lastWord = words[words.length - 1] || '';
        if (lastWord.length > 0 && lastWord.length <= 4) {
          td.classList.add('lugar-short-tail');
        }
      });
    }
  });

  const imgVisible = selector => {
    const img = document.querySelector(selector);
    return img && img.style.display !== 'none' && img.complete && img.naturalWidth > 0;
  };

  const logosHtml = [
    imgVisible('a.logo-pill img[alt="RFEN"]')
      ? `<div class="print-logo-box"><img src="./assets/RFEN-Blanco-PNG.png" alt="RFEN" /></div>`
      : '',
    imgVisible('a.logo-pill img[alt="FNCV"]')
      ? `<div class="print-logo-box"><img src="./assets/FNCV_logo.png" alt="FNCV" /></div>`
      : '',
    imgVisible('a.logo-pill.sponsor img[alt="Dental Germanies"]')
      ? `<div class="print-logo-box sponsor"><span>Colaborador<br />especial</span><img src="./assets/DentalGermanies_logo.png" alt="Dental Germanies" /></div>`
      : ''
  ].join('');

  printArea.innerHTML = `
    <div class="print-header">
      <div>
        <h1>Natación Infantil (2012–2013)</h1>
        <div class="sub">${esc(metaText)}</div>
      </div>
      ${logosHtml ? `<div class="print-logos">${logosHtml}</div>` : ''}
    </div>
    <div class="print-meta-row" style="display:flex;justify-content:space-between;align-items:baseline;gap:12px;flex-wrap:nowrap;overflow:hidden;">
      <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0;"><strong>${esc(viewTitle)}</strong> <em style="font-style:italic;font-weight:400;">(${esc(getActiveFiltersSummaryForPdf())})</em></span>
      <span style="white-space:nowrap;flex-shrink:0;">${esc([rowCountText, `Generado: ${nowEs}`].filter(Boolean).join(' · '))}</span>
    </div>
    <div class="print-body">${clone.innerHTML}</div>
    <div class="print-footer">${esc(footerText)}</div>
  `;

  return true;
}

const btnPrintPdf = document.getElementById('btnPrintPdf');
if (btnPrintPdf) {
  btnPrintPdf.onclick = () => {
    if (!buildPrintArea()) return;
    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      const printArea = document.getElementById('printArea');
      if (printArea) printArea.innerHTML = '';
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    setTimeout(cleanup, 1500);
  };
}

renderFilters();
loadTab('meta').then(renderMetaBar).catch(() => {});
preloadForFilters();
