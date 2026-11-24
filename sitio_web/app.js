/* Sitio local de sugerencias Arca · Equipo 3
   Lee data/datos.js, data/accuracy.js y data/ganancias.js, que servidor_red.py genera a partir de la carpeta de datos. Sin dependencias externas. */
(() => {
'use strict';
const D = window.DATOS;
if (!D) {
  // Sin datos todavía: el servidor los está calculando (recalcular.js muestra el avance sobre la red).
  document.getElementById('subtitulo').textContent = 'Todavía no hay datos: abre el sitio con «python servidor_red.py» y presiona «Recalcular».';
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.toggle('active', p.id === 'tab-red'));
  document.querySelectorAll('.tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === 'red'));
  return;
}

/* ---------------- utilidades ---------------- */
const $ = (s, r = document) => r.querySelector(s);
const fmt = (v, d = 1) => Number(v).toLocaleString('es-MX', { minimumFractionDigits: d, maximumFractionDigits: d });
const fmtInt = v => Number(v).toLocaleString('es-MX');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const css = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const titulo = s => s ? s.charAt(0) + s.slice(1).toLowerCase() : s;

/* ---------------- datos ---------------- */
const F = Object.fromEntries(D.campos_tienda.map((c, i) => [c, i]));
const productos = D.productos.map(([sku, nombre, cat]) => ({ sku, nombre, cat }));
const agrup = new Map(D.agrupaciones.map(a => [a.id, a]));
const ORDEN_TAM_LISTA = ['Micro', 'Pequeño', 'Mediano', 'Grande', 'Extra Grande', 'Sin Tamaño'];
const TAM_PROD = ['individual (≤600 ml)', 'familiar (0.6–2 L)', 'familiar grande (>2 L)', 'otros tamaños', 'tamaño sin dato'];
const OTRAS = 'OTRAS CATEGORÍAS', SIN_HIST = 'SIN HISTORIAL';
const capital = s => s ? s.charAt(0) + s.slice(1).toLowerCase() : s;
// Categorías ordenadas por número de tiendas; «Otras» y «Sin historial» al final.
const nPorCat = new Map();
D.agrupaciones.forEach(a => nPorCat.set(a.categoria, (nPorCat.get(a.categoria) || 0) + (a.tiendas_con_sugerencias || 0)));
const CATS = [...nPorCat.keys()].filter(c => c !== OTRAS && c !== SIN_HIST).sort((a, b) => nPorCat.get(b) - nPorCat.get(a))
  .concat([OTRAS, SIN_HIST].filter(c => nPorCat.has(c)));
// Color por categoría: las 3 principales con la paleta categórica; «Otras» y «Sin historial» en gris.
const CAT_VAR = c => c === OTRAS ? '--gS' : c === SIN_HIST ? '--gS2' : ['--g0', '--g1', '--g2'][CATS.indexOf(c)] || '--gS';
const colorCat = c => css(CAT_VAR(c));
const colorAgr = id => colorCat(agrup.get(id).categoria);
// Columnas de la red = categoría × tamaño de producto; filas = zona.
const claveCol = a => a.categoria + '|' + a.tamano_producto;
const COLS = [...new Set(D.agrupaciones.filter(a => a.id !== -1).map(claveCol))]
  .sort((x, y) => { const [cx, tx] = x.split('|'), [cy, ty] = y.split('|'); return CATS.indexOf(cx) - CATS.indexOf(cy) || TAM_PROD.indexOf(tx) - TAM_PROD.indexOf(ty); });
const ROWS = [...new Set(D.agrupaciones.filter(a => a.id !== -1).map(a => a.zona))]
  .sort((a, b) => (a === 'otras zonas') - (b === 'otras zonas') || a.localeCompare(b, 'es'));
const ordenAgr = a => a.id === -1 ? 1e9 : COLS.indexOf(claveCol(a)) * 1e3 + ROWS.indexOf(a.zona);
const ORDEN_AGR = [...D.agrupaciones].sort((a, b) => ordenAgr(a) - ordenAgr(b)).map(a => a.id);
const nombreCorto = a => a.id === -1 ? 'Sin historial' : `${capital(a.categoria)} · ${a.tamano_producto} · ${a.zona}`;
const COB = {
  P: `Principal: sus ${D.meta.configuracion.k} tiendas más parecidas de su zona, comparando categorías y productos Arca que venden (${D.meta.metodo_entregable || 'KNN'})`,
  E: 'Extendida: tiendas parecidas de su grupo por categoría, tamaño y zona',
  S: 'Sin historial: productos más vendidos en general',
};
// Conexiones: tamaños de la misma categoría en la misma zona ('hermano') y el grupo más parecido de otra categoría ('parecido')
const vecAgr = new Map(ORDEN_AGR.map(id => [id, []]));
D.similitud_agrupaciones.forEach(([a, b, sim, tipo]) => { vecAgr.get(a)?.push({ id: b, sim, tipo }); vecAgr.get(b)?.push({ id: a, sim, tipo }); });
const tiendas = D.tiendas.map(r => ({
  id: r[F.store_id], g: r[F.agrupacion], tam: r[F.tamano], zona: r[F.zona], terr: r[F.territorio], canal: r[F.canal],
  cob: r[F.cobertura], catp: r[F.cat_principal], catd: r[F.cat_distintiva], nsku: r[F.sku_distintos], arca: r[F.share_arca],
  sug: r[F.sugerencias].map(([p, punt, vec]) => ({ p: productos[p], punt, vec })),
  top3: F.top3 !== undefined ? (r[F.top3] || []) : [],
  px0: F.x !== undefined ? r[F.x] : null, py0: F.y !== undefined ? r[F.y] : null, panel: F.panel !== undefined ? r[F.panel] : null, vec: F.vecinos !== undefined ? (r[F.vecinos] || []) : [],
  baja: (r[F.baja_rotacion] || []).map(([p, rot, ref, dest]) => ({ p: productos[p], rot, ref, dest: dest.map(([id, esp]) => ({ id, esp })) })),
  x: 0, y: 0, vis: true,
}));
// Productos que cada tienda podría recibir (es destino de otra tienda con baja rotación)
const recibe = new Map();
tiendas.forEach(o => o.baja.forEach(b => b.dest.forEach(x => {
  if (!recibe.has(x.id)) recibe.set(x.id, []); recibe.get(x.id).push({ origen: o.id, p: b.p, esp: x.esp, rot: b.rot });
})));
tiendas.forEach(t => { t.catsSug = new Set(t.sug.map(s => s.p.cat)); t.skus = new Set(t.sug.map(s => s.p.sku)); t.top3Set = new Set(t.top3); t.top3Key = [...t.top3].sort().join(' + '); });

/* ---------------- encabezado ---------------- */
const m = D.meta;
// Fechas: las semanas se identifican por su lunes; un rango de semanas termina el domingo de la última.
const fDia = d => d.toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' });
const fFecha = s => s ? fDia(new Date(s + 'T00:00:00')) : '';
const rango = r => { if (!r) return ''; const f = new Date(r[1] + 'T00:00:00'); f.setDate(f.getDate() + 6); return `${fFecha(r[0])} – ${fDia(f)}`; };
document.querySelectorAll('.js-k').forEach(e => { e.textContent = m.configuracion.k; });
document.querySelectorAll('.js-prueba').forEach(e => { e.textContent = window.ACCURACY ? rango(window.ACCURACY.periodos.prueba) : ''; });
$('#subtitulo').textContent = `${fmtInt(tiendas.length)} tiendas · ventas hasta el ${fFecha(m.corte)}${m.verificado_sellin ? ' · no sugiere lo que la tienda ya recibe' : ''}`;
$('#n-total').textContent = fmtInt(tiendas.length);

/* ---------------- pestañas ---------------- */
let tiendaBuscada = null, tiendaEnMapa = null;   // tienda elegida en «Mi tienda» y la última que se marcó en el mapa
const TABS = ['mitienda', 'inicio', 'hallazgos', 'red', 'accuracy'];
function mostrarTab(ruta) {
  let [nombre, arg] = String(ruta || '').split('/');
  if (!TABS.includes(nombre)) nombre = 'mitienda';
  document.querySelectorAll('.tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === nombre));
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.toggle('active', p.id === 'tab-' + nombre));
  if (nombre === 'red') {
    redimensionar();
    // la tienda que se buscó en «Mi tienda» aparece ya seleccionada en el mapa (una vez por búsqueda)
    const t = tiendaBuscada ? porId.get(tiendaBuscada) : null;
    if (t && tiendaBuscada !== tiendaEnMapa) { tiendaEnMapa = tiendaBuscada; setTimeout(() => { redimensionar(); seleccionar(t, true); }, 30); }
  }
  if (nombre === 'hallazgos') dibujarHallazgos();
  if (nombre === 'inicio') dibujarInicio();
  if (nombre === 'accuracy') dibujarAccuracy();
  if (nombre === 'mitienda') mostrarMiTienda(arg ? decodeURIComponent(arg) : null);
  $('#btn-recalcular').hidden = nombre === 'mitienda';   // recalcular es tarea de Arca, no del tendero
}
const irA = nombre => { history.replaceState(null, '', '#' + nombre); mostrarTab(nombre); window.scrollTo(0, 0); };
document.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', () => irA(b.dataset.tab)));
document.addEventListener('click', e => { const b = e.target.closest('[data-ir]'); if (b) irA(b.dataset.ir); });
window.addEventListener('hashchange', () => mostrarTab(location.hash.slice(1)));

/* =====================================================================
   RED: igual que el método con mejor resultado (KNN mejorado). Cada panel es una ZONA, porque ahí
   se buscan los vecinos. Dentro, la posición sale de una proyección 2D (PCA) del mismo perfil que usa el
   KNN (categorías + productos Arca): las tiendas parecidas quedan cerca. El color es su categoría más frecuente.
   ===================================================================== */
const PASO = 4.4;
const GOLD = Math.PI * (3 - Math.sqrt(5));
const porAgr = new Map(ORDEN_AGR.map(id => [id, []]));
tiendas.forEach(t => porAgr.get(t.g).push(t));
const ZINFO = new Map((D.zonas || []).map(z => [z.id, z]));
const porPanel = new Map();
tiendas.forEach(t => { const p = t.panel || 'Sin zona'; if (!porPanel.has(p)) porPanel.set(p, []); porPanel.get(p).push(t); });
const PANELES = [...[...ZINFO.keys()].sort((a, b) => a.localeCompare(b, 'es')), 'Sin zona', 'Sin historial'].filter(p => porPanel.has(p));
const radioPanel = p => PASO * Math.sqrt(porPanel.get(p).length) * 1.3 + 24;
const hubs = new Map();            // centro de cada panel
const NCOL = 3, GAP_X = 120, GAP_Y = 150;
{
  const filas = []; for (let i = 0; i < PANELES.length; i += NCOL) filas.push(PANELES.slice(i, i + NCOL));
  const anchoCol = [...Array(NCOL)].map((_, j) => Math.max(...filas.map(f => f[j] ? radioPanel(f[j]) : 0)));
  const altoFila = filas.map(f => Math.max(...f.map(radioPanel)));
  let y = 0;
  filas.forEach((f, i) => {
    y += altoFila[i]; let x = 0;
    f.forEach((p, j) => { x += anchoCol[j]; hubs.set(p, { x, y, R: radioPanel(p) }); x += anchoCol[j] + GAP_X; });
    y += altoFila[i] + GAP_Y;
  });
}
const ORD_TAM = { 'Extra Grande': 0, 'Grande': 1, 'Mediano': 2, 'Pequeño': 3, 'Micro': 4 };
porPanel.forEach((lista, p) => {
  const h = hubs.get(p), Rin = h.R - 14;
  const sinPos = lista.filter(t => t.px0 === null || t.px0 === undefined);
  lista.forEach(t => { if (t.px0 !== null && t.px0 !== undefined) { t.x = h.x + t.px0 * Rin; t.y = h.y + t.py0 * Rin; } });
  // tiendas sin perfil (sin historial o sin zona): girasol, al centro las más grandes
  sinPos.sort((a, b) => (ORD_TAM[a.tam] ?? 9) - (ORD_TAM[b.tam] ?? 9) || a.id.localeCompare(b.id));
  const paso = Math.min(PASO, Rin / Math.sqrt(sinPos.length + 6));
  sinPos.forEach((t, i) => { const rr = paso * Math.sqrt(i + 6), a = i * GOLD; t.x = h.x + rr * Math.cos(a); t.y = h.y + rr * Math.sin(a); });
});
const etiquetaPanel = p => { const h = hubs.get(p); return { x: h.x, y: h.y - h.R - 30 }; };

/* ---------------- canvas, vista y dibujo ---------------- */
const canvas = $('#red'), ctx = canvas.getContext('2d');
const vista = { s: 1, tx: 0, ty: 0 };
let W = 0, H = 0, DPR = 1, vistaManual = false, seleccion = null, hover = null, hubHover = null, programado = false;
const aPantalla = (x, y) => [x * vista.s + vista.tx, y * vista.s + vista.ty];
const aMundo = (px, py) => [(px - vista.tx) / vista.s, (py - vista.ty) / vista.s];

function redimensionar() {
  const r = canvas.getBoundingClientRect();
  if (!r.width) return;
  DPR = window.devicePixelRatio || 1;
  W = r.width; H = r.height;
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
  if (!vistaManual) ajustarVista();   // hasta que el usuario mueva la vista, se reencuadra al cambiar el tamaño
  pedirDibujo();
}
// Alto que ocupa la barra de filtros transparente sobre la red (para no encuadrar tiendas debajo de ella)
const altoBarra = () => { const b = $('#barra-filtros'); return b && getComputedStyle(b).position === 'absolute' ? b.offsetTop + b.offsetHeight : 0; };
function ajustarVista(objetivos) {
  // vista completa: incluye el margen de los encabezados de zona (izquierda) y tamaño (arriba)
  const pts = objetivos && objetivos.length ? objetivos : [...tiendas, ...PANELES.map(p => ({ x: etiquetaPanel(p).x, y: etiquetaPanel(p).y - 24 }))];
  if (objetivos && objetivos.length) vistaManual = true;   // enfocada en un subconjunto: no reencuadrar sola
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  pts.forEach(t => { x0 = Math.min(x0, t.x); y0 = Math.min(y0, t.y); x1 = Math.max(x1, t.x); y1 = Math.max(y1, t.y); });
  const pad = objetivos ? 80 : 46;
  const top = altoBarra(), Hu = Math.max(H - top, 120);
  const s = Math.min((W - pad * 2) / Math.max(x1 - x0, 1), (Hu - pad * 2) / Math.max(y1 - y0, 1));
  vista.s = Math.min(Math.max(s, 0.2), 6);
  vista.tx = W / 2 - vista.s * (x0 + x1) / 2;
  vista.ty = top + Hu / 2 - vista.s * (y0 + y1) / 2;
  pedirDibujo();
}
function pedirDibujo() { if (!programado) { programado = true; requestAnimationFrame(dibujar); } }

/* ---------- modos de color del mapa: oportunidad, un producto o categoría ---------- */
const RX = window.RED_EXTRA || null;
const idxDe = new Map(tiendas.map((t, i) => [t, i]));
// venta esperada por semana de cada tienda si adopta sus cambios (sugerencias + mover baja rotación)
const OPORT = new Map();
if (window.GANANCIAS) for (const [pal, P] of Object.entries(window.GANANCIAS.palancas)) {
  if (pal === 'knn' || pal === 'gbm' || pal === 'mov') P.t.forEach((ti, i) => { const id = window.GANANCIAS.tiendas[ti]; OPORT.set(id, (OPORT.get(id) || 0) + P.pot[i] * P.tasa); });
}
const opDe = t => OPORT.get(t.id) || 0;
const nomCorto = n => { const p = String(n).split(' · ').slice(1); if (p.length > 1 && !/ml$/.test(p[p.length - 1])) p.pop(); return p.join(' · ') || String(n); };
const OPZONA = new Map(); tiendas.forEach(t => { const k = t.panel || 'Sin zona'; OPZONA.set(k, (OPZONA.get(k) || 0) + (OPORT.get(t.id) || 0)); });
const cortesOp = (() => { const v = [...OPORT.values()].filter(x => x > 0).sort((a, b) => a - b); return [0.2, 0.4, 0.6, 0.8].map(q => v[Math.floor(q * (v.length - 1))] || 0); })();
const nivelOp = t => { const v = opDe(t); return v <= 0 ? -1 : cortesOp.filter(c => v > c).length; };
// orden de cada tienda dentro de su zona por oportunidad
const rangoZona = new Map();
porPanelLista().forEach(lista => [...lista].sort((a, b) => opDe(b) - opDe(a)).forEach((t, i) => rangoZona.set(t, [i + 1, lista.length])));
function porPanelLista() { const m = new Map(); tiendas.forEach(t => { const k = t.panel || 'Sin zona'; if (!m.has(k)) m.set(k, []); m.get(k).push(t); }); return [...m.values()]; }
// tiendas que venden cada producto (ventana de entrenamiento)
const RX_PROD = RX ? RX.skus.map(([sku, nombre, cat], i) => ({ sku, nombre, cat, i })) : [];
const RX_IDX = new Map(RX_PROD.map(p => [p.sku, p.i]));
const vendeSet = (() => { const cache = new Map(); return i => { if (!cache.has(i)) cache.set(i, new Set(RX.vende[i])); return cache.get(i); }; })();
let modoColor = 'categoria', prodMapa = null;
const lienzoMezcla = document.createElement('canvas').getContext('2d');
const aRGB = c => { lienzoMezcla.fillStyle = '#000'; lienzoMezcla.fillStyle = c; const x = lienzoMezcla.fillStyle;
  if (x.startsWith('#')) return [1, 3, 5].map(i => parseInt(x.slice(i, i + 2), 16)); const m = x.match(/[\d.]+/g); return m ? m.slice(0, 3).map(Number) : [128, 128, 128]; };
const mezcla = (a, b, k) => { const A = aRGB(a), B = aRGB(b); return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * k)).join(',')})`; };
function gruposColor(colores) {
  if (modoColor === 'oportunidad') {
    const base = css('--grid'), alto = css('--m-basket'), bajo = mezcla(css('--surface-2'), css('--m-basket'), 0.3);
    const cols = [0, 1, 2, 3, 4].map(n => mezcla(bajo, alto, n / 4));
    const g = [[[], base, 0.8], ...cols.map((c, n) => [[], c, 0.85 + 0.17 * n])];
    tiendas.forEach(t => g[nivelOp(t) + 1][0].push(t));
    return g;
  }
  if (modoColor === 'producto' && prodMapa) {
    const set = vendeSet(prodMapa.i);
    const g = [[[], css('--grid'), 0.8], [[], css('--g2'), 1], [[], css('--m-basket'), 1.35]];
    tiendas.forEach(t => g[t.skus.has(prodMapa.sku) ? 2 : set.has(idxDe.get(t)) ? 1 : 0][0].push(t));
    return g;
  }
  return [...porAgr].map(([id, lista]) => [lista, colores.get(id), 1]);
}
function leyendaModo() {
  const el_ = $('#leyenda-modo'); if (!el_) return;
  const fila = (c, t_) => `<div><span class="dot" style="background:${c}"></span>${t_}</div>`;
  if (modoColor === 'oportunidad') {
    const c = [0, 2, 4].map(n => mezcla(mezcla(css('--surface-2'), css('--m-basket'), 0.3), css('--m-basket'), n / 4));
    el_.innerHTML = `<b>Venta esperada por semana</b>${fila(c[2], `Más de ${fmtMon(cortesOp[3])}`)}${fila(c[1], `${fmtMon(cortesOp[1])} – ${fmtMon(cortesOp[2])}`)}${fila(c[0], `Menos de ${fmtMon(cortesOp[0])}`)}${fila(css('--grid'), 'Sin cambios sugeridos')}<span class="muted small">Punto más grande = más oportunidad</span>`;
    el_.hidden = false;
  } else if (modoColor === 'producto' && prodMapa) {
    const set = vendeSet(prodMapa.i), nV = tiendas.filter(t => set.has(idxDe.get(t))).length, nS = tiendas.filter(t => t.skus.has(prodMapa.sku)).length;
    el_.innerHTML = `<b>${esc(prodMapa.nombre.split(' · ').slice(1).join(' · ') || prodMapa.nombre)}</b> <span class="muted small">${esc(prodMapa.sku)}</span>
      ${fila(css('--g2'), `Ya lo vende · ${fmtInt(nV)} tiendas`)}${fila(css('--m-basket'), `Se le sugiere · ${fmtInt(nS)} tiendas`)}${fila(css('--grid'), 'No lo vende')}`;
    el_.hidden = false;
  } else if (modoColor === 'producto') { el_.innerHTML = '<b>Elige un producto</b> arriba para ver dónde se vende y a quién se le sugiere.'; el_.hidden = false; }
  else el_.hidden = true;
}

function dibujar() {
  programado = false;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const filtrando = hayFiltros();
  const ink = css('--ink'), ink2 = css('--ink-2'), grid = css('--grid'), surface = css('--surface');
  const colores = new Map(ORDEN_AGR.map(id => [id, colorAgr(id)]));

  // 0) fondo de cada panel (zona)
  PANELES.forEach(p => {
    const h = hubs.get(p), [x, y] = aPantalla(h.x, h.y);
    ctx.beginPath(); ctx.arc(x, y, h.R * vista.s, 0, 7);
    ctx.fillStyle = hubHover === p ? css('--surface-2') : 'transparent'; ctx.fill();
    ctx.strokeStyle = grid; ctx.lineWidth = 1; ctx.stroke();
  });
  // 1) vecinos de la tienda seleccionada (los que generan sus sugerencias)
  if (seleccion && seleccion.vec.length) {
    const [ox, oy] = aPantalla(seleccion.x, seleccion.y);
    ctx.save(); ctx.strokeStyle = ink2; ctx.globalAlpha = 0.55; ctx.lineWidth = 1;
    ctx.beginPath(); seleccion.vec.forEach(v => { const t2 = tiendas[v]; if (!t2) return; const [x, y] = aPantalla(t2.x, t2.y); ctx.moveTo(ox, oy); ctx.lineTo(x, y); }); ctx.stroke();
    ctx.restore();
  }

  // 3) tiendas (con una tienda elegida, las que no tienen relación con ella quedan translúcidas)
  const r = Math.max(1.6, Math.min(1.6 * vista.s, 6.5));
  const nVisibles = tiendas.reduce((n, t) => n + (t.vis ? 1 : 0), 0);
  const envTot = seleccion ? listaEnvia(seleccion) : [], recTot = seleccion ? listaRecibe(seleccion) : [];
  const envia = pagina(envTot, pagEnv).map(x => porId.get(x.d.id)).filter(Boolean);
  const llega = pagina(recTot, pagRec).map(x => porId.get(x.origen)).filter(Boolean);
  const rel = seleccion ? new Set([seleccion, ...seleccion.vec.map(v => tiendas[v]).filter(Boolean), ...envia, ...llega]) : null;
  const ALFA_FONDO = 0.14;
  gruposColor(colores).forEach(([lista, c, escala]) => {
    // primero atenuadas, luego visibles
    ctx.fillStyle = grid; ctx.globalAlpha = 1;
    ctx.beginPath();
    for (const t of lista) if (!t.vis) { const [x, y] = aPantalla(t.x, t.y); ctx.moveTo(x + r, y); ctx.arc(x, y, r * 0.8, 0, 7); }
    ctx.fill();
    // con pocos resultados, los puntos visibles se agrandan y llevan contorno para encontrarlos fácil
    const rv = (filtrando && nVisibles < 400 ? Math.min(Math.max(r * 1.8, 4.5), Math.max(r, 6.5)) : r) * (escala || 1);
    ctx.fillStyle = c;
    for (const capa of rel ? [false, true] : [null]) {   // con selección: primero el fondo translúcido, luego las relacionadas
      ctx.globalAlpha = capa === false ? ALFA_FONDO : 1;
      ctx.beginPath();
      for (const t of lista) if (t.vis && (capa === null || rel.has(t) === capa)) { const [x, y] = aPantalla(t.x, t.y); ctx.moveTo(x + rv, y); ctx.arc(x, y, rv, 0, 7); }
      ctx.fill();
      if (filtrando && nVisibles < 400) { ctx.strokeStyle = ink; ctx.lineWidth = 1.2; ctx.stroke(); }
    }
    ctx.globalAlpha = 1;
  });

  // 4) etiqueta de cada panel: zona, tiendas y Precision@3 de diciembre (clic = perfil de la zona)
  PANELES.forEach(p => {
    const e = etiquetaPanel(p), [x, y] = aPantalla(e.x, e.y), zi = ZINFO.get(p), lista = porPanel.get(p);
    const nv = filtrando ? lista.filter(t => t.vis).length : lista.length;
    const l1 = p === 'Sin historial' ? 'Sin historial de ventas' : capital(p);
    const l2 = (filtrando ? `${fmtInt(nv)} de ${fmtInt(lista.length)} tiendas` : `${fmtInt(lista.length)} tiendas`) +
      (OPZONA.get(p) ? ` · ${fmtMon(OPZONA.get(p))}/sem en juego` : '');
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.font = '600 14px system-ui, sans-serif'; const w1 = ctx.measureText(l1).width;
    ctx.font = '11.5px system-ui, sans-serif'; const w = Math.max(w1, ctx.measureText(l2).width) + 18;
    ctx.globalAlpha = 0.92; ctx.fillStyle = hubHover === p ? css('--surface-2') : surface;
    ctx.beginPath(); ctx.roundRect(x - w / 2, y - 18, w, 40, 7); ctx.fill(); ctx.globalAlpha = 1;
    ctx.strokeStyle = hubHover === p ? ink2 : grid; ctx.lineWidth = 1; ctx.stroke();
    ctx.font = '600 14px system-ui, sans-serif'; ctx.fillStyle = ink; ctx.fillText(l1, x, y);
    ctx.font = '11.5px system-ui, sans-serif'; ctx.fillStyle = ink2; ctx.fillText(l2, x, y + 15);
  });

  // 5) hover y selección
  const anillo = (t, color, rad, ancho) => {
    const [x, y] = aPantalla(t.x, t.y);
    ctx.beginPath(); ctx.arc(x, y, rad + 2, 0, 7); ctx.strokeStyle = surface; ctx.lineWidth = ancho + 2; ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, rad, 0, 7); ctx.strokeStyle = color; ctx.lineWidth = ancho; ctx.stroke();
  };
  // Flechas de productos con baja rotación: hacia afuera = esta tienda los manda; hacia adentro = otra tienda se los manda
  const flecha = (a, b, color) => {
    const [x1, y1] = aPantalla(a.x, a.y), [x2, y2] = aPantalla(b.x, b.y);
    const d = Math.hypot(x2 - x1, y2 - y1); if (d < 4) return;
    const ux = (x2 - x1) / d, uy = (y2 - y1) / d, ini = Math.max(r + 6, 9), fin = Math.max(r + 5, 8), cab = Math.min(10, Math.max(6, d / 6));
    const sx = x1 + ux * ini, sy = y1 + uy * ini, ex = x2 - ux * fin, ey = y2 - uy * fin;
    ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex - ux * cab * 0.6, ey - uy * cab * 0.6); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(ex - ux * cab - uy * cab * 0.55, ey - uy * cab + ux * cab * 0.55);
    ctx.lineTo(ex - ux * cab + uy * cab * 0.55, ey - uy * cab - ux * cab * 0.55); ctx.closePath(); ctx.fill();
  };
  const C_ENVIA = css('--m-basket'), C_LLEGA = css('--good');
  if (seleccion && (envia.length || llega.length)) {
    ctx.save(); ctx.globalAlpha = 0.95;
    envia.forEach(t2 => { anillo(t2, C_ENVIA, Math.max(r + 3, 5.5), 1.5); flecha(seleccion, t2, C_ENVIA); });
    llega.forEach(t2 => { anillo(t2, C_LLEGA, Math.max(r + 3, 5.5), 1.5); flecha(t2, seleccion, C_LLEGA); });
    ctx.restore();
    // leyenda
    const items = [envia.length && [C_ENVIA, `→ Le mandas productos que se te venden poco (${envia.length} de ${envTot.length})`],
                   llega.length && [C_LLEGA, `← Te mandan productos que allá se venden poco (${llega.length} de ${recTot.length})`]].filter(Boolean);
    ctx.font = '12px system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    const lm = $('#leyenda-modo'), altoLm = lm && !lm.hidden ? lm.offsetHeight + 8 : 0;
    const wL = Math.max(...items.map(([, t_]) => ctx.measureText(t_).width)) + 34, hL = items.length * 20 + 12, xL = 14, yL = H - hL - 34 - altoLm;
    ctx.globalAlpha = 0.94; ctx.fillStyle = surface; ctx.beginPath(); ctx.roundRect(xL, yL, wL, hL, 8); ctx.fill(); ctx.globalAlpha = 1;
    ctx.strokeStyle = grid; ctx.lineWidth = 1; ctx.stroke();
    items.forEach(([c_, t_], k) => { const yy = yL + 16 + k * 20; ctx.fillStyle = c_; ctx.fillRect(xL + 10, yy - 2, 14, 4); ctx.fillStyle = ink; ctx.fillText(t_, xL + 30, yy); });
  }
  if (seleccion) {
    seleccion.vec.forEach(v => { const t2 = tiendas[v]; if (t2) anillo(t2, ink2, Math.max(r + 2, 4.5), 1); });
    const [x, y] = aPantalla(seleccion.x, seleccion.y);
    ctx.beginPath(); ctx.arc(x, y, r + 1, 0, 7); ctx.fillStyle = colores.get(seleccion.g); ctx.fill();
    anillo(seleccion, ink, Math.max(r + 5, 8), 2.5);
  }
  if (hover && hover !== seleccion) anillo(hover, ink2, Math.max(r + 3, 6), 1.5);
}

/* ---------------- interacción en la red ---------------- */
function tiendaEn(px, py) {
  const [wx, wy] = aMundo(px, py);
  const lim = Math.max(7 / vista.s, PASO * 0.6);
  let mejor = null, dmin = lim * lim;
  for (const t of tiendas) {
    if (!t.vis && hayFiltros()) continue;
    const dx = t.x - wx, dy = t.y - wy, d = dx * dx + dy * dy;
    if (d < dmin) { dmin = d; mejor = t; }
  }
  return mejor;
}
function hubEn(px, py) {
  // la etiqueta de cada panel (zona) es el área clicable
  for (const p of PANELES) {
    const e = etiquetaPanel(p), [x, y] = aPantalla(e.x, e.y);
    if (Math.abs(px - x) < 95 && py > y - 20 && py < y + 24) return p;
  }
  return null;
}
const tip = $('#tooltip');
function mostrarTip(html, ev) {
  tip.innerHTML = html; tip.hidden = false;
  const w = tip.offsetWidth, h = tip.offsetHeight;
  let x = ev.clientX + 14, y = ev.clientY + 14;
  if (x + w > innerWidth - 8) x = ev.clientX - w - 14;
  if (y + h > innerHeight - 8) y = ev.clientY - h - 14;
  tip.style.left = x + 'px'; tip.style.top = y + 'px';
}
const ocultarTip = () => { tip.hidden = true; };

let arrastre = null;
canvas.addEventListener('pointerdown', e => {
  arrastre = { x: e.clientX, y: e.clientY, tx: vista.tx, ty: vista.ty, movido: false };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', e => {
  const r = canvas.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
  if (arrastre && !(e.buttons & 1)) arrastre = null;   // movimiento sin botón presionado: no es arrastre
  if (arrastre) {
    const dx = e.clientX - arrastre.x, dy = e.clientY - arrastre.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) { arrastre.movido = true; canvas.classList.add('arrastrando'); }
    if (arrastre.movido) { vistaManual = true; vista.tx = arrastre.tx + dx; vista.ty = arrastre.ty + dy; ocultarTip(); pedirDibujo(); return; }
  }
  const hId = hubEn(px, py);
  const t = hId === null ? tiendaEn(px, py) : null;
  if (t !== hover || hId !== hubHover) { hover = t; hubHover = hId; pedirDibujo(); }
  canvas.style.cursor = (t || hId !== null) ? 'pointer' : '';
  if (t) { const rz = rangoZona.get(t), env = t.baja.filter(b => b.dest.length).length, rec = (recibe.get(t.id) || []).length;
    const est = modoColor === 'producto' && prodMapa ? (t.skus.has(prodMapa.sku) ? 'se le sugiere este producto' : vendeSet(prodMapa.i).has(idxDe.get(t)) ? 'ya vende este producto' : 'no vende este producto') : '';
    mostrarTip(`<b>${esc(t.id)}</b><br>${esc(t.tam || '—')} · ${esc(capital(t.zona || '—'))} · ${esc(t.terr || '—')}` +
      (opDe(t) > 0 ? `<br>Venta esperada: <b>${fmtMon(opDe(t))}</b>/sem${rz ? ` · #${fmtInt(rz[0])} de ${fmtInt(rz[1])} en su zona` : ''}` : '') +
      (est ? `<br>${est}` : '') + (env ? `<br>manda ${env} producto(s) a otras tiendas` : '') + (rec ? `<br>podría recibir ${rec} producto(s)` : ''), e); }
  else if (hId !== null) {
    const zi = ZINFO.get(hId);
    mostrarTip(`<b>${esc(capital(hId))}</b><br>${fmtInt(porPanel.get(hId).length)} tiendas${zi ? ` · Precision@3 dic. ${fmt(zi.precision3_dic, 1)}%` : ''}<br>clic para ver el perfil de la zona`, e);
  }
  else ocultarTip();
});
canvas.addEventListener('pointerup', e => {
  const fue = arrastre && arrastre.movido;
  arrastre = null; canvas.classList.remove('arrastrando');
  if (fue) return;
  const r = canvas.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
  const hId = hubEn(px, py);
  if (hId !== null) { mostrarPanel(hId); return; }
  const t = tiendaEn(px, py);
  if (t) seleccionar(t, false);
  else limpiarSeleccion();          // clic en un espacio vacío: se quita la selección
});
canvas.addEventListener('pointercancel', () => { arrastre = null; canvas.classList.remove('arrastrando'); });
canvas.addEventListener('pointerleave', () => { hover = null; hubHover = null; ocultarTip(); pedirDibujo(); });
canvas.addEventListener('wheel', e => {
  e.preventDefault();
  const r = canvas.getBoundingClientRect();
  zoom(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
}, { passive: false });
function zoom(f, cx = W / 2, cy = H / 2) {
  vistaManual = true;
  const s = Math.min(Math.max(vista.s * f, 0.15), 14);
  f = s / vista.s;
  vista.tx = cx - (cx - vista.tx) * f; vista.ty = cy - (cy - vista.ty) * f; vista.s = s;
  pedirDibujo();
}
$('#z-mas').onclick = () => zoom(1.4);
$('#z-menos').onclick = () => zoom(1 / 1.4);
$('#z-reset').onclick = () => { vistaManual = false; ajustarVista(); };
new ResizeObserver(() => { if ($('#tab-red').classList.contains('active')) redimensionar(); }).observe(canvas);

/* ---------------- leyenda ---------------- */
// (la leyenda vive en los filtros de agrupación y en las etiquetas de la red)

/* =====================================================================
   FILTROS
   ===================================================================== */
// Todas las categorías en las que una tienda puede tener más tickets (más frecuentes primero); «Sin historial» al final.
const catTienda = t => t.catp || SIN_HIST;
const nCatTienda = new Map(); tiendas.forEach(t => nCatTienda.set(catTienda(t), (nCatTienda.get(catTienda(t)) || 0) + 1));
const CATS_TODAS = [...nCatTienda.keys()].filter(c => c !== SIN_HIST).sort((a, b) => nCatTienda.get(b) - nCatTienda.get(a) || a.localeCompare(b, 'es'))
  .concat(nCatTienda.has(SIN_HIST) ? [SIN_HIST] : []);
const FILTRO_INICIAL = () => ({ buscar: '', cats: new Set(), sub: '', tprod: '', rot: '', t3cat: '', t3: '', ids: null, idsTxt: '', zona: '', tam: '', terr: '', canal: '', catp: '', catd: '', catsug: '', sku: '' });
const filtro = { ...FILTRO_INICIAL(), zona: '', tam: '', terr: '', canal: '', catp: '', catd: '', catsug: '', sku: '' };
function llenarSelect(sel, valores, todos = 'Todas') {
  const conteo = new Map();
  valores.forEach(v => { if (v) conteo.set(v, (conteo.get(v) || 0) + 1); });
  const ops = [...conteo.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es'));
  sel.innerHTML = `<option value="">${todos}</option>` + ops.map(([v, n]) => `<option value="${esc(v)}">${esc(v)} (${fmtInt(n)})</option>`).join('');
}
{
  const c = new Map(); tiendas.forEach(t => t.tam && c.set(t.tam, (c.get(t.tam) || 0) + 1));
  $('#f-tamano').innerHTML = '<option value="">Todos</option>' +
    [...c.keys()].sort((a, b) => ORDEN_TAM_LISTA.indexOf(a) - ORDEN_TAM_LISTA.indexOf(b)).map(v => `<option value="${esc(v)}">${esc(v)} (${fmtInt(c.get(v))})</option>`).join('');
}
llenarSelect($('#f-territorio'), tiendas.map(t => t.terr), 'Todos');
llenarSelect($('#f-canal'), tiendas.map(t => t.canal), 'Todos');
llenarSelect($('#f-catdist'), tiendas.map(t => t.catd));
llenarSelect($('#f-catsug'), tiendas.flatMap(t => [...t.catsSug]));
llenarSelect($('#f-t3cat'), tiendas.flatMap(t => t.top3));
/* ---------- buscador de categorías (combobox con selección múltiple) ---------- */
const PROD_CAT = D.productos_por_categoria || {};
const sinAcento = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const nombreCat = c => c === SIN_HIST ? 'Sin historial' : capital(c);
const catIn = $('#f-cat-input'), catLista = $('#f-cat-lista');
let catOpciones = [], catActiva = -1;
function pintarCatLista() {
  const q = sinAcento(catIn.value.trim());
  catOpciones = CATS_TODAS.filter(c => !q || sinAcento(nombreCat(c)).includes(q));
  if (catActiva >= catOpciones.length) catActiva = catOpciones.length - 1;
  catLista.innerHTML = catOpciones.map((c, i) => {
    const pc = PROD_CAT[c], sel = filtro.cats.has(c);
    return `<li role="option" data-cat="${esc(c)}" aria-selected="${sel}" class="${i === catActiva ? 'activa' : ''}${sel ? ' elegida' : ''}">
      <span class="ck">${sel ? '✓' : ''}</span><span class="dot" style="background:${colorCat(c)}"></span>
      <span class="c-nom">${esc(nombreCat(c))}</span>
      <span class="c-num">${pc ? `${fmtInt(pc[0])} productos · ` : ''}${fmtInt(nCatTienda.get(c))} ${nCatTienda.get(c) === 1 ? "tienda" : "tiendas"}</span></li>`;
  }).join('') || '<li class="vacia">Ninguna categoría coincide.</li>';
  catLista.querySelector('li.activa')?.scrollIntoView({ block: 'nearest' });
}
const abrirCat = () => { catLista.hidden = false; catIn.setAttribute('aria-expanded', 'true'); pintarCatLista(); };
const cerrarCat = () => { catLista.hidden = true; catIn.setAttribute('aria-expanded', 'false'); catActiva = -1; };
function pintarChips() {
  const cs = CATS_TODAS.filter(c => filtro.cats.has(c));
  $('#f-cat-chips').innerHTML = cs.map(c => `<span class="chip"><span class="dot" style="background:${colorCat(c)}"></span>${esc(nombreCat(c))}` +
    ` <span class="muted">${fmtInt(nCatTienda.get(c))}</span><button type="button" data-quitar="${esc(c)}" aria-label="Quitar ${esc(nombreCat(c))}">×</button></span>`).join('') +
    (cs.length > 1 ? '<button type="button" class="link" data-quitar="__todas">Quitar todas</button>' : '');
}
function alternarCat(c) {
  filtro.cats.has(c) ? filtro.cats.delete(c) : filtro.cats.add(c);
  catIn.value = ''; pintarChips(); pintarCatLista(); aplicarFiltros();
}
catIn.addEventListener('focus', abrirCat);
catIn.addEventListener('click', abrirCat);
catIn.addEventListener('input', () => { catActiva = catIn.value.trim() ? 0 : -1; abrirCat(); });
catIn.addEventListener('keydown', e => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault(); if (catLista.hidden) abrirCat();
    const n = catOpciones.length; if (!n) return;
    catActiva = e.key === 'ArrowDown' ? (catActiva + 1) % n : (catActiva - 1 + n) % n; pintarCatLista();
  } else if (e.key === 'Enter') {
    e.preventDefault(); const c = catOpciones[catActiva >= 0 ? catActiva : 0]; if (c && !catLista.hidden) alternarCat(c);
  } else if (e.key === 'Escape') { cerrarCat(); }
  else if (e.key === 'Backspace' && !catIn.value && filtro.cats.size) { alternarCat(CATS_TODAS.filter(c => filtro.cats.has(c)).pop()); }
});
catLista.addEventListener('mousedown', e => e.preventDefault());   // no perder el foco del buscador al elegir
catLista.addEventListener('click', e => { const li = e.target.closest('li[data-cat]'); if (li) alternarCat(li.dataset.cat); });
catIn.addEventListener('blur', () => setTimeout(cerrarCat, 120));
$('#f-cat-chips').addEventListener('click', e => {
  const b = e.target.closest('[data-quitar]'); if (!b) return;
  if (b.dataset.quitar === '__todas') filtro.cats.clear(); else filtro.cats.delete(b.dataset.quitar);
  pintarChips(); if (!catLista.hidden) pintarCatLista(); aplicarFiltros();
});
$('#f-subgrupo').innerHTML = '<option value="">Todos</option>' + ORDEN_AGR.map(id =>
  `<option value="${id}">${esc(nombreCorto(agrup.get(id)))} (${fmtInt(porAgr.get(id).length)})</option>`).join('');
{
  const c = new Map(); tiendas.forEach(t => { const v = agrup.get(t.g).tamano_producto; if (v) c.set(v, (c.get(v) || 0) + 1); });
  $('#f-tprod').innerHTML = '<option value="">Todos</option>' + [...c.keys()].sort((a, b) => TAM_PROD.indexOf(a) - TAM_PROD.indexOf(b))
    .map(v => `<option value="${esc(v)}">${esc(v)} (${fmtInt(c.get(v))})</option>`).join('');
}
const mapa = { 'f-subgrupo': 'sub', 'f-tprod': 'tprod', 'f-t3cat': 't3cat', 'f-tamano': 'tam', 'f-territorio': 'terr', 'f-canal': 'canal', 'f-catdist': 'catd', 'f-catsug': 'catsug' };
Object.entries(mapa).forEach(([id, k]) => $('#' + id).addEventListener('change', e => {
  filtro[k] = e.target.value; aplicarFiltros();
  if (['sub', 'zona', 'tam', 'tprod'].includes(k)) { const v = tiendas.filter(t => t.vis); ajustarVista(v.length ? v : null); }
}));
$('#bf-mas').onclick = () => {
  const ex = $('#bf-extra'), abrir = ex.hidden;
  ex.hidden = !abrir; $('#bf-mas').setAttribute('aria-expanded', String(abrir));
  $('#bf-mas').innerHTML = (abrir ? 'Menos filtros' : 'Más filtros') + ` <span aria-hidden="true">${abrir ? '▴' : '▾'}</span>`;
  if (!vistaManual) ajustarVista();
};
$('#f-buscar').addEventListener('input', e => { filtro.buscar = e.target.value.trim().toLowerCase(); aplicarFiltros(); });
$('#f-producto-x').onclick = () => { filtro.sku = ''; filtro.ids = null; aplicarFiltros(); };
$('#limpiar').onclick = () => {
  Object.assign(filtro, FILTRO_INICIAL());
  $('#f-buscar').value = ''; Object.keys(mapa).forEach(id => { $('#' + id).value = ''; });
  catIn.value = ''; pintarChips();
  aplicarFiltros(); ajustarVista();
};
function hayFiltros() {
  return !!(filtro.buscar || filtro.sub || filtro.tprod || filtro.rot || filtro.t3cat || filtro.t3 || filtro.ids || filtro.zona || filtro.tam || filtro.terr || filtro.canal || filtro.catp || filtro.catd || filtro.catsug || filtro.sku || filtro.cats.size > 0);
}
function pasa(t) {
  const a = agrup.get(t.g);
  return (!filtro.cats.size || filtro.cats.has(catTienda(t))) && (!filtro.sub || t.g === +filtro.sub) && (!filtro.tprod || a.tamano_producto === filtro.tprod) &&
    (!filtro.rot || (filtro.rot === 'origen' ? t.baja.length > 0 : recibe.has(t.id))) && (!filtro.ids || filtro.ids.has(t.id)) && (!filtro.t3cat || t.top3Set.has(filtro.t3cat)) &&
    (!filtro.buscar || t.id.toLowerCase().includes(filtro.buscar)) &&
    (!filtro.zona || t.zona === filtro.zona) && (!filtro.tam || t.tam === filtro.tam) && (!filtro.terr || t.terr === filtro.terr) &&
    (!filtro.canal || t.canal === filtro.canal) && (!filtro.catp || t.catp === filtro.catp) && (!filtro.catd || t.catd === filtro.catd) &&
    (!filtro.catsug || t.catsSug.has(filtro.catsug)) && (!filtro.sku || t.skus.has(filtro.sku));
}
let visPorPanel = new Map();
function aplicarFiltros() {
  let n = 0;
  const visibles = [];
  tiendas.forEach(t => { t.vis = pasa(t); if (t.vis) { n++; visibles.push(t); } });
  $('#n-filtradas').textContent = fmtInt(n);
  const pw = $('#f-producto-wrap');
  pw.hidden = !filtro.sku && !filtro.ids;
  if (filtro.sku) $('#f-producto-txt').textContent = productos.find(p => p.sku === filtro.sku)?.nombre || filtro.sku;
  else if (filtro.ids) $('#f-producto-txt').textContent = filtro.idsTxt;
  visibles.sort((a, b) => ORDEN_AGR.indexOf(a.g) - ORDEN_AGR.indexOf(b.g) || a.id.localeCompare(b.id));
  visPorPanel = new Map(PANELES.map(p => [p, []]));
  visibles.forEach(t => visPorPanel.get(t.panel || 'Sin zona')?.push(t));
  renderGrupos();
  if (filtro.buscar && n === 1) seleccionar(visibles[0], true);
  pedirDibujo();
}
const porId = new Map(tiendas.map(t => [t.id, t]));

/* ---------------- panel derecho: agrupaciones (zonas) con sus tiendas desplegables ---------------- */
const abiertos = new Set(), limiteGrupo = new Map();
const masComun = (lista, f) => { const c = new Map(); lista.forEach(t => { const v = f(t); if (v) c.set(v, (c.get(v) || 0) + 1); });
  const top = [...c.entries()].sort((x, y) => y[1] - x[1])[0]; return top ? { v: top[0], pct: 100 * top[1] / lista.length, n: top[1] } : null; };
// Resumen fijo de cada agrupación (todas sus tiendas, sin filtros)
const RESUMEN = new Map(PANELES.map(p => {
  const l = porPanel.get(p), sugs = new Map();
  l.forEach(t => t.sug.forEach(s => sugs.set(s.p, (sugs.get(s.p) || 0) + 1)));
  const topS = [...sugs.entries()].sort((x, y) => y[1] - x[1])[0];
  return [p, {
    cat: masComun(l, t => capital(agrup.get(t.g).categoria)), tam: masComun(l, t => t.tam),
    t3: masComun(l, t => t.top3.length ? t.top3Key.split(' + ').map(capital).join(' + ') : null),
    sug: topS ? { p: topS[0], n: topS[1] } : null,
    nbaja: l.reduce((n, t) => n + t.baja.length, 0), tbaja: l.filter(t => t.baja.length).length,
  }];
}));
const nombrePanel = p => p === 'Sin historial' ? 'Sin historial de ventas' : p === 'Sin zona' ? 'Sin zona' : 'Zona ' + capital(p);
function renderGrupos() {
  const filtrando = hayFiltros();
  const html = PANELES.map(p => {
    const todas = porPanel.get(p), vis = visPorPanel.get(p) || [], zi = ZINFO.get(p), r = RESUMEN.get(p);
    if (filtrando && !vis.length) return '';
    const abierto = abiertos.has(p), lim = limiteGrupo.get(p) || 100;
    const fila = (k, v) => v ? `<dt>${k}</dt><dd>${v}</dd>` : '';
    const pct = o => o ? `${esc(o.v)} <span class="muted">(${fmt(o.pct, 0)}%)</span>` : '';
    return `<div class="grupo${abierto ? ' abierto' : ''}" data-p="${esc(p)}">
      <button class="g-head" data-accion="toggle" aria-expanded="${abierto}">
        <span class="chev">▸</span><span class="g-nombre">${esc(nombrePanel(p))}</span>
        <span class="g-n">${filtrando ? `${fmtInt(vis.length)} de ${fmtInt(todas.length)}` : fmtInt(todas.length)} tiendas</span></button>
      ${OPZONA.get(p) ? `<div class="g-kpi"><b>${fmtMon(OPZONA.get(p))}</b> de venta esperada por semana si sus tiendas adoptan los cambios</div>`
        : `<div class="g-kpi muted">${p === 'Sin historial' ? 'Sin ventas previas: reciben los productos más vendidos en general.' : 'Tiendas sin zona asignada.'}</div>`}
      <dl class="attrs g-attrs">
        ${fila('Categoría', pct(r.cat))}${fila('Tamaño', pct(r.tam))}${fila('Top 3', pct(r.t3))}
        ${r.sug ? fila('Más sugerido', `${esc(r.sug.p.nombre)} <span class="muted">(${fmtInt(r.sug.n)} tiendas)</span>`) : ''}
        ${fila('Baja rotación', r.nbaja ? `${fmtInt(r.nbaja)} productos para mover en ${fmtInt(r.tbaja)} tiendas` : 'ninguno')}
      </dl>
      <div class="g-acciones">
        <button class="link" data-accion="toggle">${abierto ? 'Ocultar tiendas ▴' : `Ver tiendas (${fmtInt(vis.length)}) ▾`}</button>
        <button class="link" data-accion="perfil">Perfil completo</button>
        <button class="link" data-accion="red">Ver en la red</button>
      </div>
      ${abierto ? `<ul class="lista">${vis.slice(0, lim).map(t =>
        `<li data-id="${esc(t.id)}" class="${seleccion === t ? 'sel' : ''}"><span class="dot" style="background:${colorAgr(t.g)}"></span><span class="lid">${esc(t.id)}</span>` +
        `<span class="lmeta">${esc(t.tam || '—')} · ${esc(capital(agrup.get(t.g).categoria))}</span></li>`).join('')}</ul>
        ${vis.length > lim ? `<button class="link g-mas" data-accion="mas">Mostrar ${fmtInt(Math.min(100, vis.length - lim))} más (van ${fmtInt(lim)} de ${fmtInt(vis.length)})</button>` : ''}` : ''}
    </div>`;
  }).join('');
  $('#grupos').innerHTML = html || '<p class="muted">Ninguna tienda cumple los filtros.</p>';
}
$('#grupos').addEventListener('click', e => {
  const li = e.target.closest('li[data-id]');
  if (li) { seleccionar(porId.get(li.dataset.id), true); return; }
  const b = e.target.closest('[data-accion]'); if (!b) return;
  const p = b.closest('.grupo').dataset.p, acc = b.dataset.accion;
  if (acc === 'toggle') { abiertos.has(p) ? abiertos.delete(p) : abiertos.add(p); renderGrupos(); }
  else if (acc === 'mas') { limiteGrupo.set(p, (limiteGrupo.get(p) || 100) + 100); renderGrupos(); }
  else if (acc === 'perfil') mostrarPanel(p);
  else if (acc === 'red') { const v = visPorPanel.get(p); ajustarVista(v && v.length ? v : porPanel.get(p)); pedirDibujo(); }
});

/* =====================================================================
   PANEL DE DETALLE
   ===================================================================== */
function porQue(t, s) {
  if (t.cob === 'P') return `${s.punt}% de sus ${s.vec} tiendas más parecidas de su zona (por categorías y productos Arca que venden) ya lo venden.`;
  if (t.cob === 'E') return `${s.punt}% de las ${s.vec} tiendas más parecidas de su grupo ya lo venden.`;
  return `Lo vende el ${s.punt}% de las tiendas activas: es de los productos más populares.`;
}
const DETALLE_VACIO = $('#detalle').innerHTML;
const BTN_VOLVER = `<button class="volver" id="volver-agr" aria-label="Regresar a las agrupaciones" title="Regresar a las agrupaciones">←</button>`;
$("#detalle").addEventListener("click", e => { if (e.target.closest("#volver-agr")) limpiarSeleccion(); });
function limpiarSeleccion() {
  if (!seleccion && $('#detalle').innerHTML === DETALLE_VACIO) return;
  seleccion = null; $("#panel").classList.remove("con-tienda");
  $('#detalle').innerHTML = DETALLE_VACIO;
  document.querySelectorAll('#grupos li.sel').forEach(li => li.classList.remove('sel'));
  pedirDibujo();
}
function seleccionar(t, centrar) {
  seleccion = t; $("#panel").classList.add("con-tienda");
  const pt = t.panel || 'Sin zona';
  if (!abiertos.has(pt) && t.vis) { abiertos.add(pt); renderGrupos(); }
  const vl = visPorPanel.get(pt) || [], pos = vl.indexOf(t);
  if (pos >= (limiteGrupo.get(pt) || 100)) { limiteGrupo.set(pt, Math.ceil((pos + 1) / 100) * 100); renderGrupos(); }
  document.querySelectorAll('#grupos li').forEach(li => li.classList.toggle('sel', li.dataset.id === t.id));
  document.querySelector('#grupos li.sel')?.scrollIntoView({ block: 'nearest' });
  if (centrar) {
    vistaManual = true;
    const s = Math.max(vista.s, 2.2);
    vista.s = s; vista.tx = W / 2 - t.x * s; vista.ty = H / 2 - t.y * s;
  }
  const a = agrup.get(t.g);
  const fila = (k, v) => v === null || v === undefined || v === '' ? '' : `<dt>${k}</dt><dd>${esc(v)}</dd>`;
  const rz = rangoZona.get(t);
  if (pagDe !== t) { pagEnv = 0; pagRec = 0; pagDe = t; }
  $('#detalle').innerHTML = `
    ${BTN_VOLVER}
    <div class="t-id">${esc(t.id)}</div>
    <div class="agr-badge">${[t.tam, t.zona && capital(t.zona), t.terr, t.canal].filter(Boolean).map(esc).join(' · ')}</div>
    <div class="red-op">
      <div><b>${opDe(t) > 0 ? fmtMon(opDe(t)) : '—'}</b><span>venta esperada por semana si adopta sus cambios</span></div>
      ${rz ? `<div><b>#${fmtInt(rz[0])}</b><span>de ${fmtInt(rz[1])} tiendas en su zona por oportunidad</span></div>` : ''}
    </div>
    <a class="rc-sec ficha-btn" href="#mitienda/${encodeURIComponent(t.id)}">Ver sus 3 productos sugeridos (ficha de la tienda) →</a>
    <h3 class="red-h">Intercambios de productos que se venden poco</h3>
    <div id="intercambios"></div>`;
  pintarIntercambios(t);
  const bv = $('#ver-vecinos');
  if (bv) bv.onclick = () => { filtro.buscar = ''; $('#f-buscar').value = ''; filtro.ids = new Set([t.id, ...t.vec.map(v => tiendas[v].id)]); filtro.idsTxt = `vecinas de ${t.id}`;
    aplicarFiltros(); ajustarVista(tiendas.filter(x => filtro.ids.has(x.id))); seleccionar(t, false); };
  pedirDibujo();
}
// Intercambios de 3 en 3: lo que manda (primero lo que menos se vende aquí) y lo que recibe (primero lo que más se vendería aquí)
const POR_PAG = 3;
let pagEnv = 0, pagRec = 0, pagDe = null;
// cada fila es un par producto → tienda destino: primero lo que menos se vende aquí y, en empate, el destino que más lo vendería
const listaEnvia = t => t.baja.flatMap(b => b.dest.map(d => ({ b, d }))).sort((x, y) => x.b.rot - y.b.rot || y.d.esp - x.d.esp);
const listaRecibe = t => [...(recibe.get(t.id) || [])].sort((a, b) => b.esp - a.esp);
const pagina = (lista, pag) => lista.slice(pag * POR_PAG, pag * POR_PAG + POR_PAG);
function pintarIntercambios(t) {
  const cont = $('#intercambios'); if (!cont) return;
  const env = listaEnvia(t), rec = listaRecibe(t), nomP = n => esc(String(n).split(' · ').slice(1).join(' · ') || n);
  const pager = (tipo, pag, total) => total <= POR_PAG ? '' : `<span class="pager">
      <button type="button" data-pag="${tipo}" data-d="-1" ${pag === 0 ? 'disabled' : ''} aria-label="Anteriores">‹</button>
      <span>${pag * POR_PAG + 1}–${Math.min(total, (pag + 1) * POR_PAG)} de ${total}</span>
      <button type="button" data-pag="${tipo}" data-d="1" ${(pag + 1) * POR_PAG >= total ? 'disabled' : ''} aria-label="Siguientes">›</button></span>`;
  cont.innerHTML =
    (env.length ? `<div class="red-sub envia"><span>→ Manda a otras tiendas</span>${pager('env', pagEnv, env.length)}</div>` +
      pagina(env, pagEnv).map(({ b, d }) => `<div class="red-mov"><span>${nomP(b.p.nombre)}</span>
        <span class="muted small">aquí ~${fmt(b.rot, 1)}/sem → <button class="link" data-ir-t="${esc(d.id)}">${esc(d.id)}</button> (allá ~${fmt(d.esp, 1)}/sem)</span></div>`).join('') : '') +
    (rec.length ? `<div class="red-sub recibe"><span>← Recibe de otras tiendas</span>${pager('rec', pagRec, rec.length)}</div>` +
      pagina(rec, pagRec).map(x => `<div class="red-mov"><span>${nomP(x.p.nombre)}</span>
        <span class="muted small">de <button class="link" data-ir-t="${esc(x.origen)}">${esc(x.origen)}</button> · aquí se vendería ~${fmt(x.esp, 1)}/sem</span></div>`).join('') : '') +
    (!env.length && !rec.length ? '<p class="muted small">No tiene productos para mandar ni recibir.</p>' : '');
  cont.querySelectorAll('button[data-ir-t]').forEach(b => b.onclick = () => seleccionar(porId.get(b.dataset.irT), true));
  cont.querySelectorAll('button[data-pag]').forEach(b => b.onclick = () => {
    if (b.dataset.pag === 'env') pagEnv += +b.dataset.d; else pagRec += +b.dataset.d;
    pintarIntercambios(t); pedirDibujo();
  });
}
function mostrarPanel(p) {
  const lista = porPanel.get(p), zi = ZINFO.get(p);
  const cuenta = f => { const c = new Map(); lista.forEach(t => { const v = f(t); if (v) c.set(v, (c.get(v) || 0) + 1); }); return [...c.entries()].sort((x, y) => y[1] - x[1]); };
  const barras = (pares, total, ancho = 150) => pares.slice(0, 6).map(([k, n]) => `
      <div style="display:flex;gap:8px;align-items:center;font-size:12px;margin:3px 0">
        <span style="width:${ancho}px;flex:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(k)}">${esc(k)}</span>
        <span class="barra" style="flex:1;margin:0"><i style="width:${100 * n / total}%"></i></span>
        <span style="width:38px;text-align:right">${fmt(100 * n / total, 0)}%</span></div>`).join('');
  const sugs = new Map(); lista.forEach(t => t.sug.forEach(s => sugs.set(s.p, (sugs.get(s.p) || 0) + 1)));
  const topS = [...sugs.entries()].sort((x, y) => y[1] - x[1]).slice(0, 5);
  const topT = [...lista].filter(t => opDe(t) > 0).sort((x, y) => opDe(y) - opDe(x)).slice(0, 10);
  const faltaZ = new Map();
  if (window.GANANCIAS) { const G_ = window.GANANCIAS, ids = new Set(lista.map(t => t.id));
    for (const [pal, P] of Object.entries(G_.palancas)) if (pal === 'gbm' || pal === 'knn') P.t.forEach((ti, i) => { if (ids.has(G_.tiendas[ti])) { const k = P.k[i]; faltaZ.set(k, (faltaZ.get(k) || 0) + P.pot[i] * P.tasa); } });
  }
  const topF = [...faltaZ.entries()].sort((x, y) => y[1] - x[1]).slice(0, 6).map(([k, v]) => [window.GANANCIAS.productos[k], v]);
  seleccion = null; $("#panel").classList.add("con-tienda");
  $('#detalle').innerHTML = `
    ${BTN_VOLVER}<div class="agr-badge" style="margin-top:0"><b style="color:var(--ink);font-size:16px">${esc(p === 'Sin historial' ? 'Sin historial de ventas' : 'Zona ' + capital(p))}</b></div>
    <div class="red-op"><div><b>${fmtMon(OPZONA.get(p) || 0)}</b><span>venta esperada por semana si sus tiendas adoptan los cambios</span></div>
      <div><b>${fmtInt(lista.length)}</b><span>tiendas</span></div></div>
    ${topT.length ? `<h3 class="red-h">Las 10 tiendas con más oportunidad</h3>
      <ul class="red-lista">${topT.map((t, i) => `<li><button class="link" data-ir-t="${esc(t.id)}">${i + 1}. ${esc(t.id)}</button><b>${fmtMon(opDe(t))}/sem</b></li>`).join('')}</ul>` : ''}
    ${topF.length ? `<h3 class="red-h">Productos que más le faltan a la zona</h3>
      <ul class="red-lista">${topF.map(([pr, v]) => `<li><span>${esc(String(pr[1]).split(' · ').slice(1).join(' · ') || pr[1])} <span class="muted">· ${esc(titulo(pr[2]))}</span></span><b>${fmtMon(v)}/sem</b></li>`).join('')}</ul>` : ''}
    <h3 class="red-h">Cómo son sus tiendas</h3>
    <dl class="attrs">
      <dt>Tiendas</dt><dd>${fmtInt(lista.length)}${zi ? ` (${fmtInt(zi.evaluadas)} evaluadas en la prueba)` : ''}</dd>
      <dt>Para mover</dt><dd>${fmtInt(lista.reduce((n, t) => n + t.baja.length, 0))} productos de baja rotación en ${fmtInt(lista.filter(t => t.baja.length).length)} tiendas</dd>
    </dl>
    <h3>Categoría más frecuente</h3>${barras(cuenta(t => capital(agrup.get(t.g).categoria)), lista.length)}
    <h3 style="margin-top:10px">Top 3 categorías más comunes</h3>${barras(cuenta(t => t.top3.length ? t.top3Key.split(' + ').map(capital).join(' + ') : null), lista.length, 190)}
    <h3 style="margin-top:10px">Tamaño de tienda</h3>${barras(cuenta(t => t.tam), lista.length)}
    <h3 style="margin-top:10px">Productos más sugeridos</h3>
    ${topS.map(([pr, n]) => `<div style="font-size:12px;margin:4px 0"><b>${fmtInt(n)}</b> tiendas · ${esc(pr.nombre)}</div>`).join('')}
    ${zi ? '<button class="link" id="solo-zona" style="margin-top:8px">Ver esta zona en la red →</button>' : ''}`;
  const b = $('#solo-zona');
  if (b) b.onclick = () => { ajustarVista(lista); pedirDibujo(); };
  $('#detalle').querySelectorAll('button[data-ir-t]').forEach(x => x.onclick = () => seleccionar(porId.get(x.dataset.irT), true));
  pedirDibujo();
}
function mostrarAgrupacion(id) {
  const a = agrup.get(id), lista = porAgr.get(id);
  const cuenta = (f) => { const c = new Map(); lista.forEach(t => { const v = f(t); if (v) c.set(v, (c.get(v) || 0) + 1); }); return [...c.entries()].sort((x, y) => y[1] - x[1]); };
  const sugs = new Map(); lista.forEach(t => t.sug.forEach(s => sugs.set(s.p, (sugs.get(s.p) || 0) + 1)));
  const topS = [...sugs.entries()].sort((x, y) => y[1] - x[1]).slice(0, 5);
  const barras = (pares, total) => pares.slice(0, 5).map(([k, n]) => `
      <div style="display:flex;gap:8px;align-items:center;font-size:12px;margin:3px 0">
        <span style="width:110px;flex:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(titulo(k))}</span>
        <span class="barra" style="flex:1;margin:0"><i style="width:${100 * n / total}%;background:${colorAgr(id)}"></i></span>
        <span style="width:38px;text-align:right">${fmt(100 * n / total, 0)}%</span></div>`).join('');
  seleccion = null; $("#panel").classList.add("con-tienda");
  $('#detalle').innerHTML = `
    ${BTN_VOLVER}<div class="agr-badge" style="margin-top:0"><span class="dot" style="background:${colorAgr(id)};width:14px;height:14px"></span><b style="color:var(--ink);font-size:15px">${esc(nombreCorto(a))}</b></div>
    <p class="muted" style="font-size:12.5px;margin:0 0 10px">${esc(a.descripcion)}</p>
    <dl class="attrs">
      <dt>Tiendas</dt><dd>${fmtInt(lista.length)}</dd>
      ${a.precision3_knn_pct !== null ? `<dt>Precision@3 (dic.)</dt><dd>${fmt(a.precision3_knn_pct, 1)}%</dd>` : ''}
      ${vecAgr.get(id).map(v => `<dt>${v.tipo === 'hermano' ? 'Otro tamaño, misma zona' : 'Más parecido'}</dt><dd><button class="link" data-agr="${v.id}">${esc(nombreCorto(agrup.get(v.id)))}</button></dd>`).join('')}
      <dt>Para mover</dt><dd>${fmtInt(lista.reduce((n, t) => n + t.baja.length, 0))} productos de baja rotación en ${fmtInt(lista.filter(t => t.baja.length).length)} tiendas</dd>
    </dl>
    <h3>Top 3 categorías más comunes</h3>${barras(cuenta(t => t.top3.length ? t.top3Key : null).map(([k, n]) => [k.split(' + ').map(capital).join(' + '), n]), lista.length).replace(/width:110px/g, 'width:190px')}
    <h3 style="margin-top:10px">Tamaño de tienda</h3>${barras(cuenta(t => t.tam), lista.length)}
    <h3 style="margin-top:10px">Categoría distintiva de sus tiendas</h3>${barras(cuenta(t => t.catd), lista.length)}
    <h3 style="margin-top:10px">Territorio</h3>${barras(cuenta(t => t.terr), lista.length)}
    <h3 style="margin-top:10px">Productos más sugeridos</h3>
    ${topS.map(([p, n]) => `<div style="font-size:12px;margin:4px 0"><b>${fmtInt(n)}</b> tiendas · ${esc(p.nombre)}</div>`).join('')}
    <button class="link" id="solo-agr" style="margin-top:8px">Mostrar solo este grupo →</button>`;
  $('#solo-agr').onclick = () => {
    filtro.sub = String(id); $('#f-subgrupo').value = String(id);
    aplicarFiltros(); ajustarVista(lista);
  };
  $('#detalle').querySelectorAll('button[data-agr]').forEach(b => b.onclick = () => mostrarAgrupacion(+b.dataset.agr));
  pedirDibujo();
}

/* =====================================================================
   RENDIMIENTO: gráficas SVG
   ===================================================================== */
const svgNS = 'http://www.w3.org/2000/svg';
function el(tag, attrs = {}, padre) {
  const e = document.createElementNS(svgNS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) e.setAttribute(k, v);
  if (padre) padre.appendChild(e);
  return e;
}
function txt(padre, x, y, s, attrs = {}) { const t = el('text', { x, y, ...attrs }, padre); t.textContent = s; return t; }
function conTip(nodo, html) {
  nodo.addEventListener('pointerenter', e => mostrarTip(html, e));
  nodo.addEventListener('pointermove', e => mostrarTip(html, e));
  nodo.addEventListener('pointerleave', ocultarTip);
}
const ticks = (max, n = 5) => {
  const paso0 = max / n, mag = 10 ** Math.floor(Math.log10(paso0)), r = paso0 / mag;
  const paso = (r <= 1 ? 1 : r <= 2 ? 2 : r <= 2.5 ? 2.5 : r <= 5 ? 5 : 10) * mag;
  const out = []; for (let v = 0; v <= max + 1e-9; v += paso) out.push(+v.toFixed(6)); return out;
};
// Barra con extremo de datos redondeado (4px) y base recta en la línea base.
function barraH(g, x, y, w, h, color) {
  const r = Math.min(4, w, h / 2);
  el('path', { d: `M${x},${y} h${w - r} a${r},${r} 0 0 1 ${r},${r} v${h - 2 * r} a${r},${r} 0 0 1 ${-r},${r} h${-(w - r)} z`, fill: color }, g);
}
function barraV(g, x, y0, w, h, color) {
  const r = Math.min(4, h, w / 2);
  el('path', { d: `M${x},${y0} v${-(h - r)} a${r},${r} 0 0 1 ${r},${-r} h${w - 2 * r} a${r},${r} 0 0 1 ${r},${r} v${h - r} z`, fill: color }, g);
}

function md(texto) {
  const lineas = texto.trim().split('\n'); let html = '', lista = null;
  const inline = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*(.+?)\*/g, '<i>$1</i>').replace(/`(.+?)`/g, '<code>$1</code>');
  const cerrar = () => { if (lista) { html += `</${lista}>`; lista = null; } };
  lineas.forEach(l => {
    const t = l.trim();
    if (!t) return;
    if (t.startsWith('### ')) { cerrar(); html += `<h2>${inline(t.slice(4))}</h2>`; }
    else if (/^\d+\.\s/.test(t)) { if (lista !== 'ol') { cerrar(); html += '<ol>'; lista = 'ol'; } html += `<li>${inline(t.replace(/^\d+\.\s/, ''))}</li>`; }
    else if (t.startsWith('- ')) { if (lista !== 'ul') { cerrar(); html += '<ul>'; lista = 'ul'; } html += `<li>${inline(t.slice(2))}</li>`; }
    else { cerrar(); html += `<p>${inline(t)}</p>`; }
  });
  cerrar(); return html;
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  pedirDibujo(); if (hallazgosListo) dibujarHallazgos();
  if (inicioListo) dibujarInicio(true); if (accListo) dibujarAccuracy(true);
});

/* =====================================================================
   HALLAZGOS DE VENTAS (notebook 6h): los 6 con más diferencia en ingresos
   ===================================================================== */
const HV = D.hallazgos_ventas;
let hallazgosListo = false;
const fmtMon = v => v === null || v === undefined ? '—' : Math.abs(v) >= 1e6 ? `$${fmt(v / 1e6, 1)} M` : Math.abs(v) >= 1e4 ? `$${fmtInt(Math.round(v / 1e3))} mil` : `$${fmtInt(Math.round(v))}`;
const CORTO_H = { sugerencias: 'Llevar las 3 sugerencias del KNN', baja_rotacion: 'Mover productos de baja rotación', categorias_faltantes: 'Categorías Arca que faltan',
  participacion_refrescos: 'Competencia en refrescos', participacion_otras: 'Competencia en agua, jugos e isotónicos', caida_arca: 'Venta Arca en caída',
  arca_bajo: 'Poco Arca en tiendas que venden normal', surtido_corto: 'Surtido Arca corto' };
const cortoH = h => h.corto || CORTO_H[h.id] || h.titulo;
const capCat = s => capital(s).replace(' rtd', ' RTD').replace('Isotonicos', 'Isotónicos');
function chHallazgos(lista) {
  const cont = $('#ch-hall'); cont.innerHTML = '';
  const conEsp = lista.some(h => h.esperado !== null);
  cont.insertAdjacentHTML('beforeend', `<div class="leg"><span><i style="background:${css('--m-knn-claro')}"></i>Venta en juego: si estas tiendas vendieran como las parecidas</span>` +
    (conEsp ? `<span><i style="background:${css('--m-knn')}"></i>Venta esperada</span>` : '') + '</div>');
  const W = 960, fila = 52, top = 6, izq = 330, der = 120, Hh = top + fila * lista.length + 26;
  const svg = el('svg', { viewBox: `0 0 ${W} ${Hh}`, role: 'img', 'aria-label': 'Potencial de venta semanal por hallazgo' }, cont);
  const max = Math.max(...lista.map(h => h.potencial)) * 1.02, xs = v => izq + (W - izq - der) * v / max;
  ticks(max, 4).forEach(v => { el('line', { x1: xs(v), x2: xs(v), y1: top, y2: Hh - 22, class: 'grid' }, svg); txt(svg, xs(v), Hh - 6, fmtMon(v), { 'text-anchor': 'middle' }); });
  lista.forEach((h, i) => {
    const y = top + i * fila, bh = 22, yb = y + (fila - bh) / 2 - 4;
    txt(svg, 0, yb + 9, `${i + 1}. ${cortoH(h)}`, { class: 't-ink' });
    txt(svg, 0, yb + 26, `${fmtInt(h.tiendas)} tiendas (${fmt(h.pct_tiendas, 0)}% del total)`);
    barraH(svg, izq, yb, Math.max(xs(h.potencial) - izq, 1), bh, css('--m-knn-claro'));
    if (h.esperado !== null) barraH(svg, izq, yb, Math.max(xs(h.esperado) - izq, 1), bh, css('--m-knn'));
    txt(svg, xs(h.potencial) + 8, yb + 15, `${fmtMon(h.potencial)}/sem`, { class: 't-strong' });
    const hit = el('rect', { x: 0, y, width: W, height: fila, class: 'hit' }, svg);
    conTip(hit, `<b>${esc(h.titulo)}</b><br>${fmtInt(h.tiendas)} tiendas (${fmt(h.pct_tiendas, 1)}%)<br>Potencial: ${fmtMon(h.potencial)} por semana (${fmt(h.pct_venta_arca, 1)}% de la venta Arca)` +
      (h.esperado !== null ? `<br>Esperado: ${fmtMon(h.esperado)} por semana` : '') + '<br>clic para ir al detalle');
    hit.style.cursor = 'pointer';
    hit.addEventListener('click', () => document.getElementById('h-' + h.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  });
  el('line', { x1: izq, x2: izq, y1: top, y2: Hh - 22, class: 'axis' }, svg);
}
function tarjetaHallazgo(h, i) {
  const maxZ = Math.max(...h.por_zona.map(z => z.potencial), 1);
  const zonas = h.por_zona.filter(z => z.tiendas > 0).sort((a, b) => b.potencial - a.potencial).map(z => `
    <div class="h-barra"><span class="h-et">${esc(z.zona === 'Sin zona' ? z.zona : capital(z.zona))}</span>
      <span class="barra"><i style="width:${100 * z.potencial / maxZ}%"></i></span>
      <span class="h-val">${fmtMon(z.potencial)} <span class="muted">· ${fmtInt(z.tiendas)}</span></span></div>`).join('');
  const top = (h.top || []).map(x => `<li><span>${esc(x.producto || capCat(x.categoria || ''))}</span><span class="muted">${fmtInt(x.tiendas)} tiendas · ${fmtMon(x.potencial)}/sem</span></li>`).join('');
  const topTit = h.top && h.top.length ? (h.top[0].sku ? 'Productos con más potencial' : 'Por categoría') : '';
  return `<article class="card h-card" id="h-${esc(h.id)}">
    <div class="h-head"><span class="h-num">${i + 1}</span><h2>${esc(h.titulo)}</h2></div>
    <p class="h-que">${esc(h.que)}</p>
    <div class="h-stats">
      <div><b>${fmtInt(h.tiendas)}</b><span>tiendas afectadas (${fmt(h.pct_tiendas, 0)}%)</span></div>
      <div><b>${fmtMon(h.potencial)}</b><span>potencial por semana (${fmt(h.pct_venta_arca, 1)}% de la venta Arca)</span></div>
      ${h.esperado !== null ? `<div><b>${fmtMon(h.esperado)}</b><span>esperado por semana con la tasa validada</span></div>`
        : `<div><b>${fmtMon(h.por_tienda)}</b><span>por tienda afectada (mediana, por semana)</span></div>`}
    </div>
    <h3>Potencial por zona <span class="muted">· tiendas</span></h3>${zonas}
    ${top ? `<h3 style="margin-top:10px">${topTit}</h3><ul class="h-top">${top}</ul>` : ''}
    <p class="h-accion"><b>Qué hacer:</b> ${esc(String(h.accion).replace('la pestaña de la red', 'la pestaña Tiendas'))}</p>
  </article>`;
}
function dibujarHallazgos() {
  if (!HV) {
    $('#h-intro').textContent = 'Todavía no hay oportunidades calculadas: presiona «Recalcular».'; return;
  }
  const c = HV.contexto, lista = HV.lista.slice(0, 6);
  if (!hallazgosListo) {
    const masExt = [...lista].sort((a, b) => b.tiendas - a.tiendas).find(h => h.id !== 'sugerencias') || lista[0];
    $('#h-kpis').innerHTML = [
      [fmtMon(c.venta_arca_semanal), `venta Arca actual por semana en ${fmtInt(c.tiendas_activas)} tiendas`],
      [fmtMon(lista[0].potencial), `venta en juego por semana en la oportunidad más grande (${cortoH(lista[0]).replace(/^\w/, c => c.toLowerCase())})`],
      [`${fmtInt(masExt.tiendas)}`, `tiendas en la oportunidad más extendida (${cortoH(masExt).replace(/^\w/, c => c.toLowerCase())})`],
      [fmtMon(Math.max(...lista.map(h => h.esperado || 0))), 'mayor venta esperada por semana'],
    ].map(([v, l]) => `<div class="kpi"><div class="v">${v}</div><div class="l">${esc(l)}</div></div>`).join('');
    $('#h-intro').textContent = 'Cada tienda se compara con tiendas parecidas (misma zona y tamaño). Estas son las 6 oportunidades con más venta en juego; toca una barra para ver qué hacer.';
    $('#h-cards').innerHTML = lista.map(tarjetaHallazgo).join('');
    hallazgosListo = true;
  }
  chHallazgos(lista);
}

/* =====================================================================
   INICIO y ACCURACY (data/accuracy.js, generados por exportar_sitio.py al iniciar servidor_red.py)
   ===================================================================== */
const A = window.ACCURACY || null;
let inicioListo = false, accListo = false, accFase = 'B', accCorte = 'prueba';
const signo = v => (v > 0 ? '+' : '') + fmt(v, 1);

// Barras horizontales genéricas: filas = [{label, v, color, txt, extra, tip, strong}]
function hbars(cont, filas, { W = 900, fh = 30, izq = 260, der = 150, max = null, sufijo = '%', ejes = true } = {}) {
  const top = 4, Hh = top + filas.length * fh + (ejes ? 22 : 4);
  const svg = el('svg', { viewBox: `0 0 ${W} ${Hh}`, role: 'img' }, cont);
  const mx = max ?? Math.max(...filas.map(f => f.v)) * 1.05, xs = v => izq + (W - izq - der) * v / mx;
  if (ejes) ticks(mx, 5).forEach(v => { el('line', { x1: xs(v), x2: xs(v), y1: top, y2: Hh - 20, class: 'grid' }, svg); txt(svg, xs(v), Hh - 5, fmt(v, 0) + sufijo, { 'text-anchor': 'middle' }); });
  filas.forEach((f, i) => {
    const y = top + i * fh;
    txt(svg, izq - 10, y + fh / 2 + 4, f.label, { 'text-anchor': 'end', class: f.strong ? 't-strong' : 't-ink' });
    barraH(svg, izq, y + 6, Math.max(xs(f.v) - izq, 1), fh - 12, f.color);
    txt(svg, xs(f.v) + 8, y + fh / 2 + 4, f.txt ?? fmt(f.v, 1) + sufijo, { class: 't-strong' });
    if (f.extra) txt(svg, xs(f.v) + 64, y + fh / 2 + 4, f.extra);
    if (f.tip) conTip(el('rect', { x: 0, y, width: W, height: fh, class: 'hit' }, svg), f.tip);
  });
  el('line', { x1: izq, x2: izq, y1: top, y2: Hh - (ejes ? 20 : 0), class: 'axis' }, svg);
  return svg;
}

// Tarjetas con los 3 accuracies
function tarjetasAcc(cont, grande) {
  if (!A) { cont.innerHTML = '<p class="muted">No se encontró data/accuracy.js: presiona «Recalcular».</p>'; return; }
  cont.innerHTML = A.tres.map((t, i) => `
    <article class="acc-card${grande ? ' grande' : ''}">
      <div class="acc-top"><span class="acc-num">${i + 1}</span><h3>${esc(t.titulo)}</h3></div>
      <p class="acc-sub">${esc(t.sub)}</p>
      <div class="acc-v">${fmt(t.ahora, 1)}<small>%</small></div>
      <div class="acc-delta"><span class="up">${signo(t.ahora - t.antes)} pp</span> frente a ${fmt(t.antes, 1)}% antes (${fmt(t.ahora / t.antes, 2)}×)</div>
      <div class="acc-bar" title="Antes ${fmt(t.antes, 1)}% · Ahora ${fmt(t.ahora, 1)}%">
        <i class="ahora" style="width:${t.ahora}%"></i><i class="antes" style="left:${t.antes}%"></i>
      </div>
      <ul class="acc-meta">
        <li>${fmt(t.hit, 0)}% de las tiendas acierta al menos 1 de 3</li>
        ${t.ahora_sin_sellin ? `<li>Sin usar sell-in: <b>${fmt(t.ahora_sin_sellin, 1)}%</b></li>` : ''}
      </ul>
    </article>`).join('');
}

/* ---------- INICIO (para el administrador: qué cambiar y cuánto se vendería) ---------- */
function dibujarInicio(redibujar) {
  if (!inicioListo) { gIniciar(); inicioListo = true; }
  dibujarGanancias();
}

// «Qué hacer primero»: hallazgos con más venta en juego (si hay zona elegida, solo lo de esa zona)
function oportunidades() {
  const cont = $('#op-lista'); if (!cont) return;
  if (!HV) { cont.innerHTML = '<p class="muted">No hay oportunidades calculadas: presiona «Recalcular».</p>'; return; }
  const zona = gf.zona === '' ? null : G.zonas[+gf.zona];
  const L = HV.lista.map(h => {
    const z = zona ? (h.por_zona || []).find(x => x.zona === zona) : null;
    const pot = zona ? (z ? z.potencial : 0) : h.potencial, nt = zona ? (z ? z.tiendas : 0) : h.tiendas;
    const esp = h.esperado != null && h.potencial ? h.esperado * pot / h.potencial : null;
    return { h, pot, nt, esp };
  }).filter(x => x.pot > 0).sort((a, b) => b.pot - a.pot).slice(0, 4);
  $('#op-sub').textContent = zona ? `Las oportunidades con más venta en juego en ${gZona(+gf.zona)}, frente a tiendas parecidas.` : 'Las oportunidades con más venta en juego frente a tiendas parecidas.';
  cont.innerHTML = L.length ? L.map(({ h, pot, nt, esp }, i) => `
    <button class="op" data-ir="hallazgos" data-h="${esc(h.id)}">
      <span class="op-n">${i + 1}</span>
      <span class="op-txt"><b>${esc(cortoH(h))}</b><span class="op-acc">${esc(String(h.accion).replace('la pestaña de la red', 'la pestaña Tiendas'))}</span></span>
      <span class="op-v"><b>${fmtMon(pot)}</b><span>se podrían vender por semana · ${fmtInt(nt)} tiendas</span>${esp != null ? `<span>≈ ${fmtMon(esp)} lo más probable</span>` : ''}</span>
    </button>`).join('') : '<p class="muted">Sin oportunidades en esta zona.</p>';
  cont.querySelectorAll('[data-h]').forEach(b => b.addEventListener('click', () => setTimeout(() => document.getElementById('h-' + b.dataset.h)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80)));
}

/* ---------- DASHBOARD DE GANANCIAS (data/ganancias.js) ---------- */
const G = window.GANANCIAS || null;
const GREG = [];          // un registro por cambio sugerido
const gf = { pal: 'todas', zona: '', cat: '', prod: '', por: 'zona' };
let gOrden = { col: 'esp', dir: -1 }, gFilasTabla = [];
if (G) for (const [pal, P] of Object.entries(G.palancas))
  P.t.forEach((t, i) => GREG.push({ pal, t, k: P.k[i], z: P.z[i], pot: P.pot[i], esp: P.pot[i] * P.tasa }));
const gProd = G ? G.productos.map(([sku, nombre, cat]) => ({ sku, nombre, cat })) : [];
const gZona = z => G.zonas[z] === 'Sin zona' ? 'Sin zona' : capital(G.zonas[z]);
const PAL_INCL = { todas: ['gbm', 'knn', 'mov'], knn: ['knn'], gbm: ['gbm'], mov: ['mov'] };
const PAL_COLOR = { gbm: '--m-knn', knn: '--m-knn-claro', mov: '--m-basket' };
const PAL_SIMPLE = { gbm: 'Agregar productos sugeridos', knn: 'Agregar productos sugeridos (tiendas con poco historial)', mov: 'Llevar productos que se venden poco a otra tienda' };
const PAL_NOM = G ? Object.fromEntries(Object.entries(G.palancas).map(([k, p]) => [k, PAL_SIMPLE[k] || p.nombre])) : {};

function gIniciar() {
  if (!G) { $('#g-kpis').innerHTML = '<p class="muted">No se encontró data/ganancias.js: presiona «Recalcular».</p>'; return; }
  const zs = [...new Set(GREG.map(r => r.z))].sort((a, b) => gZona(a).localeCompare(gZona(b), 'es'));
  $('#g-zona').innerHTML = '<option value="">Todas</option>' + zs.map(z => `<option value="${z}">${esc(gZona(z))}</option>`).join('');
  const cats = [...new Set(gProd.map(p => p.cat))].sort((a, b) => a.localeCompare(b, 'es'));
  $('#g-cat').innerHTML = '<option value="">Todas</option>' + cats.map(c => `<option value="${esc(c)}">${esc(titulo(c))}</option>`).join('');
  $('#g-prod-lista').innerHTML = [...gProd].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')).map(p => `<option value="${esc(p.nombre)}"></option>`).join('');
  const sync = () => {
    gf.zona = $('#g-zona').value; gf.cat = $('#g-cat').value; gf.por = $('#g-por').value;
    const q = $('#g-prod').value.trim(); const p = gProd.findIndex(x => x.nombre === q); gf.prod = q ? (p >= 0 ? p : q) : '';
    gOrden = { col: 'esp', dir: -1 }; dibujarGanancias();
  };
  ['#g-zona', '#g-cat', '#g-por'].forEach(id => $(id).addEventListener('change', sync));
  $('#g-prod').addEventListener('input', sync);
  $('#g-limpiar').addEventListener('click', () => { $('#g-zona').value = ''; $('#g-cat').value = ''; $('#g-prod').value = ''; $('#g-por').value = 'zona'; sync(); });
  $('#tb-g').addEventListener('click', e => {
    const th = e.target.closest('th[data-col]');
    if (th) { const c = th.dataset.col; gOrden = { col: c, dir: gOrden.col === c ? -gOrden.dir : (['nombre', 'sku', 'cat'].includes(c) ? 1 : -1) }; tablaGanancias(); return; }
    const tr = e.target.closest('tr[data-k]'); if (!tr) return;
    const k = tr.dataset.k;
    if (gf.por === 'zona') { $('#g-zona').value = k; sync(); }
    else if (gf.por === 'categoria') { $('#g-cat').value = k; sync(); }
    else if (gf.por === 'producto') { $('#g-prod').value = gProd[k].nombre; sync(); }
    else if (gf.por === 'tienda') { const t = porId.get(G.tiendas[k]); if (t) { irA('red'); setTimeout(() => { redimensionar(); seleccionar(t, true); }, 30); } }
  });
  $('#g-csv').addEventListener('click', () => {
    const prodCsv = gf.por === 'producto', q = v => `"${String(v).replace(/"/g, '""')}"`;
    const cab = ['nombre', ...(prodCsv ? ['sku', 'categoria'] : []), 'cambios', 'tiendas', 'venta_esperada_semanal'];
    const csv = [cab.join(",")].concat(gFilasTabla.map(f => [q(f.nombre), ...(prodCsv ? [q(f.sku), q(f.cat)] : []), f.n, f.nt, f.esp.toFixed(2)].join(","))).join("\n");
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' })); a.download = `ganancias_por_${gf.por}.csv`; a.click();
  });
}
function gFiltrados() {
  const pals = PAL_INCL[gf.pal];
  const qProd = typeof gf.prod === 'string' && gf.prod ? sinAcento(gf.prod) : null;
  return GREG.filter(r => pals.includes(r.pal) && (gf.zona === '' || r.z === +gf.zona) && (!gf.cat || gProd[r.k].cat === gf.cat) &&
    (gf.prod === '' || (typeof gf.prod === 'number' ? r.k === gf.prod : sinAcento(gProd[r.k].nombre).includes(qProd))));
}
function gAgrupar(regs, por) {
  const clave = { zona: r => r.z, producto: r => r.k, categoria: r => gProd[r.k].cat, tienda: r => r.t }[por];
  const nombre = { zona: k => gZona(k), producto: k => gProd[k].nombre, categoria: k => titulo(k), tienda: k => G.tiendas[k] }[por];
  const m = new Map();
  regs.forEach(r => {
    const k = clave(r); let g = m.get(k);
    if (!g) m.set(k, g = { k, nombre: nombre(k), n: 0, ts: new Set(), pot: 0, esp: 0, porPal: {} });
    g.n++; g.ts.add(r.t); g.pot += r.pot; g.esp += r.esp; g.porPal[r.pal] = (g.porPal[r.pal] || 0) + r.esp;
  });
  return [...m.values()].map(g => ({ ...g, nt: g.ts.size }));
}
function dibujarGanancias() {
  if (!G) return;
  const regs = gFiltrados(), pals = PAL_INCL[gf.pal];
  const tot = regs.reduce((a, r) => (a.pot += r.pot, a.esp += r.esp, a), { pot: 0, esp: 0 }), nT = new Set(regs.map(r => r.t)).size;
  const TASA_TXT = { gbm: 'de cada 10 productos sugeridos', knn: 'en tiendas con poco historial, de cada 10', mov: 'de cada 10 productos que se cambian de tienda' };
  const tasaTxt = pals.map(p => `${TASA_TXT[p] || PAL_NOM[p]}, ~${fmt(10 * G.palancas[p].tasa, 0)} se venden`).join('; ');
  $('#g-kpis').innerHTML = [
    [fmtMon(tot.esp), 'venta extra esperada por semana', 'v-grande'],
    [fmtMon(tot.esp * 52), 'al año'],
    [fmtInt(nT), 'tiendas con cambios sugeridos'],
    [fmtInt(regs.length), 'productos a agregar o cambiar de tienda'],
  ].map(([v, l, c]) => `<div class="kpi ${c || ''}"><div class="v">${v}</div><div class="l">${l}</div></div>`).join('') +
    `<p class="muted small dash-tasa">Ya considera que no todo funciona: ${tasaTxt} (según lo que pasó en ${rango(G.prueba)}).</p>`;
  oportunidades();
  // 1) por zona, apilado por tipo de cambio
  const zc = $('#ch-g-zona'); zc.innerHTML = '';
  const Z = gAgrupar(regs, 'zona').sort((a, b) => b.esp - a.esp);
  if (!Z.length) zc.innerHTML = '<p class="muted">Sin cambios con estos filtros.</p>';
  else {
    if (pals.length > 1) zc.insertAdjacentHTML('beforeend', `<div class="leg">${pals.map(p => `<span><i style="background:${css(PAL_COLOR[p])}"></i>${PAL_NOM[p]}</span>`).join('')}</div>`);
    const W = 560, fh = 34, izq = 100, der = 110, top = 4, Hh = top + Z.length * fh + 22;
    const svg = el('svg', { viewBox: `0 0 ${W} ${Hh}`, role: 'img', 'aria-label': 'Ganancia esperada por zona' }, zc);
    const mx = Math.max(...Z.map(z => z.esp)) * 1.02, xs = v => izq + (W - izq - der) * v / mx;
    ticks(mx, 4).forEach(v => { el('line', { x1: xs(v), x2: xs(v), y1: top, y2: Hh - 20, class: 'grid' }, svg); txt(svg, xs(v), Hh - 5, fmtMon(v), { 'text-anchor': 'middle' }); });
    Z.forEach((z, i) => {
      const y = top + i * fh;
      txt(svg, izq - 10, y + fh / 2 + 4, z.nombre, { 'text-anchor': 'end', class: 't-ink' });
      let x = izq;
      pals.forEach(p => { const w = xs(z.porPal[p] || 0) - izq; if (w > 0) { el('rect', { x, y: y + 7, width: w, height: fh - 14, fill: css(PAL_COLOR[p]) }, svg); x += w; } });
      txt(svg, x + 8, y + fh / 2 + 4, fmtMon(z.esp), { class: 't-strong' });
      conTip(el('rect', { x: 0, y, width: W, height: fh, class: 'hit' }, svg), `<b>${esc(z.nombre)}</b><br>Esperado: ${fmtMon(z.esp)}/sem<br>` +
        pals.map(p => `${PAL_NOM[p]}: ${fmtMon(z.porPal[p] || 0)}`).join('<br>') + `<br>${fmtInt(z.nt)} tiendas · ${fmtInt(z.n)} cambios<br>clic para filtrar`);
    });
    svg.querySelectorAll('rect.hit').forEach((h, i) => { h.style.cursor = 'pointer'; h.addEventListener('click', () => { $('#g-zona').value = Z[i].k; $('#g-zona').dispatchEvent(new Event('change')); }); });
    el('line', { x1: izq, x2: izq, y1: top, y2: Hh - 20, class: 'axis' }, svg);
  }
  // 2) top 10 productos (o categorías si se clasifica por categoría)
  const porTop = gf.por === 'categoria' ? 'categoria' : 'producto';
  $('#g-ch2-t').textContent = porTop === 'categoria' ? 'Categorías que más venta aportan' : 'Productos que más venta aportan';
  const tc = $('#ch-g-top'); tc.innerHTML = '';
  const T = gAgrupar(regs, porTop).sort((a, b) => b.esp - a.esp).slice(0, 10);
  if (!T.length) tc.innerHTML = '<p class="muted">Sin cambios con estos filtros.</p>';
  else {
    const mxT = T[0].esp, sinCat = n => n.split(' · ').slice(1).join(' · ') || n;
    tc.innerHTML = `<table class="top-prod"><thead><tr><th>#</th>${porTop === 'producto' ? '<th>Producto</th><th>SKU</th><th>Categoría</th>' : '<th>Categoría</th>'}<th>Tiendas</th><th>Venta esperada / sem</th></tr></thead><tbody>` +
      T.map((f, i) => { const p = porTop === 'producto' ? gProd[f.k] : null;
        return `<tr><td>${i + 1}</td>${p ? `<td class="izq">${esc(sinCat(p.nombre))}</td><td class="mono">${esc(p.sku)}</td><td class="izq">${esc(titulo(p.cat))}</td>` : `<td class="izq">${esc(f.nombre)}</td>`}
          <td>${fmtInt(f.nt)}</td><td><span class="celda-barra"><i style="width:${100 * f.esp / mxT}%"></i></span>${fmtMon(f.esp)}</td></tr>`; }).join('') + '</tbody></table>';
  }
  // 3) tabla
  tablaGanancias(regs, tot);
  $('#g-nota').textContent = G.nota;
}
function tablaGanancias(regs = gFiltrados(), tot = null) {
  tot = tot || regs.reduce((a, r) => (a.esp += r.esp, a), { esp: 0 });
  const NOM = { zona: 'Zona', producto: 'Producto', categoria: 'Categoría', tienda: 'Tienda' };
  const { col, dir } = gOrden;
  gFilasTabla = gAgrupar(regs, gf.por).map(f => gf.por === 'producto' ? { ...f, sku: gProd[f.k].sku, cat: titulo(gProd[f.k].cat) } : f)
    .sort((a, b) => (['nombre', 'sku', 'cat'].includes(col) ? String(a[col]).localeCompare(String(b[col]), 'es') : a[col] - b[col]) * dir);
  const vis = gFilasTabla.slice(0, 300), mx = Math.max(...gFilasTabla.map(f => f.esp), 1);
  $('#g-tb-t').textContent = `Ranking por ${NOM[gf.por].toLowerCase()}`;
  $('#g-tb-sub').textContent = `${fmtInt(gFilasTabla.length)} ${gf.por === 'categoria' ? 'categorías' : gf.por + (gf.por === 'zona' ? 's' : 's')}` +
    (gFilasTabla.length > 300 ? ' (se muestran 300; descarga el CSV para verlas todas)' : '') + ` · clic en una fila para ${gf.por === 'tienda' ? 'verla en la red' : 'filtrar por ella'}.`;
  const esProd = gf.por === 'producto';
  const cols = [['nombre', NOM[gf.por]], ...(esProd ? [['sku', 'SKU'], ['cat', 'Categoría']] : []), ['n', 'Cambios'], ['nt', 'Tiendas'], ['esp', 'Venta esperada / sem'], ['pct', '% del total']];
  $('#tb-g').innerHTML = `<table class="ordenable"><thead><tr>${cols.map(([k, n]) => k === 'pct' ? `<th>${n}</th>` : `<th data-col="${k}">${n}${k === col ? (dir > 0 ? ' ▲' : ' ▼') : ''}</th>`).join('')}</tr></thead><tbody>` +
    vis.map(f => `<tr data-k="${esc(f.k)}" class="clic"><td class="${gf.por === 'tienda' ? 'mono' : ''}">${esc(esProd ? (f.nombre.split(' · ').slice(1).join(' · ') || f.nombre) : f.nombre)}</td>${esProd ? `<td class="mono">${esc(gProd[f.k].sku)}</td><td class="izq">${esc(titulo(gProd[f.k].cat))}</td>` : ''}<td>${fmtInt(f.n)}</td><td>${fmtInt(f.nt)}</td>
      <td><span class="celda-barra"><i style="width:${100 * f.esp / mx}%"></i></span>${fmtMon(f.esp)}</td><td>${fmt(100 * f.esp / (tot.esp || 1), 1)}%</td></tr>`).join('') +
    (vis.length ? '' : `<tr><td colspan="${cols.length}" class="muted">Sin cambios con estos filtros.</td></tr>`) + '</tbody></table>';
}

