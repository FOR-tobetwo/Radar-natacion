const API_URL = 'https://script.google.com/macros/s/AKfycbydcV8vvfBfH0AGbYz6msZ2uYBDqVjWv5974948hxtyoxzSkuU3tdLUzww2dovAMOiT/exec';

const CACHE_PREFIX = 'radar_natacion_v1_';
const CLUBES_SUGERIDOS = ['XATIVA', 'TRENCAONES'];

const state = {
  view: 'nadador',
  mem: {},
  preloading: false,
  tableFilter: { amb: 'ALL', pisc: 'ALL', estado: 'ALL', q: '' },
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

const normPrueba = s => String(s ?? '').replace(/\s+/g, ' ').trim();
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
  return `${String(min).padStart(2, '0')}:${seg}`;
};

const tramoPorAnio = anio => {
  const a = Number(anio);
  if (a === 2013) return '14';
  if (a === 2012) return '15';
  return 'ABS';
};

function fmtFechaDato(val) {
  const raw = String(val ?? '').trim();
  if (!raw) return '';
  const isoMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) return `${isoMatch[3]}/${isoMatch[2]}/${isoMatch[1]}`;
  return raw;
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
  } catch {
    // Si BBDD_ESP supera cuota de localStorage, sigue funcionando en memoria
  }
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

function poolIndividual() {
  const esp = (state.mem.esp || []).map(r => ({ ...r, _amb: 'ESP' }));
  const cv = (state.mem.cv || []).map(r => ({ ...r, _amb: 'CV' }));
  return [...esp, ...cv];
}

function athleteKey(r) {
  return String(r.RFEN_ID || '').trim() || `${normTxt(r.Nadador)}|${r.Anio}`;
}

