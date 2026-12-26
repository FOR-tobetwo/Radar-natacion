const API_URL = 'https://script.google.com/macros/s/AKfycbydcV8vvfBfH0AGbYz6msZ2uYBDqVjWv5974948hxtyoxzSkuU3tdLUzww2dovAMOiT/exec';

const CACHE_PREFIX = 'radar_natacion_v1_';
const CLUBES_SUGERIDOS = ['XATIVA', 'TRENCAONES'];

const state = {
  view: 'nadador',
  mem: {},
  preloading: false,
  colFilters: {},
  tableSort: { key: '', dir: 'asc' }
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
  .replace(/\s+/g, ' ')
  .trim();

const normPrueba = s => {
  const t = String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\b0+(\d+)\b/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  return t;
};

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

const tramoPorAnio = anio => {
  const a = Number(anio);
  if (a === 2013) return '14';
  if (a === 2012) return '15';
  return 'ABS';
};

function getLugar(r) {
  return String(
    r.Lugar ?? r.Sede ?? r.Ciudad ?? r.Localidad ?? r.Campeonato ?? r.Competicion ?? ''
  ).trim() || '-';
}

function getAqua(r) {
  const raw = r.AQUA ?? r.Aqua ?? r.Puntos_AQUA ?? r.Ptos_AQUA ?? r.FINA ?? r.Fina ?? '';
  const n = toNum(raw);
  return n > 0 ? Math.round(n) : 0;
}

function parseFechaMs(val) {
  const raw = String(val ?? '').trim();
  if (!raw) return null;
  const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return Date.UTC(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
  const es = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (es) return Date.UTC(Number(es[3]), Number(es[2]) - 1, Number(es[1]));
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

function isoInputToUtcMs(yyyyMmDd) {
  if (!yyyyMmDd) return null;
  const m = String(yyyyMmDd).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function fmtFechaDato(val) {
  const ms = parseFechaMs(val);
  if (ms === null) return String(val ?? '').trim();
  const d = new Date(ms);
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = d.getUTCFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function fmtFechaHoraEs(isoStr) {
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return String(isoStr || '');
  return d.toLocaleString('es-ES', {
    timeZone: 'Europe/Madrid',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function setStatus(msg, isError = false) {
  const el = document.getElementById('status');
  if (!el) return;
  el.textContent = msg;
  el.style.color = isError ? '#991b1b' : '#64748b';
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
    setStatus('Cargando manifiesto ESP...');
    const manifestRes = await fetch('./data/esp_manifest.json', { cache: 'no-store' });
    if (!manifestRes.ok) return null;
    const manifest = await manifestRes.json();
    const parts = Array.isArray(manifest.parts) ? manifest.parts : [];
    if (!parts.length) return null;

    const allRows = [];
    for (let i = 0; i < parts.length; i++) {
      const partFile = parts[i];
      setStatus(`Cargando ESP (${i + 1}/${parts.length})...`);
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
  if (tab !== 'esp') writeStorage(tab, data);
  return data;
}

async function ensureTabs(tabs, force = false) {
  for (const t of tabs) {
    setStatus(`Cargando ${t}...`);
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

function populateDatalists() {
  const nadDl = document.getElementById('dlNadadores');
  const prDl = document.getElementById('dlPruebas');
  const clubDl = document.getElementById('dlClubes');

  if (clubDl) {
    clubDl.innerHTML = CLUBES_SUGERIDOS.map(c => `<option value="${esc(c)}"></option>`).join('');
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
    await loadTab('cv');
    populateDatalists();
    await loadTab('esp');
    populateDatalists();
    setStatus('Listas completas de nadadores y pruebas cargadas.');
  } catch {
    setStatus('Listo.');
  } finally {
    state.preloading = false;
  }
}

function renderExcelTable({ columns, rows, topHtml = '' }) {
  const container = document.getElementById('resultsCard');
  state.colFilters = {};
  state.tableSort = { key: '', dir: 'asc' };

  function draw() {
    let list = rows.filter(r => {
      for (const c of columns) {
        if (!c.filterable) continue;
        const fv = state.colFilters[c.key];
        if (!fv || fv === 'ALL') continue;
        if (c.filterType === 'select') {
          const val = c.filterVal ? c.filterVal(r) : String(c.val(r) ?? '');
          if (val !== fv) return false;
        } else {
          const hay = normTxt(c.filterVal ? c.filterVal(r) : c.val(r));
          if (!hay.includes(normTxt(fv))) return false;
        }
      }
      return true;
    });

    if (state.tableSort.key) {
      const col = columns.find(c => c.key === state.tableSort.key);
      if (col) {
        const mul = state.tableSort.dir === 'desc' ? -1 : 1;
        list = [...list].sort((a, b) => {
          const va = col.sortVal ? col.sortVal(a) : col.val(a);
          const vb = col.sortVal ? col.sortVal(b) : col.val(b);
          if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * mul;
          return String(va ?? '').localeCompare(String(vb ?? ''), 'es') * mul;
        });
      }
    }

    const thead = `<tr>${columns.map(c => {
      const arrow = state.tableSort.key === c.key ? (state.tableSort.dir === 'asc' ? ' ▲' : ' ▼') : '';
      let filterHtml = '';
      if (c.filterable) {
        const cur = state.colFilters[c.key] ?? (c.filterType === 'select' ? 'ALL' : '');
        if (c.filterType === 'select' && Array.isArray(c.options)) {
          filterHtml = `<select class="th-filter" data-col-filter="${esc(c.key)}">
            ${c.options.map(o => `<option value="${esc(o.value)}" ${cur === o.value ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}
          </select>`;
        } else {
          filterHtml = `<input class="th-filter" data-col-filter="${esc(c.key)}" value="${esc(cur)}" placeholder="Filtrar..." />`;
        }
      }
      return `<th>
        <div class="th-sort" data-sort="${esc(c.key)}">${esc(c.label)}${arrow}</div>${filterHtml}
      </th>`;
    }).join('')}</tr>`;

    const tbody = list.length
      ? list.map(r => `<tr>${columns.map(c => `<td>${c.html ? c.html(r) : esc(c.val(r))}</td>`).join('')}</tr>`).join('')
      : `<tr><td colspan="${columns.length}">Sin resultados con estos filtros.</td></tr>`;

    container.innerHTML = `
      ${topHtml}
      <div class="controls" style="margin-bottom:8px;">
        <button class="ghost" id="btnResetCols">Limpiar filtros de columnas</button>
        <span style="font-size:12px;color:#64748b">${list.length} filas</span>
      </div>
      <div class="table-wrap"><table><thead>${thead}</thead><tbody>${tbody}</tbody></table></div>`;

    const btnReset = document.getElementById('btnResetCols');
    if (btnReset) {
      btnReset.onclick = () => {
        state.colFilters = {};
        draw();
      };
    }

    container.querySelectorAll('[data-col-filter]').forEach(el => {
      const handler = () => {
        state.colFilters[el.dataset.colFilter] = el.value;
        draw();
      };
      el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', handler);
    });

    container.querySelectorAll('[data-sort]').forEach(th => {
      th.onclick = () => {
        const key = th.dataset.sort;
        if (state.tableSort.key === key) {
          state.tableSort.dir = state.tableSort.dir === 'asc' ? 'desc' : 'asc';
        } else {
          state.tableSort.key = key;
          state.tableSort.dir = 'asc';
        }
        draw();
      };
    });
  }

  draw();
}

function calcFourRanks(mark, pool) {
  const base = pool.filter(x =>
    normPrueba(x.Prueba) === normPrueba(mark.Prueba) &&
    normPiscina(x.Piscina) === normPiscina(mark.Piscina) &&
    String(x.Genero || '').trim() === String(mark.Genero || '').trim()
  );

  const bestPos = (rows) => {
    const best = bestMarkPerAthlete(rows, `${normPrueba(mark.Prueba)}|${normPiscina(mark.Piscina)}|${String(mark.Genero || '').trim()}`);
    const sorted = best.sort((a, b) => toNum(a.Cent) - toNum(b.Cent));
    const idx = sorted.findIndex(x => athleteKey(x) === athleteKey(mark));
    return idx >= 0 ? `${idx + 1}` : '-';
  };

  const esp = base.filter(x => x._amb === 'ESP');
  const cv = base.filter(x => x._amb === 'CV');

  return {
    espInf: bestPos(esp.filter(x => [2012, 2013].includes(Number(x.Anio)))),
    espEdad: bestPos(esp.filter(x => Number(x.Anio) === Number(mark.Anio))),
    cvInf: bestPos(cv.filter(x => [2012, 2013].includes(Number(x.Anio)))),
    cvEdad: bestPos(cv.filter(x => Number(x.Anio) === Number(mark.Anio)))
  };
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
    return {
      kind: 'bad',
      badge: '<span class="badge bad">MANUAL excluido</span>',
      meta: `Mín ${esc(m.Marca_Minima)}`
    };
  }

  const minCent = toNum(m.Cent_Minima);
  const c = toNum(mark.Cent);
  if (minCent <= 0 || c <= 0) return { kind: 'none', badge: '-', meta: '-' };

  const diffCent = c - minCent;
  const diffTxt = fmtDiffCent(diffCent);

  if (c <= minCent) {
    return {
      kind: 'ok',
      badge: `<span class="badge ok">SUPERADA (${diffTxt})</span>`,
      meta: `Mín ${esc(m.Marca_Minima)}`
    };
  }
  const pct = (diffCent / minCent) * 100;
  if (pct <= umbralPct) {
    return {
      kind: 'near',
      badge: `<span class="badge near">Próxima (${diffTxt})</span>`,
      meta: `Mín ${esc(m.Marca_Minima)}`
    };
  }
  return {
    kind: 'none',
    badge: `<span class="badge">${diffTxt}</span>`,
    meta: `Mín ${esc(m.Marca_Minima)}`
  };
}

function matchAmbitoRecord(rawAmb, target) {
  const a = normTxt(rawAmb);
  if (target === 'AUT') return a === 'aut' || a === 'mma' || a === 'cv' || a.includes('autonom');
  if (target === 'EST') return a === 'est' || a === 'esp' || a.includes('estatal') || a.includes('nacional');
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
  const tramo = tramoPorAnio(mark.Anio);
  const nadNorm = normTxt(mark.Nadador);
  const c = toNum(mark.Cent);
  const items = [];

  const recAut = pickBestRecord(recs, 'AUT', mark, tramo) || pickBestRecord(recs, 'AUT', mark, '');
  if (recAut) {
    const recCent = toNum(recAut.Cent_Record);
    const diffCent = recCent > 0 ? c - recCent : 0;
    const holder = String(recAut.Nadador_O_Club || '').trim();
    const holderNorm = normTxt(holder);
    const ostenta = Boolean(nadNorm && holderNorm && (holderNorm.includes(nadNorm) || nadNorm.includes(holderNorm)));
    const superado = ostenta || (recCent > 0 && c <= recCent);
    items.push({
      ambito: 'AUT',
      cat: recAut.Anio_O_Cat || tramo,
      diffCent,
      ostenta,
      superado,
      rec: recAut
    });

    if (superado) {
      const recEst = pickBestRecord(recs, 'EST', mark, tramo) || pickBestRecord(recs, 'EST', mark, 'ABS') || pickBestRecord(recs, 'EST', mark, '');
      if (recEst) {
        const estCent = toNum(recEst.Cent_Record);
        const estDiff = estCent > 0 ? c - estCent : 0;
        const estHolder = String(recEst.Nadador_O_Club || '').trim();
        const estHolderNorm = normTxt(estHolder);
        const estOstenta = Boolean(nadNorm && estHolderNorm && (estHolderNorm.includes(nadNorm) || nadNorm.includes(estHolderNorm)));
        items.push({
          ambito: 'EST',
          cat: recEst.Anio_O_Cat || 'ABS',
          diffCent: estDiff,
          ostenta: estOstenta,
          superado: estOstenta || (estCent > 0 && c <= estCent),
          rec: recEst
        });
      }
    }
  }
  