/* ---------- ACCURACY ---------- */
const ES_NUEVO = m => /^(GBM|Modelo fase A)/.test(m);
const colorAcc = m => ES_NUEVO(m) ? css('--m-knn') : /KNN/.test(m) ? css('--m-knn-claro') : css('--m-ref');
const FASE_TXT = {
  A: 'Todo el catálogo: el modelo puede sugerir productos que la tienda ya vende. Acierto = la tienda lo vendió en el periodo.',
  B: `Aún no vende: solo productos que la tienda no vendió en las ${A ? A.periodos.semanas_ventana : ''} semanas previas al corte (la métrica del entregable).`,
  B2: 'Nuevos de verdad: solo productos que la tienda nunca vendió ni recibió por sell-in en todo el año.',
};
function dibujarAccuracy(redibujar) {
  if (!A) { $('#acc-tres').innerHTML = '<p class="muted">No se encontró data/accuracy.js: presiona «Recalcular».</p>'; return; }
  if (!accListo || redibujar) {
    tarjetasAcc($('#acc-tres'), true);
    // antes vs ahora
    const c1 = $('#ch-acc-antes'); c1.innerHTML = `<div class="leg"><span><i style="background:${css('--m-ref')}"></i>Antes · KNN mejorado</span><span><i style="background:${css('--m-knn')}"></i>Ahora · modelo con historial completo</span></div>`;
    const W = 900, gh = 70, izq = 230, der = 120, top = 6, Hh = top + A.tres.length * gh + 22;
    const svg = el('svg', { viewBox: `0 0 ${W} ${Hh}`, role: 'img', 'aria-label': 'Precision@3 antes y ahora' }, c1);
    const xs = v => izq + (W - izq - der) * v / 100;
    [0, 20, 40, 60, 80, 100].forEach(v => { el('line', { x1: xs(v), x2: xs(v), y1: top, y2: Hh - 20, class: 'grid' }, svg); txt(svg, xs(v), Hh - 5, v + '%', { 'text-anchor': 'middle' }); });
    A.tres.forEach((t, i) => {
      const y = top + i * gh;
      txt(svg, izq - 12, y + 30, `${i + 1}. ${t.titulo}`, { 'text-anchor': 'end', class: 't-strong' });
      txt(svg, izq - 12, y + 46, `${signo(t.ahora - t.antes)} pp`, { 'text-anchor': 'end' });
      [[t.antes, css('--m-ref'), 'Antes'], [t.ahora, css('--m-knn'), 'Ahora']].forEach(([v, c, n], j) => {
        const yb = y + 10 + j * 26; barraH(svg, izq, yb, Math.max(xs(v) - izq, 1), 20, c);
        txt(svg, xs(v) + 8, yb + 15, `${fmt(v, 1)}%`, { class: 't-strong' });
        conTip(el('rect', { x: izq, y: yb, width: W - izq, height: 22, class: 'hit' }, svg), `<b>${esc(t.titulo)}</b> · ${n}<br>Precision@3: ${fmt(v, 2)}%`);
      });
    });
    el('line', { x1: izq, x2: izq, y1: top, y2: Hh - 20, class: 'axis' }, svg);
    // diagnóstico de los "nuevos"
    const g = A.diagnostico, antes = g.ya_vendido_antes, nuevo = g.totalmente_nuevos, si = g.nuevos - antes - nuevo;
    const seg = [[`Ya lo vendía antes del ${fFecha(A.periodos.entrenamiento[0])}`, antes, '--m-knn'], ['No lo vendía, pero ya le llegaba por sell-in', si, '--m-knn-claro'], ['Nuevo de verdad', nuevo, '--m-basket']];
    $('#acc-diag-txt').textContent = `En ${rango(A.periodos.prueba)} hubo ${fmtInt(g.nuevos)} pares tienda–producto que la tienda no había vendido en las ${A.periodos.semanas_ventana} semanas previas. ` + (antes > g.nuevos / 2 ? 'La mayoría no eran nuevos: la tienda ya los había vendido antes.' : `${fmt(100 * antes / g.nuevos, 0)}% ya los había vendido antes.`);
    const c2 = $('#ch-acc-diag'); c2.innerHTML = '';
    const W2 = 560, H2 = 70, s2 = el('svg', { viewBox: `0 0 ${W2} ${H2}`, role: 'img', 'aria-label': 'Composición de los productos nuevos' }, c2);
    let x = 0;
    seg.forEach(([n, v, c]) => {
      const w = W2 * v / g.nuevos; el('rect', { x, y: 4, width: Math.max(w - 2, 1), height: 34, rx: 4, fill: css(c) }, s2);
      if (w > 50) txt(s2, x + w / 2, 26, fmt(100 * v / g.nuevos, 0) + '%', { 'text-anchor': 'middle', fill: '#fff', style: 'fill:#fff;font-weight:650' });
      conTip(el('rect', { x, y: 4, width: w, height: 34, class: 'hit' }, s2), `<b>${esc(n)}</b><br>${fmtInt(v)} pares (${fmt(100 * v / g.nuevos, 1)}%)`);
      x += w;
    });
    c2.insertAdjacentHTML('beforeend', `<table><thead><tr><th>Tipo</th><th>Pares</th><th>%</th></tr></thead><tbody>` +
      seg.map(([n, v, c]) => `<tr><td><span class="dot" style="background:${css(c)}"></span> ${esc(n)}</td><td>${fmtInt(v)}</td><td>${fmt(100 * v / g.nuevos, 1)}%</td></tr>`).join('') +
      `<tr class="total"><td>Total</td><td>${fmtInt(g.nuevos)}</td><td>100%</td></tr></tbody></table>`);
    // importancia
    const c3 = $('#ch-acc-imp'); c3.innerHTML = '';
    const I = A.importancia.slice(0, 10), mx = I[0].valor;
    hbars(c3, I.map((f, i) => ({ label: f.nombre, v: 100 * f.valor / mx, color: i < 3 ? css('--m-knn') : css('--m-knn-claro'), txt: fmt(f.valor, 3),
      tip: `<b>${esc(f.nombre)}</b> (${esc(f.variable)})<br>Importancia: ${fmt(f.valor, 4)}` })), { W: 560, izq: 210, der: 60, ejes: false, max: 105 });
    // tabla completa
    const nomF = { A: 'Todo el catálogo', B: 'Aún no vende', B2: 'Nuevos de verdad' };
    $('#tb-acc').innerHTML = `<table><thead><tr><th>Escenario</th><th>Método</th><th>Periodo</th><th>Precision@3</th><th>Hit Rate@3</th><th>Aciertos</th><th>SKU distintos</th></tr></thead><tbody>` +
      A.metodos.map(r => `<tr${ES_NUEVO(r.metodo) ? ' class="destacada"' : ''}><td>${nomF[r.fase]}</td><td class="izq">${esc(r.metodo)}</td><td>${r.corte === 'prueba' ? 'Prueba' : 'Validación'}</td><td>${fmt(r.precision3, 2)}%</td><td>${fmt(r.hitrate3, 1)}%</td><td>${fmtInt(r.aciertos)}</td><td>${fmtInt(r.sku_distintos)}</td></tr>`).join('') + '</tbody></table>';
    $('#acc-como').innerHTML = `<h2>Cómo se calculó</h2><ul>
      <li><b>Fase A.</b> Para entrenar, el modelo puede sugerir cualquier producto Arca de la zona, aunque la tienda ya lo venda. Aprende de ${fmtInt(A.n_pares_entrenamiento)} pares tienda–producto.</li>
      <li><b>Fase B.</b> Se usa el mismo modelo, pero solo se rankean los productos que la tienda aún no vende.</li>
      <li><b>Modelo.</b> Gradient boosting con ${A.n_variables} variables: KNN, basket, popularidad, historial de ventas desde el ${fFecha(A.periodos.historia[0])}${A.sellin ? ', sell-in' : ''}, productos en expansión y rasgos de la tienda.</li>
      <li><b>Protocolo.</b> Las fechas salen de los datos: se entrena con el corte del ${fFecha(A.periodos.validacion[0].corte)} y se valida con el del ${fFecha(A.periodos.validacion[1].corte)}. Para la prueba se reentrena con ambos cortes y se evalúa en ${rango(A.periodos.prueba)} con ${fmtInt(A.tiendas_evaluadas)} tiendas.</li></ul>`;
    $('#acc-reco').innerHTML = `<h2>Qué significa</h2><ul>
      <li>Casi toda la mejora viene de usar el <b>historial completo</b>: con solo ${A.periodos.semanas_ventana} semanas el modelo da ${fmt(A.solo_ventana_p3, 1)}%, contra ${fmt(A.tres[1].antes, 1)}% del KNN.</li>
      <li>Conviene separar dos listas: <b>reactivación</b> (productos que la tienda vendió antes; ${fmt(A.tres[1].ahora_sin_sellin, 1)}% sin usar sell-in) y <b>descubrimiento</b> (productos que nunca tuvo; ${fmt(A.tres[2].ahora, 1)}%).</li>
      <li>Si el periodo de prueba ya se usó antes para tomar decisiones, no es una prueba inédita. Un acierto indica que la tienda vendió el producto después, no que la sugerencia causara la venta.</li></ul>`;
    accListo = true;
  }
  chAccMetodos();
}
function chAccMetodos() {
  $('#acc-met-def').textContent = FASE_TXT[accFase];
  const c = $('#ch-acc-met'); c.innerHTML = '';
  const filas = A.metodos.filter(r => r.fase === accFase && r.corte === accCorte).sort((a, b) => b.precision3 - a.precision3);
  hbars(c, filas.map(r => ({ label: r.metodo.replace('GBM ', 'Modelo · ').replace('Modelo fase A → todos los pares', 'Modelo fase A → nuevos'), v: r.precision3, color: colorAcc(r.metodo), strong: ES_NUEVO(r.metodo),
    extra: `Hit ${fmt(r.hitrate3, 0)}% · ${fmtInt(r.sku_distintos)} SKU`,
    tip: `<b>${esc(r.metodo)}</b><br>Precision@3: ${fmt(r.precision3, 2)}%<br>Hit Rate@3: ${fmt(r.hitrate3, 1)}%<br>Aciertos: ${fmtInt(r.aciertos)} · SKU distintos: ${fmtInt(r.sku_distintos)}` })),
    { W: 900, izq: 400, der: 200, max: accFase === 'A' ? 100 : null });
}
['#seg-fase', '#seg-corte'].forEach(id => $(id).addEventListener('click', e => {
  const b = e.target.closest('button[data-v]'); if (!b || !A) return;
  if (id === '#seg-fase') accFase = b.dataset.v; else accCorte = b.dataset.v;
  document.querySelectorAll(id + ' button').forEach(x => x.setAttribute('aria-pressed', x === b));
  chAccMetodos();
}));

