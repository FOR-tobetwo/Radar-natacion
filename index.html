(() => {
  'use strict';

  const PCT_UMBRAL_FIJO = 5;

  const DATA_FILES = {
    meta: './data/meta.json',
    minimas: './data/minimas.json',
    records: './data/records.json',
    aut: './data/aut.json',
    relevos: './data/relevos.json',
    historicos: './data/historicos.json',
    top: {
      CV: { '50': './data/top_CV_50.json', '25': './data/top_CV_25.json' },
      ESP: { '50': './data/top_ESP_50.json', '25': './data/top_ESP_25.json' }
    }
  };

  const state = {
    view: 'nadador',
    meta: null,
    minimas: [],
    records: [],
    aut: [],
    relevos: [],
    historicos: [],
    topCache: {},
    tableData: { columns: [], rows: [], sortKey: null, sortDir: 1, filters: {} }
  };

  const $ = (id) => document.getElementById(id);

  function setStatus(msg) {
    const el = $('status');
    if (el) el.textContent = msg;
  }

  function escapeHtml(v) {
    return String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function normalizeText(v) {
    return String(v ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
  }

  function collectUniqueClubs(rows) {
    const map = new Map();
    for (const r of rows || []) {
      const raw = String(r?.club ?? '').trim();
      if (!raw) continue;
      const key = normalizeText(raw);
      if (!map.has(key)) map.set(key, raw);
    }
    return [...map.entries()]
      .sort((a, b) => a[1].localeCompare(b[1], 'es', { sensitivity: 'base' }))
      .map(([key, label]) => ({ key, label }));
  }

  function populateClubSelect(selectEl, clubs, currentValue = '') {
    if (!selectEl) return;
    const prev = currentValue || selectEl.value || '';
    const options = [
      '<option value="">Todos los clubes</option>',
      ...clubs.map((c) => `<option value="${escapeHtml(c.key)}">${escapeHtml(c.label)}</option>`)
    ];
    selectEl.innerHTML = options.join('');
    if (prev && clubs.some((c) => c.key === prev)) {
      selectEl.value = prev;
    }
  }

  function normalizeAmbitoLabel(v) {
    const s = String(v ?? '').trim();
    if (!s) return s;
    const u = s.toUpperCase();
    if (u === 'AUT->EST' || u === 'AUT -> EST' || u === 'AUT→EST' || u === 'AUT → ESP' || u === 'AUT->ESP') {
      return 'AUT->ESP';
    }
    if (u === 'AUT') return 'Autonómica';
    if (u === 'EST') return 'Nacional';
    return s
      .replace(/\bAUT\s*->\s*EST\b/gi, 'AUT->ESP')
      .replace(/\bAUT\s*→\s*EST\b/gi, 'AUT->ESP')
      .replace(/\bAUT\b/g, 'Autonómica')
      .replace(/\bEST\b/g, 'Nacional');
  }

  function formatRecordDate(v) {
    const s = String(v ?? '').trim();
    if (!s) return '';
    let m = s.match(/^(\d{2})[\/\-](\d{2})[\/\-](\d{4})$/);
    if (m) {
      if (m[1] === '01' && m[2] === '01') return m[3];
      return `${m[1]}/${m[2]}/${m[3]}`;
    }
    m = s.match(/^(\d{4})[\/\-](\d{2})[\/\-](\d{2})/);
    if (m) {
      if (m[2] === '01' && m[3] === '01') return m[1];
      return `${m[3]}/${m[2]}/${m[1]}`;
    }
    return s;
  }

  function formatRecordTitle(rec) {
    const rawTipo = String(rec.tipo || rec.ambito || rec.categoria || '').toUpperCase();
    let ambitoTexto = 'Récord';
    if (rawTipo.includes('AUT')) ambitoTexto = 'Récord Autonómico';
    else if (rawTipo.includes('ESP') || rawTipo.includes('EST') || rawTipo.includes('NAC')) ambitoTexto = 'Récord Nacional';

    const edad = rec.edad || rec.ano_edad || rec.categoria_edad || '';
    const piscina = rec.piscina || rec.pis || '';
    const prueba = rec.prueba || rec.evento || '';

    const parts = [ambitoTexto];
    if (edad) parts.push(`${edad} años`);
    if (piscina) parts.push(`piscina ${piscina}m`);
    if (prueba) parts.push(prueba);
    return parts.join(' ');
  }

  function parseMarcaToSeg(val) {
    if (val === null || val === undefined) return null;
    if (typeof val === 'number') return Number.isFinite(val) && val > 0 ? val : null;
    const s = String(val).trim().replace(',', '.');
    if (!s) return null;
    if (s.includes(':')) {
      const p = s.split(':');
      const m = Number(p[0]);
      const sec = Number(p[1]);
      if (Number.isFinite(m) && Number.isFinite(sec)) return m * 60 + sec;
    }
    const n = Number(s);
    return Number.isFinite(n) && n > 0 ? n : null;
  }

  async function fetchJson(url) {
    const res = await fetch(url, { cache: 'default' });
    if (!res.ok) throw new Error(`HTTP ${res.status} en ${url}`);
    return res.json();
  }

  async function loadTopFile(ambito, piscina) {
    const key = `${ambito}_${piscina}`;
    if (state.topCache[key]) return state.topCache[key];
    setStatus('Accediendo a información...');
    const url = DATA_FILES.top[ambito]?.[piscina];
    if (!url) return [];
    const data = await fetchJson(url);
    const rows = Array.isArray(data) ? data : (data.rows || []);
    state.topCache[key] = rows;
    return rows;
  }

  async function loadAllTopRows(ambito) {
    const [r50, r25] = await Promise.all([
      loadTopFile(ambito, '50'),
      loadTopFile(ambito, '25')
    ]);
    return [
      ...r50.map((r) => ({ ...r, piscina: r.piscina || '50' })),
      ...r25.map((r) => ({ ...r, piscina: r.piscina || '25' }))
    ];
  }

  function getRecordsForSwimmer(nombre) {
    const target = normalizeText(nombre);
    if (!target) return [];
    return state.records.filter((r) => {
      const holder = normalizeText(r.nadador || r.nombre || r.titular || '');
      return holder && (holder === target || holder.includes(target) || target.includes(holder));
    });
  }

  function renderSortableTable(container, columns, rows, defaultSortKey = null) {
    state.tableData.columns = columns;
    state.tableData.rows = rows;
    if (defaultSortKey && !state.tableData.sortKey) {
      state.tableData.sortKey = defaultSortKey;
      state.tableData.sortDir = 1;
    }

    const draw = () => {
      const filters = state.tableData.filters;
      const sortKey = state.tableData.sortKey;
      const sortDir = state.tableData.sortDir;

      const filtered = rows.filter((row) =>
        columns.every((col) => {
          const f = normalizeText(filters[col.key] || '');
          if (!f) return true;
          const raw = col.filterValue ? col.filterValue(row) : row[col.key];
          return normalizeText(raw).includes(f);
        })
      );

      const sorted = [...filtered].sort((a, b) => {
        if (!sortKey) return 0;
        const col = columns.find((c) => c.key === sortKey);
        const va = col?.sortValue ? col.sortValue(a) : a[sortKey];
        const vb = col?.sortValue ? col.sortValue(b) : b[sortKey];
        if (typeof va === 'number' && typeof vb === 'number') {
          return (va - vb) * sortDir;
        }
        return String(va ?? '').localeCompare(String(vb ?? ''), 'es', { numeric: true }) * sortDir;
      });

      const headHtml = columns
        .map((c) => {
          const arrow = sortKey === c.key ? (sortDir === 1 ? ' ▲' : ' ▼') : '';
          const val = escapeHtml(filters[c.key] || '');
          return `
            <th>
              <div class="th-sort" data-sort="${escapeHtml(c.key)}">${escapeHtml(c.label)}${arrow}</div>
              <input class="th-filter" data-filter="${escapeHtml(c.key)}" value="${val}" placeholder="Filtrar..." />
            </th>`;
        })
        .join('');

      const bodyHtml = sorted.length
        ? sorted
            .map(
              (r) =>
                `<tr>${columns
                  .map((c) => `<td>${c.render ? c.render(r) : escapeHtml(r[c.key] ?? '')}</td>`)
                  .join('')}</tr>`
            )
            .join('')
        : `<tr><td colspan="${columns.length}" class="empty">No hay filas con esos filtros.</td></tr>`;

      container.innerHTML = `
        <div class="controls" style="margin-bottom:10px;">
          <button type="button" class="ghost" id="btnClearColFilters">Limpiar filtros de columnas</button>
          <span class="status" style="margin:0;">${sorted.length} filas</span>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr>${headHtml}</tr></thead>
            <tbody>${bodyHtml}</tbody>
          </table>
        </div>
      `;

      container.querySelectorAll('.th-sort').forEach((el) => {
        el.addEventListener('click', () => {
          const key = el.dataset.sort;
          if (state.tableData.sortKey === key) {
            state.tableData.sortDir *= -1;
          } else {
            state.tableData.sortKey = key;
            state.tableData.sortDir = 1;
          }
          draw();
        });
      });

      container.querySelectorAll('.th-filter').forEach((inp) => {
        inp.addEventListener('input', () => {
          state.tableData.filters[inp.dataset.filter] = inp.value;
          draw();
        });
      });

      const clearBtn = container.querySelector('#btnClearColFilters');
      if (clearBtn) {
        clearBtn.addEventListener('click', () => {
          state.tableData.filters = {};
          draw();
        });
      }
    };

    draw();
  }

  async function syncNadadorClubOptions() {
    const ambito = $('fAmbito')?.value || 'CV';
    const selClub = $('fClubNadador');
    if (!selClub) return;
    try {
      const rows = await loadAllTopRows(ambito);
      const clubs = collectUniqueClubs(rows);
      populateClubSelect(selClub, clubs);
      const pool = selClub.value
        ? rows.filter((r) => normalizeText(r.club) === selClub.value)
        : rows;
      const swimmers = [...new Set(pool.map((r) => String(r.nadador || r.nombre || '').trim()).filter(Boolean))]
        .sort((a, b) => a.localeCompare(b, 'es'));
      const dl = $('nadadoresList');
      if (dl) {
        dl.innerHTML = swimmers.map((s) => `<option value="${escapeHtml(s)}"></option>`).join('');
      }
    } catch {
      // Si falla la carga previa, no bloquea el filtro
    }
  }

  function renderFilters() {
    const fc = $('filtersCard');
    state.tableData.filters = {};
    state.tableData.sortKey = null;

    if (state.view === 'nadador') {
      fc.innerHTML = `
        <div class="controls">
          <select id="fAmbito">
            <option value="CV">CV</option>
            <option value="ESP">ESP</option>
          </select>
          <label>Club:
            <select id="fClubNadador" style="min-width:190px;">
              <option value="">Todos los clubes</option>
            </select>
          </label>
          <label>Nadador:
            <input id="fNadador" type="text" list="nadadoresList" placeholder="Escribe o elige de la lista" style="min-width:220px;" />
            <datalist id="nadadoresList"></datalist>
          </label>
          <label><input id="fSoloAut" type="checkbox" /> Solo especialidades con mínima AUT superada</label>
          <button type="button" class="primary" id="btnBuscar">Analizar</button>
        </div>
      `;
      $('fAmbito').addEventListener('change', async () => {
        if ($('fClubNadador')) $('fClubNadador').value = '';
        await syncNadadorClubOptions();
      });
      $('fClubNadador').addEventListener('change', async () => {
        if ($('fNadador')) $('fNadador').value = '';
        await syncNadadorClubOptions();
        runNadador();
      });
      $('btnBuscar').addEventListener('click', () => runNadador());
      syncNadadorClubOptions();
    } else if (state.view === 'aut') {
      fc.innerHTML = `
        <div class="controls">
          <label>Año:
            <select id="fAno"><option value="">Todos</option><option value="2012">2012</option><option value="2013">2013</option></select>
          </label>
          <label>Sexo:
            <select id="fSexo"><option value="">Todos</option><option value="M">M</option><option value="F">F</option></select>
          </label>
          <button type="button" class="primary" id="btnBuscar">Consultar</button>
        </div>
      `;
      $('btnBuscar').addEventListener('click', runAut);
    } else if (state.view === 'radar') {
      fc.innerHTML = `
        <div class="controls">
          <label>Ámbito:
            <select id="fAmbitoRec">
              <option value="">Todos</option>
              <option value="AUT">Autonómica</option>
              <option value="EST">Nacional</option>
              <option value="AUT->ESP">AUT->ESP</option>
            </select>
          </label>
          <label>Club:
            <select id="fClubRec" style="min-width:190px;">
              <option value="">Todos los clubes</option>
            </select>
          </label>
          <label>Piscina:
            <select id="fPisRec"><option value="">Todas</option><option value="50">50m</option><option value="25">25m</option></select>
          </label>
          <label>Buscar texto:
            <input id="fTextoRec" type="text" placeholder="Nadador, club o prueba" />
          </label>
          <button type="button" class="primary" id="btnBuscar">Filtrar</button>
        </div>
      `;
      populateClubSelect($('fClubRec'), collectUniqueClubs(state.records));
      $('btnBuscar').addEventListener('click', runRadar);
    } else if (state.view === 'topx') {
      fc.innerHTML = `
        <div class="controls">
          <select id="fAmbitoTop"><option value="CV">CV</option><option value="ESP">ESP</option></select>
          <select id="fPisTop"><option value="50">50m</option><option value="25">25m</option></select>
          <label>Límite: <input id="fLimit" type="number" value="25" min="1" max="60" style="width:72px;" /></label>
          <button type="button" class="primary" id="btnBuscar">Cargar TOP</button>
        </div>
      `;
      $('btnBuscar').addEventListener('click', runTopX);
    } else if (state.view === 'top3') {
      fc.innerHTML = `
        <div class="controls">
          <select id="fAmbitoCesa"><option value="CV">CV</option><option value="ESP">ESP</option></select>
          <label><input id="fCesa" type="checkbox" checked /> Filtro CESA (50m: 01/07–31/12/2026 · 25m: 01/10–31/12/2026)</label>
          <button type="button" class="primary" id="btnBuscar">Calcular TOP 3</button>
        </div>
      `;
      $('btnBuscar').addEventListener('click', runTop3);
    } else if (state.view === 'relevos') {
      fc.innerHTML = `
        <div class="controls">
          <label>Club: <input id="fClub" type="text" placeholder="Nombre del club" /></label>
          <button type="button" class="primary" id="btnBuscar">Buscar relevos</button>
        </div>
      `;
      $('btnBuscar').addEventListener('click', runRelevos);
    } else if (state.view === 'historicos') {
      fc.innerHTML = `
        <div class="controls">
          <label>Nadador: <input id="fHistNadador" type="text" placeholder="Nombre del nadador" /></label>
          <button type="button" class="primary" id="btnBuscar">Ver históricos</button>
        </div>
      `;
      $('btnBuscar').addEventListener('click', runHistoricos);
    }
  }

  async function runNadador() {
    setStatus('Accediendo a información...');
    const ambito = $('fAmbito')?.value || 'CV';
    const clubKey = ($('fClubNadador')?.value || '').trim();
    const nombreInput = ($('fNadador')?.value || '').trim();
    const soloAut = Boolean($('fSoloAut')?.checked);

    const allRows = await loadAllTopRows(ambito);
    const clubs = collectUniqueClubs(allRows);
    const clubLabel = clubs.find((c) => c.key === clubKey)?.label || clubKey;

    const clubRows = clubKey
      ? allRows.filter((r) => normalizeText(r.club) === clubKey)
      : allRows;

    const swimmers = [...new Set(
      clubRows
        .map((r) => String(r.nadador || r.nombre || '').trim())
        .filter(Boolean)
    )].sort((a, b) => a.localeCompare(b, 'es'));

    const dl = $('nadadoresList');
    if (dl) {
      dl.innerHTML = swimmers.map((s) => `<option value="${escapeHtml(s)}"></option>`).join('');
    }

    const recs = getRecordsForSwimmer(nombreInput);

    const clubRosterHtml = clubKey
      ? `<div class="holder-box">
           <strong>Nadadores de ${escapeHtml(clubLabel)} (${swimmers.length}):</strong>
           <div class="swimmer-chips">
             <button type="button" class="swimmer-chip ${!nombreInput ? 'active' : ''}" data-swimmer="">Todos</button>
             ${swimmers
               .map(
                 (s) => `<button type="button" class="swimmer-chip ${normalizeText(s) === normalizeText(nombreInput) ? 'active' : ''}" data-swimmer="${escapeHtml(s)}">${escapeHtml(s)}</button>`
               )
               .join('')}
           </div>
         </div>`
      : '';

    const holderHtml = nombreInput
      ? `<div class="holder-box">
           <strong>Récords vigentes que ostenta ${escapeHtml(nombreInput)}:</strong>
           ${
             recs.length
               ? `<ul>${recs
                   .map((r) => {
                     const titulo = formatRecordTitle(r);
                     const marca = r.marca || r.tiempo || '';
                     const fecha = formatRecordDate(r.fecha || '');
                     return `<li><strong>${escapeHtml(titulo)}</strong>${marca ? ` · ${escapeHtml(marca)}` : ''}${fecha ? ` (${escapeHtml(fecha)})` : ''}</li>`;
                   })
                   .join('')}</ul>`
               : ' Ninguno registrado en la tabla de récords vigentes.'
           }
         </div>`
      : '';

    const matches = clubRows.filter((r) => {
      if (!nombreInput) return true;
      return normalizeText(r.nadador || r.nombre || '').includes(normalizeText(nombreInput));
    });

    const filtered = soloAut
      ? matches.filter((r) => Boolean(r.minima_aut || r.aut_superada))
      : matches;

    const rc = $('resultsCard');
    rc.innerHTML = clubRosterHtml + holderHtml + '<div id="nadadorTable"></div>';

    rc.querySelectorAll('.swimmer-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        if ($('fNadador')) $('fNadador').value = btn.dataset.swimmer || '';
        runNadador();
      });
    });

    renderSortableTable(
      $('nadadorTable'),
      [
        { key: 'nadador', label: 'Nadador' },
        { key: 'prueba', label: 'Prueba' },
        { key: 'piscina', label: 'Piscina' },
        { key: 'marca', label: 'Marca', sortValue: (r) => parseMarcaToSeg(r.marca) ?? 999999 },
        { key: 'aqua', label: 'AQUA', sortValue: (r) => Number(r.aqua || 0) },
        { key: 'club', label: 'Club' },
        { key: 'fecha', label: 'Fecha', render: (r) => escapeHtml(formatRecordDate(r.fecha)) }
      ],
      filtered,
      'aqua'
    );
    setStatus('Datos cargados.');
  }

  function runAut() {
    setStatus('Accediendo a información...');
    const ano = $('fAno')?.value || '';
    const sexo = $('fSexo')?.value || '';
    const rows = state.aut.filter((r) => {
      if (ano && String(r.ano || r.year || '') !== ano) return false;
      if (sexo && String(r.sexo || '').toUpperCase() !== sexo) return false;
      return true;
    });

    renderSortableTable(
      $('resultsCard'),
      [
        { key: 'nadador', label: 'Nadador' },
        { key: 'ano', label: 'Año' },
        { key: 'sexo', label: 'Sexo' },
        { key: 'club', label: 'Club' },
        { key: 'prueba', label: 'Prueba' },
        { key: 'marca', label: 'Marca' },
        { key: 'estado', label: 'Estado' }
      ],
      rows
    );
    setStatus('Datos cargados.');
  }

  function runRadar() {
    setStatus('Accediendo a información...');
    const ambFilter = ($('fAmbitoRec')?.value || '').trim().toUpperCase();
    const clubKey = ($('fClubRec')?.value || '').trim();
    const pisFilter = ($('fPisRec')?.value || '').trim();
    const txtFilter = normalizeText($('fTextoRec')?.value || '');

    const rows = state.records.filter((r) => {
      const normAmb = normalizeAmbitoLabel(r.tipo || r.ambito || '').toUpperCase();
      if (ambFilter === 'AUT' && !normAmb.startsWith('AUTON')) return false;
      if (ambFilter === 'EST' && !normAmb.startsWith('NAC')) return false;
      if (ambFilter === 'AUT->ESP' && normAmb !== 'AUT->ESP') return false;
      if (clubKey && normalizeText(r.club || '') !== clubKey) return false;
      if (pisFilter && String(r.piscina || '') !== pisFilter) return false;
      if (txtFilter) {
        const blob = normalizeText(
          `${r.nadador || ''} ${r.club || ''} ${r.prueba || ''} ${r.tipo || ''} ${r.ambito || ''}`
        );
        if (!blob.includes(txtFilter)) return false;
      }
      return true;
    });

    renderSortableTable(
      $('resultsCard'),
      [
        { key: 'nadador', label: 'Nadador' },
        { key: 'club', label: 'Club' },
        { key: 'prueba', label: 'Prueba' },
        { key: 'piscina', label: 'Piscina' },
        { key: 'marca', label: 'Marca' },
        {
          key: 'ambito',
          label: 'Ámbito',
          filterValue: (r) => normalizeAmbitoLabel(r.tipo || r.ambito || ''),
          render: (r) => escapeHtml(normalizeAmbitoLabel(r.tipo || r.ambito || ''))
        },
        {
          key: 'fecha',
          label: 'Fecha',
          filterValue: (r) => formatRecordDate(r.fecha || ''),
          render: (r) => escapeHtml(formatRecordDate(r.fecha || ''))
        }
      ],
      rows
    );
    setStatus('Datos cargados.');
  }

  async function runTopX() {
    setStatus('Accediendo a información...');
    const ambito = $('fAmbitoTop')?.value || 'CV';
    const piscina = $('fPisTop')?.value || '50';
    const limit = Math.min(60, Math.max(1, Number($('fLimit')?.value || 25)));
    const rows = (await loadTopFile(ambito, piscina)).slice(0, limit);

    renderSortableTable(
      $('resultsCard'),
      [
        { key: 'nadador', label: 'Nadador' },
        { key: 'club', label: 'Club' },
        { key: 'prueba', label: 'Prueba' },
        { key: 'marca', label: 'Marca' },
        { key: 'aqua', label: 'AQUA' },
        { key: 'fecha', label: 'Fecha', render: (r) => escapeHtml(formatRecordDate(r.fecha)) }
      ],
      rows
    );
    setStatus('Datos cargados.');
  }

  function inRange(dateStr, startStr, endStr) {
    const s = String(dateStr || '').trim();
    let d = null;
    let m = s.match(/^(\d{2})[\/\-](\d{2})[\/\-](\d{4})$/);
    if (m) d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
    else {
      m = s.match(/^(\d{4})[\/\-](\d{2})[\/\-](\d{2})/);
      if (m) d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    }
    if (!d || Number.isNaN(d.getTime())) return false;
    const start = new Date(startStr);
    const end = new Date(endStr);
    return d >= start && d <= end;
  }

  async function runTop3() {
    setStatus('Accediendo a información...');
    const ambito = $('fAmbitoCesa')?.value || 'CV';
    const cesa = Boolean($('fCesa')?.checked);

    const rows50 = (await loadTopFile(ambito, '50')).filter((r) =>
      cesa ? inRange(r.fecha, '2026-07-01', '2026-12-31') : true
    );
    const rows25 = (await loadTopFile(ambito, '25')).filter((r) =>
      cesa ? inRange(r.fecha, '2026-10-01', '2026-12-31') : true
    );

    const combined = [
      ...rows50.map((r) => ({ ...r, piscina: '50' })),
      ...rows25.map((r) => ({ ...r, piscina: '25' }))
    ];

    const groups = new Map();
    for (const r of combined) {
      const key = `${r.prueba || 'Prueba'} · ${r.piscina}m`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(r);
    }

    const cards = [...groups.entries()].map(([key, list]) => {
      const top3 = [...list]
        .sort((a, b) => Number(b.aqua || 0) - Number(a.aqua || 0))
        .slice(0, 3);
      return `
        <div class="top3-card">
          <div class="top3-head">
            <h4>${escapeHtml(key)}</h4>
            <span class="top3-pis">${cesa ? 'CESA' : 'TOP 3'}</span>
          </div>
          ${top3
            .map(
              (item, i) => `
              <div class="top3-row">
                <span class="top3-medal">#${i + 1}</span>
                <div>
                  <strong>${escapeHtml(item.nadador || '')}</strong>
                  <span class="top3-club">${escapeHtml(item.club || '')}</span>
                </div>
                <div class="top3-mark">
                  ${escapeHtml(item.marca || '')}
                  <span class="top3-aqua">${escapeHtml(item.aqua || 0)} AQUA</span>
                </div>
              </div>`
            )
            .join('')}
        </div>
      `;
    });

    $('resultsCard').innerHTML = cards.length
      ? `<div class="top3-list">${cards.join('')}</div>`
      : '<div class="empty">No hay marcas en el rango seleccionado.</div>';
    setStatus('Datos cargados.');
  }

  function runRelevos() {
    setStatus('Accediendo a información...');
    const club = normalizeText($('fClub')?.value || '');
    const rows = state.relevos.filter((r) =>
      club ? normalizeText(r.club || '').includes(club) : true
    );
    renderSortableTable(
      $('resultsCard'),
      [
        { key: 'club', label: 'Club' },
        { key: 'prueba', label: 'Prueba' },
        { key: 'piscina', label: 'Piscina' },
        { key: 'marca', label: 'Marca' },
        { key: 'fecha', label: 'Fecha', render: (r) => escapeHtml(formatRecordDate(r.fecha)) }
      ],
      rows
    );
    setStatus('Datos cargados.');
  }

  function runHistoricos() {
    setStatus('Accediendo a información...');
    const nombre = normalizeText($('fHistNadador')?.value || '');
    const rows = state.historicos.filter((r) =>
      nombre ? normalizeText(r.nadador || r.nombre || '').includes(nombre) : true
    );
    renderSortableTable(
      $('resultsCard'),
      [
        { key: 'nadador', label: 'Nadador' },
        { key: 'prueba', label: 'Prueba' },
        { key: 'piscina', label: 'Piscina' },
        { key: 'marca', label: 'Marca' },
        { key: 'fecha', label: 'Fecha', render: (r) => escapeHtml(formatRecordDate(r.fecha)) }
      ],
      rows
    );
    setStatus('Datos cargados.');
  }

  async function init() {
    setStatus('Accediendo a información...');
    document.querySelectorAll('#tabs button').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#tabs button').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        state.view = btn.dataset.view;
        renderFilters();
      });
    });

    try {
      const [meta, minimas, records, aut, relevos, historicos] = await Promise.all([
        fetchJson(DATA_FILES.meta).catch(() => null),
        fetchJson(DATA_FILES.minimas).catch(() => []),
        fetchJson(DATA_FILES.records).catch(() => []),
        fetchJson(DATA_FILES.aut).catch(() => []),
        fetchJson(DATA_FILES.relevos).catch(() => []),
        fetchJson(DATA_FILES.historicos).catch(() => [])
      ]);

      state.meta = meta;
      state.minimas = Array.isArray(minimas) ? minimas : (minimas.rows || []);
      state.records = Array.isArray(records) ? records : (records.rows || []);
      state.aut = Array.isArray(aut) ? aut : (aut.rows || []);
      state.relevos = Array.isArray(relevos) ? relevos : (relevos.rows || []);
      state.historicos = Array.isArray(historicos) ? historicos : (historicos.rows || []);

      if (meta?.actualizacion && $('metaBar')) {
        $('metaBar').textContent = `Última actualización RFEN: ${meta.actualizacion} · Proximidad fija: ${PCT_UMBRAL_FIJO}%`;
      }

      renderFilters();
      setStatus('Datos cargados.');
    } catch (err) {
      setStatus(`Error al cargar datos: ${err.message}`);
    }
  }

  init();
})();