function bestMarkPerAthlete(rows, extraScope = '') {
  const best = new Map();
  for (const r of rows) {
    const scope = extraScope || `${normPrueba(r.Prueba)}|${normPiscina(r.Piscina)}|${String(r.Genero || '').trim()}`;
    const key = `${athleteKey(r)}|${scope}`;
    const prev = best.get(key);
    const c = toNum(r.Cent);
    if (c <= 0) continue;
    if (!prev || c < toNum(prev.Cent)) best.set(key, r);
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
    const pruebas = [...new Set(pool.map(r => normPrueba(r.Prueba)).filter(Boolean))]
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

function renderDataTable({ columns, rows, showAmbFilter = false, showPiscFilter = false, estadoOptions = null }) {
  const container = document.getElementById('resultsCard');
  state.tableFilter = { amb: 'ALL', pisc: 'ALL', estado: 'ALL', q: '' };
  state.tableSort = { key: '', dir: 'asc' };

  function draw() {
    const { amb, pisc, estado, q } = state.tableFilter;
    const qNorm = normTxt(q);

    let list = rows.filter(r => {
      if (amb !== 'ALL' && String(r._amb || '') !== amb) return false;
      if (pisc !== 'ALL' && normPiscina(r.Piscina) !== pisc) return false;
      if (estado !== 'ALL') {
        const kinds = Array.isArray(r._estadoKinds) ? r._estadoKinds : [r._estadoKind || 'none'];
        if (!kinds.includes(estado)) return false;
      }
      if (qNorm) {
        const hay = columns.some(c => normTxt(c.val(r)).includes(qNorm));
        if (!hay) return false;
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

    const toolbar = `
      <div class="controls" style="margin-bottom:10px;">
        <input id="tblFilterTxt" value="${esc(q)}" placeholder="Filtrar texto en tabla..." style="min-width:200px" />
        ${showAmbFilter ? `
          <select id="tblFilterAmb">
            <option value="ALL" ${amb === 'ALL' ? 'selected' : ''}>Ámbito: Todos</option>
            <option value="CV" ${amb === 'CV' ? 'selected' : ''}>Solo CV</option>
            <option value="ESP" ${amb === 'ESP' ? 'selected' : ''}>Solo ESP</option>
          </select>` : ''}
        ${showPiscFilter ? `
          <select id="tblFilterPisc">
            <option value="ALL" ${pisc === 'ALL' ? 'selected' : ''}>Piscina: Todas</option>
            <option value="25m" ${pisc === '25m' ? 'selected' : ''}>25m</option>
            <option value="50m" ${pisc === '50m' ? 'selected' : ''}>50m</option>
          </select>` : ''}
        ${estadoOptions ? `
          <select id="tblFilterEstado">
            ${estadoOptions.map(o => `<option value="${esc(o.val)}" ${estado === o.val ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}
          </select>` : ''}
        <span style="font-size:12px;color:#64748b">${list.length} filas</span>
      </div>`;

    const thead = `<tr>${columns.map(c => {
      const mark = state.tableSort.key === c.key ? (state.tableSort.dir === 'asc' ? ' ▲' : ' ▼') : '';
      return `<th data-sort="${esc(c.key)}" style="cursor:pointer;user-select:none">${esc(c.label)}${mark}</th>`;
    }).join('')}</tr>`;

    const tbody = list.length
      ? list.map(r => `<tr>${columns.map(c => `<td>${c.html ? c.html(r) : esc(c.val(r))}</td>`).join('')}</tr>`).join('')
      : `<tr><td colspan="${columns.length}">Sin resultados con este filtro.</td></tr>`;

    container.innerHTML = `${toolbar}<div class="table-wrap"><table><thead>${thead}</thead><tbody>${tbody}</tbody></table></div>`;

    const txtEl = document.getElementById('tblFilterTxt');
    if (txtEl) {
      txtEl.oninput = () => {
        state.tableFilter.q = txtEl.value;
        draw();
      };
    }
    const ambEl = document.getElementById('tblFilterAmb');
    if (ambEl) {
      ambEl.onchange = () => {
        state.tableFilter.amb = ambEl.value;
        draw();
      };
    }
    const piscEl = document.getElementById('tblFilterPisc');
    if (piscEl) {
      piscEl.onchange = () => {
        state.tableFilter.pisc = piscEl.value;
        draw();
      };
    }
    const estEl = document.getElementById('tblFilterEstado');
    if (estEl) {
      estEl.onchange = () => {
        state.tableFilter.estado = estEl.value;
        draw();
      };
    }
    container.querySelectorAll('th[data-sort]').forEach(th => {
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
    return idx >= 0 ? `${idx + 1} / ${sorted.length}` : '-';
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

  if (c <= minCent) {
    return {
      kind: 'ok',
      badge: '<span class="badge ok">SUPERADA</span>',
      meta: `Mín ${esc(m.Marca_Minima)} (mejorada)`
    };
  }
  const pct = ((c - minCent) / minCent) * 100;
  if (pct <= umbralPct) {
    return {
      kind: 'near',
      badge: `<span class="badge near">Próxima (${pct.toFixed(2)}%)</span>`,
      meta: `Mín ${esc(m.Marca_Minima)}`
    };
  }
  return {
    kind: 'none',
    badge: `<span class="badge">+${pct.toFixed(2)}%</span>`,
    meta: `Mín ${esc(m.Marca_Minima)}`
  };
}

function evalRecordsEncadenados(mark) {
  const recs = state.mem.records || [];
  const tramo = tramoPorAnio(mark.Anio);
  const order = ['14', '15', 'ABS'];
  const idx = order.indexOf(tramo);
  const targets = idx >= 0 ? order.slice(idx) : ['ABS'];
  const hits = [];

  for (const ambito of ['AUT', 'EST']) {
    for (const cat of targets) {
      const rec = recs.find(r =>
        String(r.Ambito || '').trim() === ambito &&
        normPrueba(r.Prueba) === normPrueba(mark.Prueba) &&
        normPiscina(r.Piscina) === normPiscina(mark.Piscina) &&
        String(r.Genero || '').trim() === String(mark.Genero || '').trim() &&
        String(r.Anio_O_Cat || '').trim() === cat
      );
      if (!rec) continue;
      const diffCent = toNum(mark.Cent) - toNum(rec.Cent_Record);
      if (diffCent < 0) {
        hits.push({
          ambito,
          cat,
          principal: cat === tramo,
          diffCent,
          rec
        });
      }
    }
  }
  return hits;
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
        normPrueba(r.Prueba) === def.nombre &&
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
      return {
        label: `#${pos} / ${refs.length + 1} (${src.name})`,
        detail: `Dentro del listado ${src.name} (último: ${fmtCent(lastCent)})`
      };
    }

    const diff = sumaCent - lastCent;
    return {
      label: `Fuera de TOP ${refs.length} (${src.name})`,
      detail: `Último (#${refs.length}): ${fmtCent(lastCent)} · +${fmtCent(diff)} atrás`
    };
  }

  return { label: '-', detail: 'Sin listado de referencia' };
}

function renderFilters() {
  const f = document.getElementById('filtersCard');

  if (state.view === 'nadador') {
    f.innerHTML = `
      <div class="controls">
        <label>Nadador:
          <input id="qNad" list="dlNadadores" autocomplete="off" placeholder="Escribe o elige de la lista" style="min-width:260px" />
        </label>
        <datalist id="dlNadadores"></datalist>
        <button class="primary" id="btnGo">Buscar nadador</button>
      </div>`;
    populateDatalists();
    document.getElementById('btnGo').onclick = async () => {
      try {
        await ensureTabs(['esp', 'cv']);
        const q = normTxt(document.getElementById('qNad').value);
        const pool = poolIndividual();
        const rows = pool.filter(r => !q || normTxt(r.Nadador).includes(q)).slice(0, 250).map(r => ({
          ...r,
          _rk: calcFourRanks(r, pool)
        }));
        if (!rows.length) {
          document.getElementById('resultsCard').innerHTML = '<div class="empty">Sin coincidencias.</div>';
          return;
        }
        renderDataTable({
          showAmbFilter: true,
          showPiscFilter: true,
          rows,
          columns: [
            { key: 'nad', label: 'Nadador', val: r => r.Nadador },
            { key: 'anio', label: 'Año', val: r => r.Anio, sortVal: r => toNum(r.Anio) },
            { key: 'amb', label: 'Ámbito', val: r => r._amb },
            { key: 'pr', label: 'Prueba', val: r => r.Prueba },
            { key: 'pis', label: 'Piscina', val: r => r.Piscina },
            { key: 'marca', label: 'Marca', val: r => r.Marca, sortVal: r => toNum(r.Cent), html: r => `<strong>${esc(r.Marca)}</strong>` },
            { key: 'crono', label: 'Crono', val: r => r.Crono },
            { key: 'ei', label: 'ESP 2012+13', val: r => r._rk.espInf },
            { key: 'ee', label: 'ESP Edad', val: r => r._rk.espEdad },
            { key: 'ci', label: 'CV 2012+13', val: r => r._rk.cvInf },
            { key: 'ce', label: 'CV Edad', val: r => r._rk.cvEdad }
          ]
        });
      } catch (e) { setStatus(e.message, true); }
    };
  } else if (state.view === 'topx') {
    f.innerHTML = `
      <div class="controls">
        <select id="txAmb">
          <option value="CV" selected>CV</option>
          <option value="ESP">ESP</option>
          <option value="ALL">ESP + CV</option>
        </select>
        <label>Especialidad:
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
        await ensureTabs(['esp', 'cv']);
        const amb = document.getElementById('txAmb').value;
        const pr = normPrueba(document.getElementById('txPr').value || 'Braza 050');
        const pis = document.getElementById('txPis').value;
        const sex = document.getElementById('txSex').value;
        const edad = document.getElementById('txEdad').value;
        const n = Math.min(60, Math.max(1, Number(document.getElementById('txN').value || 20)));

        const filtered = poolIndividual().filter(r =>
          (amb === 'ALL' || r._amb === amb) &&
          normPrueba(r.Prueba) === pr &&
          normPiscina(r.Piscina) === pis &&
          String(r.Genero || '').trim() === sex &&
          (edad === 'ALL' || String(r.Anio) === edad)
        );

        const rows = bestMarkPerAthlete(filtered, `${pr}|${pis}|${sex}`)
          .sort((a, b) => toNum(a.Cent) - toNum(b.Cent))
          .slice(0, n)
          .map((r, i) => ({ ...r, _pos: i + 1, _fec: fmtFechaDato(r.Fecha) }));

        renderDataTable({
          rows,
          columns: [
            { key: 'pos', label: '#', val: r => r._pos, sortVal: r => r._pos },
            { key: 'nad', label: 'Nadador', val: r => r.Nadador },
            { key: 'club', label: 'Club', val: r => r.Club },
            { key: 'anio', label: 'Año', val: r => r.Anio, sortVal: r => toNum(r.Anio) },
            { key: 'amb', label: 'Ámbito', val: r => r._amb },
            { key: 'marca', label: 'Marca', val: r => r.Marca, sortVal: r => toNum(r.Cent), html: r => `<strong>${esc(r.Marca)}</strong>` },
            { key: 'crono', label: 'Crono', val: r => r.Crono },
            { key: 'fec', label: 'Fecha', val: r => r._fec }
          ]
        });
      } catch (e) { setStatus(e.message, true); }
    };
  } else if (state.view === 'top3') {
    f.innerHTML = `
      <div class="controls">
        <select id="t3Amb">
          <option value="CV" selected>CV</option>
          <option value="ESP">ESP</option>
          <option value="ALL">ESP + CV</option>
        </select>
        <select id="t3Sex"><option>M</option><option>F</option></select>
        <select id="t3Anio">
          <option value="ALL">2012+2013</option>
          <option value="2012">2012 (15 años)</option>
          <option value="2013">2013 (14 años)</option>
        </select>
        <button class="primary" id="btnGo">Ver TOP 3</button>
      </div>`;
    document.getElementById('btnGo').onclick = async () => {
      try {
        await ensureTabs(['esp', 'cv']);
        const amb = document.getElementById('t3Amb').value;
        const sex = document.getElementById('t3Sex').value;
        const anio = document.getElementById('t3Anio').value;
        const pool = poolIndividual().filter(r => amb === 'ALL' || r._amb === amb);
        const rows = pool.filter(r =>
          String(r.Genero || '').trim() === sex &&
          (anio === 'ALL' || String(r.Anio) === anio)
        );
        const groups = new Map();
        for (const r of rows) {
          const k = `${normPrueba(r.Prueba)}|${normPiscina(r.Piscina)}`;
          if (!groups.has(k)) groups.set(k, []);
          groups.get(k).push(r);
        }
        const medals = ['🥇', '🥈', '🥉'];
        const cards = [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0], 'es')).map(([k, list]) => {
          const [prueba, pisc] = k.split('|');
          const uniqueBest = bestMarkPerAthlete(list, `${k}|${sex}|${anio}|${amb}`);
          const top3 = uniqueBest.sort((a, b) => toNum(a.Cent) - toNum(b.Cent)).slice(0, 3);
          return `
            <div class="top3-card">
              <div class="top3-head">
                <h4>${esc(prueba)}</h4>
                <span class="top3-pis">${esc(pisc)}</span>
              </div>
              ${top3.map((x, i) => `
                <div class="top3-row">
                  <span class="top3-medal">${medals[i] || `${i + 1}.`}</span>
                  <div>
                    <strong>${esc(x.Nadador)}</strong>
                    <span class="top3-club">${esc(x.Club)} · ${esc(x.Anio)}</span>
                  </div>
                  <span class="top3-mark">${esc(x.Marca)}</span>
                </div>
              `).join('')}
            </div>`;
        });
        document.getElementById('resultsCard').innerHTML = cards.length
          ? `<div class="top3-list">${cards.join('')}</div>`
          : '<div class="empty">Sin resultados para ese filtro.</div>';
      } catch (e) { setStatus(e.message, true); }
    };
  } else if (state.view === 'radar') {
    f.innerHTML = `
      <div class="controls">
        <select id="rAmb">
          <option value="CV" selected>CV</option>
          <option value="ESP">ESP</option>
          <option value="ALL">ESP + CV</option>
        </select>
        <label>Nadador:
          <input id="rNad" list="dlNadadores" autocomplete="off" placeholder="Escribe o elige de la lista" style="min-width:260px" />
        </label>
        <datalist id="dlNadadores"></datalist>
        <label><input type="checkbox" id="rSoloAut" /> Solo especialidades con mínima AUT superada</label>
        <button class="primary" id="btnGo">Analizar</button>
      </div>`;
    populateDatalists();
    document.getElementById('btnGo').onclick = async () => {
      try {
        await ensureTabs(['esp', 'cv', 'minimas', 'records']);
        const amb = document.getElementById('rAmb').value;
        const q = normTxt(document.getElementById('rNad').value);
        const umbral = Number(document.getElementById('pctUmbral').value || 10);
        const soloAut = document.getElementById('rSoloAut').checked;
        const filtered = poolIndividual().filter(r =>
          (amb === 'ALL' || r._amb === amb) &&
          (!q || normTxt(r.Nadador).includes(q))
        );
        const marks = bestMarkPerAthlete(filtered).slice(0, 250).map(m => {
          const aut = evalMinima(m, 'AUT', umbral);
          const est = evalMinima(m, 'EST', umbral);
          const hits = evalRecordsEncadenados(m);
          const kinds = [aut.kind, est.kind];
          if (hits.length) kinds.push('rec');
          return { ...m, _aut: aut, _est: est, _hits: hits, _estadoKinds: kinds };
        }).filter(m => !soloAut || m._aut.kind === 'ok');

        renderDataTable({
          showPiscFilter: true,
          estadoOptions: [
            { val: 'ALL', label: 'Estado: Todos' },
            { val: 'ok', label: 'Mínima SUPERADA' },
            { val: 'near', label: 'Próxima a mínima' },
            { val: 'bad', label: 'MANUAL excluido' },
            { val: 'rec', label: 'Con récord superado' }
          ],
          rows: marks,
          columns: [
            { key: 'nad', label: 'Nadador', val: r => `${r.Nadador} (${r.Anio})`, html: r => `${esc(r.Nadador)} <span style="color:#64748b">(${esc(r.Anio)})</span>` },
            { key: 'pr', label: 'Prueba', val: r => `${r.Prueba} · ${r.Piscina}` },
            { key: 'marca', label: 'Marca', val: r => r.Marca, sortVal: r => toNum(r.Cent), html: r => `<strong>${esc(r.Marca)}</strong> <span style="color:#64748b">(${esc(r.Crono)})</span>` },
            { key: 'aut', label: 'AUT', val: r => r._aut.meta, html: r => `${r._aut.badge}<div style="font-size:11px;color:#64748b">${r._aut.meta}</div>` },
            { key: 'est', label: 'EST', val: r => r._est.meta, html: r => `${r._est.badge}<div style="font-size:11px;color:#64748b">${r._est.meta}</div>` },
            {
              key: 'rec',
              label: 'Récords superados (encadenados)',
              val: r => r._hits.length ? r._hits.map(h => `${h.ambito} ${h.cat}`).join(', ') : '-',
              html: r => r._hits.length
                ? r._hits.map(h => {
                    const tag = h.principal ? `Récord ${h.ambito} ${h.cat}` : `Además supera ${h.ambito} ${h.cat}`;
                    return `<div><span class="badge rec">${esc(tag)}</span> ${fmtCent(h.diffCent)} · ref ${esc(h.rec.Marca_Record)} (${esc(h.rec.Nadador_O_Club)}, ${esc(fmtFechaDato(h.rec.Fecha))})</div>`;
                  }).join('')
                : '-'
            }
          ]
        });
      } catch (e) { setStatus(e.message, true); }
    };
  } else if (state.view === 'aut') {
    f.innerHTML = `
      <div class="controls">
        <label>Nadador:
          <input id="aNad" list="dlNadadores" autocomplete="off" placeholder="Escribe o elige de la lista" style="min-width:260px" />
        </label>
        <datalist id="dlNadadores"></datalist>
        <button class="primary" id="btnGo">Ver acceso AUT</button>
      </div>`;
    populateDatalists();
    document.getElementById('btnGo').onclick = async () => {
      try {
        await ensureTabs(['cv', 'minimas']);
        const q = normTxt(document.getElementById('aNad').value);
        const umbral = Number(document.getElementById('pctUmbral').value || 10);
        const filtered = (state.mem.cv || []).filter(r => !q || normTxt(r.Nadador).includes(q));
        const rows = bestMarkPerAthlete(filtered).slice(0, 250).map(r => {
          const st = evalMinima(r, 'AUT', umbral);
          return { ...r, _st: st, _estadoKind: st.kind };
        });
        renderDataTable({
          showPiscFilter: true,
          estadoOptions: [
            { val: 'ALL', label: 'Estado AUT: Todos' },
            { val: 'ok', label: 'SUPERADA' },
            { val: 'near', label: 'Próxima' },
            { val: 'bad', label: 'MANUAL excluido' },
            { val: 'none', label: 'Sin mínima / resto' }
          ],
          rows,
          columns: [
            { key: 'nad', label: 'Nadador', val: r => r.Nadador },
            { key: 'pr', label: 'Prueba', val: r => r.Prueba },
            { key: 'pis', label: 'Piscina', val: r => r.Piscina },
            { key: 'marca', label: 'Marca', val: r => r.Marca, sortVal: r => toNum(r.Cent), html: r => `<strong>${esc(r.Marca)}</strong>` },
            { key: 'crono', label: 'Crono', val: r => r.Crono },
            { key: 'est', label: 'Estado AUT', val: r => r._st.meta, html: r => r._st.badge },
            { key: 'ref', label: 'Referencia', val: r => r._st.meta }
          ]
        });
      } catch (e) { setStatus(e.message, true); }
    };
  } else if (state.view === 'relevos') {
    f.innerHTML = `
      <div class="controls">
        <label>Club:
          <input id="relClub" list="dlClubes" autocomplete="off" value="" placeholder="Elige o escribe club" style="min-width:190px" />
        </label>
        <datalist id="dlClubes"></datalist>
        <select id="relSex"><option>M</option><option>F</option></select>
        <button class="primary" id="btnGo">Calcular relevos</button>
      </div>`;
    populateDatalists();
    document.getElementById('btnGo').onclick = async () => {
      try {
        await ensureTabs(['clubes', 'relevos_club', 'relevos_fncv', 'relevos_rfen']);
        const q = normTxt(document.getElementById('relClub').value);
        const sex = document.getElementById('relSex').value;
        const pool = (state.mem.clubes || []).filter(r =>
          String(r.Genero || '').trim() === sex &&
          (!q || normTxt(r.Club_Grupo).includes(q) || normTxt(r.Club_API).includes(q))
        );
        const defs = [
          { nombre: '4x50 Libre', pisc: '25m', postas: ['Libre 050', 'Libre 050', 'Libre 050', 'Libre 050'] },
          { nombre: '4x100 Libre', pisc: '25m', postas: ['Libre 100', 'Libre 100', 'Libre 100', 'Libre 100'] },
          { nombre: '4x200 Libre', pisc: '25m', postas: ['Libre 200', 'Libre 200', 'Libre 200', 'Libre 200'] },
          { nombre: '4x100 Estilos', pisc: '25m', postas: ['Espalda 100', 'Braza 100', 'Mariposa 100', 'Libre 100'] }
        ];
        const comp = [], incomp = [];
        for (const d of defs) {
          const usados = new Set();
          const elegidos = [];
          const faltan = [];
          for (const pr of d.postas) {
            const cand = pool
              .filter(s => normPiscina(s.Piscina) === d.pisc && normPrueba(s.Prueba) === pr && !usados.has(athleteKey(s)))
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
              <td>${elegidos.map(e => `${esc(e.Nadador)} (${esc(e.Marca)})`).join(' · ')}</td>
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
  }
}

document.querySelectorAll('#tabs button').forEach(btn => {
  btn.onclick = () => {
    document.querySelectorAll('#tabs button').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    state.view = btn.dataset.view;
    renderFilters();
    document.getElementById('resultsCard').innerHTML = '<div class="empty">Pulsa el botón de búsqueda para consultar.</div>';
  };
});

const btnClearCache = document.getElementById('btnClearCache');
if (btnClearCache) {
  btnClearCache.onclick = () => {
    state.mem = {};
    try {
      Object.keys(localStorage)
        .filter(k => k.startsWith(CACHE_PREFIX))
        .forEach(k => localStorage.removeItem(k));
    } catch {}
    setStatus('Caché local limpiada.');
  };
}

renderFilters();
loadTab('meta').then(renderMetaBar).catch(() => {});
preloadForFilters();