/* ---------- Mapa: plan de movimientos y controles de color ---------- */
function movimientos() {
  const G_ = window.GANANCIAS; if (!G_ || !G_.palancas.mov) return [];
  const P = G_.palancas.mov, out = [];
  P.t.forEach((ti, i) => {
    const o = porId.get(G_.tiendas[ti]); if (!o || !o.vis) return;
    const sku = G_.productos[P.k[i]][0], b = o.baja.find(x => x.p.sku === sku); if (!b || !b.dest.length) return;
    out.push({ o, b, dest: b.dest[0].id, esp: P.pot[i] * P.tasa, pot: P.pot[i] });
  });
  return out.sort((x, y) => y.esp - x.esp);
}
function mostrarPlan() {
  const M_ = movimientos(), tot = M_.reduce((a_, m_) => a_ + m_.esp, 0);
  const porTerr = new Map(); M_.forEach(m_ => porTerr.set(m_.o.terr || '—', (porTerr.get(m_.o.terr || '—') || 0) + m_.esp));
  const nomP = n => esc(String(n).split(' · ').slice(1).join(' · ') || n);
  seleccion = null; $("#panel").classList.add("con-tienda");
  $('#detalle').innerHTML = `${BTN_VOLVER}<div class="agr-badge" style="margin-top:0"><b style="color:var(--ink);font-size:16px">Plan de movimientos</b></div>
    <p class="muted small" style="margin:0 0 8px">Productos que una tienda vende poco y otra tienda de su mismo territorio vendería más. ${hayFiltros() ? 'Con los filtros del mapa.' : 'Usa los filtros del mapa (territorio, canal…) para acotarlo.'}</p>
    <div class="red-op"><div><b>${fmtMon(tot)}</b><span>venta esperada por semana</span></div><div><b>${fmtInt(M_.length)}</b><span>movimientos</span></div></div>
    <button class="rc-sec" id="plan-csv" style="margin:4px 0 10px">Descargar CSV para logística</button>
    ${porTerr.size > 1 ? `<h3 class="red-h">Por territorio</h3><ul class="red-lista">${[...porTerr].sort((x, y) => y[1] - x[1]).slice(0, 8).map(([k, v]) => `<li><span>${esc(k)}</span><b>${fmtMon(v)}/sem</b></li>`).join('')}</ul>` : ''}
    <h3 class="red-h">Los ${Math.min(40, M_.length)} de más valor</h3>
    ${M_.slice(0, 40).map(m_ => `<div class="red-mov"><span>${nomP(m_.b.p.nombre)}</span>
      <span class="muted small"><button class="link" data-ir-t="${esc(m_.o.id)}">${esc(m_.o.id)}</button> → <button class="link" data-ir-t="${esc(m_.dest)}">${esc(m_.dest)}</button> · ${fmtMon(m_.esp)}/sem</span></div>`).join('')}`;
  $('#detalle').querySelectorAll('button[data-ir-t]').forEach(b => b.onclick = () => seleccionar(porId.get(b.dataset.irT), true));
  $('#detalle').querySelectorAll('button.red-prod').forEach(b => b.onclick = () => verProductoEnRed(b.dataset.sku, t.id));
  $('#plan-csv').onclick = () => {
    const q_ = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const filas = [['tienda_origen', 'territorio', 'tienda_destino', 'sku', 'producto', 'ventas_semana_origen', 'venta_esperada_semana'].join(',')]
      .concat(M_.map(m_ => [q_(m_.o.id), q_(m_.o.terr), q_(m_.dest), q_(m_.b.p.sku), q_(m_.b.p.nombre), m_.b.rot.toFixed(2), m_.esp.toFixed(2)].join(',')));
    const a_ = document.createElement('a'); a_.href = URL.createObjectURL(new Blob(['\ufeff' + filas.join('\n')], { type: 'text/csv' })); a_.download = 'plan_movimientos.csv'; a_.click();
  };
  pedirDibujo();
}
$('#detalle').addEventListener('click', e => { if (e.target.closest('#ver-plan')) mostrarPlan(); });
// Muestra un producto en el mapa (quién lo vende y a quién se le sugiere) con la tienda indicada seleccionada
function verProductoEnRed(sku, storeId) {
  const p_ = RX_IDX.has(sku) ? RX_PROD[RX_IDX.get(sku)] : null;
  if (p_) { modoColor = 'producto'; prodMapa = p_; $('#f-color').value = 'producto'; $('#f-prodmapa-wrap').hidden = false; $('#f-prodmapa').value = `${p_.nombre} · ${p_.sku}`; leyendaModo(); }
  if (storeId) { tiendaBuscada = storeId; tiendaEnMapa = null; }
  if ($('#tab-red').classList.contains('active')) { const t = porId.get(storeId); if (t) seleccionar(t, false); pedirDibujo(); }
  else irA('red');
}
{
  const fc = $('#f-color'), wrap_ = $('#f-prodmapa-wrap'), inp = $('#f-prodmapa');
  if (RX) $('#f-prodmapa-lista').innerHTML = RX_PROD.map(p_ => `<option value="${esc(p_.nombre)} · ${esc(p_.sku)}"></option>`).join('');
  fc.value = modoColor;
  fc.addEventListener('change', () => { modoColor = fc.value; wrap_.hidden = modoColor !== 'producto'; leyendaModo(); pedirDibujo(); });
  inp.addEventListener('input', () => {
    const v = inp.value.trim(), sku = v.split(' · ').pop();
    prodMapa = RX_IDX.has(sku) ? RX_PROD[RX_IDX.get(sku)] : RX_PROD.find(p_ => p_.nombre === v || p_.sku === v) || null;
    leyendaModo(); pedirDibujo();
  });
  if (!RX) [...fc.options].forEach(o => { if (o.value === 'producto') o.disabled = true; });
  leyendaModo();
}

/* =====================================================================
   MI TIENDA: la vista del tendero (data/mitienda.js + data/datos.js)
   ===================================================================== */
const MT = window.MITIENDA || null;
const mtIds = tiendas.map(t => t.id).sort();
const sinCatN = n => String(n).split(' · ').slice(1).join(' · ') || n;
const mes = s => new Date(s + 'T00:00:00').toLocaleDateString('es-MX', { month: 'long', year: 'numeric' });
const deCada10 = pct => Math.max(1, Math.round(pct / 10));
const ESTADOS = [['pedido', 'Ya lo pedí'], ['tengo', 'Ya lo tengo'], ['no', 'No me interesa']];
const leerEstado = (t, k) => { try { return localStorage.getItem(`mt:${t}:${k}`) || ''; } catch (e) { return ''; } };
const guardarEstado = (t, k, v) => { try { v ? localStorage.setItem(`mt:${t}:${k}`, v) : localStorage.removeItem(`mt:${t}:${k}`); } catch (e) { /* sin almacenamiento */ } };
let mtListo = false;

function mtIniciar() {
  $('#mt-lista').innerHTML = mtIds.map(id => `<option value="${id}"></option>`).join('');
  $('#mt-form').addEventListener('submit', e => {
    e.preventDefault();
    const q = $('#mt-input').value.trim().toLowerCase();
    if (!q) return;
    const id = porId.has(q) ? q : (mtIds.filter(x => x.startsWith(q)).length === 1 ? mtIds.find(x => x.startsWith(q)) : null);
    if (!id) { $('#mt-msg').textContent = mtIds.some(x => x.startsWith(q)) ? 'Hay varias tiendas que empiezan así: escribe el número completo o elígelo de la lista.' : 'No encontramos esa tienda. Revisa el número.'; return; }
    abrirTienda(id);
  });
  $('#mt-ejemplo').addEventListener('click', () => {
    // ejemplo: una tienda con historial cuyas 3 sugerencias dejarían más de $200 a la semana (lo que muestra su ficha)
    const venta = id => ((MT && MT.sugerencias[id]) || []).reduce((a_, x) => a_ + (x[2] || 0), 0);
    const conDatos = mtIds.filter(id => porId.get(id).cob === 'P' && MT && MT.tiendas[id]);
    const buenas = conDatos.filter(id => venta(id) > 200);
    const lista_ = buenas.length ? buenas : conDatos;
    abrirTienda(lista_[Math.floor(Math.random() * lista_.length)] || mtIds[0]);
  });
  $('#mt-ficha').addEventListener('click', e => {
    const b = e.target.closest('[data-estado]');
    if (b) {
      const { t, k, estado } = b.dataset, nuevo = leerEstado(t, k) === estado ? '' : estado;
      guardarEstado(t, k, nuevo);
      b.closest('.mt-acciones').querySelectorAll('[data-estado]').forEach(x => x.setAttribute('aria-pressed', x.dataset.estado === nuevo));
      b.closest('.mt-prod').classList.toggle('descartado', nuevo === 'no' || nuevo === 'tengo');
      return;
    }
    const vr = e.target.closest('[data-verred]');
    if (vr) { verProductoEnRed(vr.dataset.verred, tiendaBuscada); return; }
    const vt = e.target.closest('[data-verred-tienda]');
    if (vt) { tiendaBuscada = vt.dataset.verredTienda; tiendaEnMapa = null; irA('red'); return; }
    const c = e.target.closest('[data-copiar]');
    if (c) { navigator.clipboard?.writeText(c.dataset.copiar).then(() => { c.textContent = 'Copiado ✓'; setTimeout(() => { c.textContent = 'Copiar'; }, 1500); }); }
  });
  mtListo = true;
}
function abrirTienda(id) {
  try { localStorage.setItem('mt:ultima', id); } catch (e) { /* ignorar */ }
  history.replaceState(null, '', '#mitienda/' + encodeURIComponent(id));
  mostrarMiTienda(id);
}
function mostrarMiTienda(id) {
  if (!mtListo) mtIniciar();
  if (!id) { try { id = localStorage.getItem('mt:ultima'); } catch (e) { id = null; } }
  const t = id ? porId.get(id) : null;
  $('#mt-msg').textContent = '';
  if (!t) { $('#mt-ficha').innerHTML = ''; return; }
  tiendaBuscada = t.id;
  $('#mt-input').value = t.id;
  $('#mt-ficha').innerHTML = fichaTienda(t);
}

function fichaTienda(t) {
  const sugMT = new Map(((MT && MT.sugerencias[t.id]) || []).map(([k, p25, p50, p75, ult]) => [k, { p25, p50, p75, ult }]));
  const comp = MT && MT.tiendas[t.id];
  // Qué tan bien funcionaron las sugerencias en la prueba (con el método que se usó para esta tienda)
  const fuenteGbm = MT && (MT.fuente_gbm || []).includes(t.id);
  // las tiendas sin historial reciben los más vendidos en general: ese caso no se pudo medir, así que no se muestra la cifra
  const conf = MT && MT.confianza && t.cob !== 'S' ? MT.confianza[fuenteGbm ? 'gbm' : 'knn'] : null, azar = MT && MT.confianza ? MT.confianza.azar : null;
  const sug = t.sug.map(s => ({ ...s, x: sugMT.get(s.p.sku) || {} }));
  const suma = k => sug.reduce((a, s) => a + (s.x[k] || 0), 0);
  const parecidas = t.cob === 'P' ? `las ${t.vec.length || D.meta.configuracion.k} tiendas más parecidas a la tuya en ${capital(t.zona || 'tu zona')}`
    : t.cob === 'E' ? 'tiendas parecidas a la tuya' : 'todas las tiendas';
  const razon = s => t.cob === 'S'
    ? `Es de los más vendidos: lo venden ${deCada10(s.punt)} de cada 10 tiendas.`
    : `Lo venden <b>${deCada10(s.punt)} de cada 10</b> tiendas parecidas a la tuya.`;
  const tarjeta = (s, i) => {
    const est = leerEstado(t.id, s.p.sku);
    return `<article class="mt-prod${est === 'no' || est === 'tengo' ? ' descartado' : ''}">
      <div class="mt-prod-top"><span class="mt-n">${i + 1}</span>
        <div><h3>${esc(sinCatN(s.p.nombre))}</h3><span class="mt-cat">${esc(titulo(s.p.cat))}</span></div></div>
      <ul class="mt-razones">
        <li>${razon(s)}</li>
        ${s.x.ult ? `<li>Ya lo vendías: tu última venta fue en <b>${mes(s.x.ult)}</b>. Vale la pena volver a pedirlo.</li>` : ''}
        ${s.x.p50 ? `<li>Las tiendas parecidas que lo venden sacan unos <b>${fmtMon(s.x.p50)} a la semana</b> con él (normalmente entre ${fmtMon(s.x.p25)} y ${fmtMon(s.x.p75)}).</li>` : ''}
      </ul>
      <div class="mt-codigo">Código para pedirlo a tu preventa: <code>${esc(s.p.sku)}</code> <button class="link" data-copiar="${esc(s.p.sku)}">Copiar</button></div>
      <div class="mt-acciones" role="group" aria-label="¿Qué hiciste con este producto?">
        ${ESTADOS.map(([v, n]) => `<button type="button" data-estado="${v}" data-t="${esc(t.id)}" data-k="${esc(s.p.sku)}" aria-pressed="${est === v}">${n}</button>`).join('')}
      </div>
    </article>`;
  };
  // tu tienda frente a tiendas parecidas
  let compHTML = '';
  if (comp) {
    const [va, vp, na, np, sh, shp] = comp;
    const fila = (titulo_, tu, ellas, fmtV, msgBajo, msgBien) => {
      const mx = Math.max(tu || 0, ellas || 0, 1e-9), bajo = tu < 0.8 * ellas;
      return `<div class="mt-comp"><div class="mt-comp-t">${titulo_}</div>
        <div class="mt-barras"><span>Tú</span><span class="barra"><i class="${bajo ? 'mal' : ''}" style="width:${100 * (tu || 0) / mx}%"></i></span><b>${fmtV(tu)}</b>
          <span>Parecidas</span><span class="barra"><i class="ref" style="width:${100 * (ellas || 0) / mx}%"></i></span><b>${fmtV(ellas)}</b></div>
        <p class="muted small">${bajo ? msgBajo : msgBien}</p></div>`;
    };
    compHTML = `<section class="mt-sec"><h2>Tu tienda frente a tiendas parecidas</h2>
      <p class="muted">Promedio por semana en las últimas ${MT.semanas} semanas. «Parecidas» son tiendas de tu misma zona y tamaño (la tienda de en medio).</p>
      ${fila('Venta de productos Arca por semana', va, vp, v => fmtMon(v), 'Vendes menos Arca que tiendas como la tuya: hay espacio para crecer.', 'Vas igual o mejor que tiendas como la tuya.')}
      ${fila('Productos Arca distintos que vendes', na, np, v => fmtInt(Math.round(v || 0)), 'Manejas menos variedad Arca que tiendas como la tuya: empieza por los productos de arriba.', 'Tu variedad Arca está al nivel de tiendas como la tuya.')}
      ${sh != null && shp != null ? fila('De cada 10 refrescos que vendes, cuántos son Arca', 10 * sh, 10 * shp, v => fmt(v || 0, 1), 'La competencia te gana en refrescos: revisa refrigerador, exhibición y precio.', 'Arca tiene buena parte de tus refrescos.') : ''}
    </section>`;
  }
  const baja = t.baja.slice(0, 5);
  const bajaHTML = baja.length ? `<section class="mt-sec"><h2>Productos que se te venden poco</h2>
    <p class="muted">Se venden mucho menos en tu tienda que en tiendas parecidas. Pide menos piezas o ponlos más a la vista.</p>
    <ul class="mt-baja">${baja.map(b => `<li><div><b>${esc(sinCatN(b.p.nombre))}</b><span class="mt-cat">${esc(titulo(b.p.cat))}</span></div>
      <span class="muted small">Tú: ~${fmt(b.rot, 1)} ventas por semana · parecidas: ~${fmt(b.ref, 1)}</span></li>`).join('')}</ul></section>` : '';
  const hayRango = sug.some(s => s.x.p50);
  return `
    <section class="mt-cab">
      <div><span class="muted small">Tienda</span><h2 class="mono">${esc(t.id)}</h2>
        <span class="muted">${[t.tam, t.zona && capital(t.zona), t.terr].filter(Boolean).map(esc).join(' · ')}</span></div>
      ${hayRango ? `<div class="mt-resumen"><span class="muted small">Con estos ${sug.length} productos, tiendas como la tuya venden</span>
        <b>${fmtMon(suma('p50'))} a la semana</b>
        <span class="muted small">normalmente entre ${fmtMon(suma('p25'))} y ${fmtMon(suma('p75'))}</span></div>` : ''}
    </section>
    ${conf ? `<section class="mt-confianza">
      <span><b>${deCada10(conf.tiendas_con_acierto)} de cada 10 tiendas</b> empezó a vender por su cuenta al menos uno de sus productos sugeridos en menos de un mes, sin que nadie se lo recomendara.</span>
      ${azar ? `<span class="muted small">Un producto sugerido tiene ${fmt(conf.precision / azar, 0)} veces más probabilidad de venderse que uno elegido al azar.</span>` : ''}
    </section>` : ''}
    <section class="mt-sec"><h2>Productos que te conviene agregar</h2>
      <p class="muted">${t.cob === 'S' ? 'Tu tienda todavía no tiene suficiente historial de ventas, así que te sugerimos los productos que más se venden en general.' : `Los elegimos viendo qué venden ${parecidas} y tú todavía no.`}
        Ninguno es un producto que ya tengas o que Arca te haya surtido hace poco.</p>
      <div class="mt-prods">${sug.map(tarjeta).join('')}</div>
    </section>
    ${compHTML}${bajaHTML}
    <div class="mt-final"><button type="button" class="rc-prim" data-verred-tienda="${esc(t.id)}">Ver mi tienda en la red →</button></div>
    <p class="muted small mt-pie">Con ventas hasta el ${fFecha(D.meta.corte)}. Tus respuestas («Ya lo pedí», etc.) se guardan solo en este navegador.</p>`;
}

/* ---------------- panel derecho redimensionable ---------------- */
{
  const panel = $('#panel'), barra = $('#resizer'), ANCHO_DEF = 360, MIN = 280;
  const maximo = () => Math.max(MIN, Math.round(window.innerWidth * 0.6));
  const fijar = w => { const v = Math.min(Math.max(w, MIN), maximo()); panel.style.width = v + 'px'; return v; };
  try { const g = +localStorage.getItem('ancho_panel'); if (g) fijar(g); } catch (e) { /* sin almacenamiento: ancho normal */ }
  const guardar = w => { try { localStorage.setItem('ancho_panel', String(w)); } catch (e) { /* ignorar */ } };
  let inicio = null;
  barra.addEventListener('pointerdown', e => { inicio = { x: e.clientX, w: panel.getBoundingClientRect().width }; barra.setPointerCapture(e.pointerId); barra.classList.add('activo'); e.preventDefault(); });
  barra.addEventListener('pointermove', e => { if (inicio) fijar(inicio.w + (inicio.x - e.clientX)); });
  const soltar = () => { if (!inicio) return; inicio = null; barra.classList.remove('activo'); guardar(panel.getBoundingClientRect().width); };
  barra.addEventListener('pointerup', soltar); barra.addEventListener('pointercancel', soltar);
  barra.addEventListener('dblclick', () => guardar(fijar(ANCHO_DEF)));
  barra.addEventListener('keydown', e => {   // también con el teclado: flechas izquierda/derecha
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault(); guardar(fijar(panel.getBoundingClientRect().width + (e.key === 'ArrowLeft' ? 24 : -24)));
  });
  window.addEventListener('resize', () => { if (panel.style.width) fijar(parseFloat(panel.style.width)); });
}

/* ---------------- arranque ---------------- */
aplicarFiltros();
mostrarTab(location.hash.slice(1) || 'mitienda');
requestAnimationFrame(redimensionar);
})();
