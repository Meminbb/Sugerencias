/* Sitio local de sugerencias Arca · Equipo 3
   Lee window.DATOS (data/datos.js, generado por la celda 7.6 del notebook). Sin dependencias externas. */
(() => {
'use strict';
const D = window.DATOS;
if (!D) {
  document.getElementById('subtitulo').textContent = 'No se encontró data/datos.js: ejecuta el notebook (celda 7.6) para generarlo.';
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
  P: 'Principal: sus 30 tiendas más parecidas de su zona, comparando categorías y productos Arca que venden (KNN mejorado)',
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
$('#subtitulo').textContent = `${fmtInt(tiendas.length)} tiendas · ${m.metodo_entregable || 'KNN'} (${m.configuracion.k} vecinos) · corte ${m.corte} · ` +
  `${m.verificado_sellin ? 'verificado con sell-in' : 'sin verificación de sell-in'} · datos generados ${m.generado}`;
$('#n-total').textContent = fmtInt(tiendas.length);

/* ---------------- pestañas ---------------- */
const TABS = ['red', 'hallazgos', 'rendimiento'];
function mostrarTab(nombre) {
  if (!TABS.includes(nombre)) nombre = 'red';
  document.querySelectorAll('.tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === nombre));
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.toggle('active', p.id === 'tab-' + nombre));
  if (nombre === 'red') { redimensionar(); }
  if (nombre === 'rendimiento') dibujarRendimiento();
  if (nombre === 'hallazgos') dibujarHallazgos();
}
document.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', () => {
  history.replaceState(null, '', '#' + b.dataset.tab); mostrarTab(b.dataset.tab);
}));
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

  // 3) tiendas
  const r = Math.max(1.6, Math.min(1.6 * vista.s, 6.5));
  const nVisibles = tiendas.reduce((n, t) => n + (t.vis ? 1 : 0), 0);
  porAgr.forEach((lista, id) => {
    const c = colores.get(id);
    // primero atenuadas, luego visibles
    ctx.fillStyle = grid; ctx.globalAlpha = 1;
    ctx.beginPath();
    for (const t of lista) if (!t.vis) { const [x, y] = aPantalla(t.x, t.y); ctx.moveTo(x + r, y); ctx.arc(x, y, r * 0.8, 0, 7); }
    ctx.fill();
    // con pocos resultados, los puntos visibles se agrandan y llevan contorno para encontrarlos fácil
    const rv = filtrando && nVisibles < 400 ? Math.min(Math.max(r * 1.8, 4.5), Math.max(r, 6.5)) : r;
    ctx.fillStyle = c;
    ctx.beginPath();
    for (const t of lista) if (t.vis) { const [x, y] = aPantalla(t.x, t.y); ctx.moveTo(x + rv, y); ctx.arc(x, y, rv, 0, 7); }
    ctx.fill();
    if (rv !== r) { ctx.strokeStyle = ink; ctx.lineWidth = 1.2; ctx.stroke(); }
  });

  // 4) etiqueta de cada panel: zona, tiendas y Precision@3 de diciembre (clic = perfil de la zona)
  PANELES.forEach(p => {
    const e = etiquetaPanel(p), [x, y] = aPantalla(e.x, e.y), zi = ZINFO.get(p), lista = porPanel.get(p);
    const nv = filtrando ? lista.filter(t => t.vis).length : lista.length;
    const l1 = p === 'Sin historial' ? 'Sin historial de ventas' : capital(p);
    const l2 = (filtrando ? `${fmtInt(nv)} de ${fmtInt(lista.length)} tiendas` : `${fmtInt(lista.length)} tiendas`) +
      (zi && zi.precision3_dic !== null && !Number.isNaN(zi.precision3_dic) ? ` · P@3 dic. ${fmt(zi.precision3_dic, 1)}%` : p === 'Sin historial' ? ' · por popularidad' : '');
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
  if (seleccion && seleccion.baja.length) {
    // líneas punteadas hacia las tiendas destino de sus productos con baja rotación
    const [ox, oy] = aPantalla(seleccion.x, seleccion.y);
    ctx.save(); ctx.setLineDash([3, 4]); ctx.lineWidth = 1.5; ctx.strokeStyle = css('--m-basket');
    const vistos = new Set();
    seleccion.baja.forEach(b => b.dest.forEach(x => {
      const t2 = porId.get(x.id); if (!t2 || vistos.has(x.id)) return; vistos.add(x.id);
      const [dx, dy] = aPantalla(t2.x, t2.y);
      ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(dx, dy); ctx.stroke();
      ctx.setLineDash([]); ctx.beginPath(); ctx.arc(dx, dy, Math.max(r + 3, 5), 0, 7); ctx.stroke(); ctx.setLineDash([3, 4]);
    }));
    ctx.restore();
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
  if (t) mostrarTip(`<b>${esc(t.id)}</b><br>${esc(t.tam || '—')} · ${esc(t.zona || '—')} · ${esc(t.terr || '—')}<br>${esc(nombreCorto(agrup.get(t.g)))}` +
    (t.top3.length ? `<br>Top 3: ${esc(t.top3.map(capital).join(' · '))}` : '') + (t.baja.length ? `<br>${t.baja.length} producto(s) con baja rotación` : '') + (recibe.has(t.id) ? `<br>podría recibir ${recibe.get(t.id).length} producto(s)` : ''), e);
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
      ${zi ? `<div class="g-kpi"><b>${fmt(zi.precision3_dic, 1)}%</b> de las sugerencias se vendieron en diciembre (Precision@3)</div>`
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
  $('#detalle').innerHTML = `
    ${BTN_VOLVER}
    <div class="t-id">${esc(t.id)}</div>
    <div class="agr-badge"><span class="dot" style="background:${colorAgr(t.g)}"></span>${esc(nombreCorto(a))}</div>
    <dl class="attrs">
      ${fila('Tamaño', t.tam)}${fila('Zona', t.zona)}${fila('Territorio', t.terr)}${fila('Canal', t.canal)}
      ${t.top3.length ? fila('Top 3 categorías', t.top3.map(capital).join(' · ')) : ''}
      ${t.cob !== 'S' ? fila('Más vende', titulo(t.catp)) + fila('Distintiva', titulo(t.catd)) +
        fila('Productos distintos', fmtInt(t.nsku)) + fila('Surtido Arca', fmt(100 * t.arca, 0) + '%') : ''}
      ${fila('Cómo se sugiere', COB[t.cob])}
    </dl>
    ${t.vec.length ? `<button class="link" id="ver-vecinos" style="margin:-6px 0 12px">Ver sus ${t.vec.length} vecinos en la red (los que generan sus sugerencias) →</button>` : ''}
    <h3 style="margin-bottom:8px">3 productos sugeridos</h3>
    ${t.sug.map((s, i) => `
      <div class="sug">
        <div class="sug-top"><span class="rank">${i + 1}</span>
          <div><h4>${esc(s.p.nombre)}</h4><div class="cat">${esc(titulo(s.p.cat))} · SKU ${esc(s.p.sku)}</div></div></div>
        <div class="barra" title="${s.punt}%"><i style="width:${Math.min(s.punt, 100)}%"></i></div>
        <p class="porque">${esc(porQue(t, s))}</p>
        ${D.meta.verificado_sellin ? '<div class="verif">✓ La tienda aún no lo tiene (sin venta posterior ni sell-in reciente)</div>' : ''}
        <button class="link" data-sku="${esc(s.p.sku)}">Ver qué otras tiendas reciben esta sugerencia →</button>
      </div>`).join('')}
    ${t.baja.length ? `<h3 style="margin:14px 0 8px">Productos con baja rotación · mover a otra tienda</h3>
      ${t.baja.map(b => `
      <div class="sug mov">
        <h4>${esc(b.p.nombre)}</h4><div class="cat">${esc(titulo(b.p.cat))} · SKU ${esc(b.p.sku)}</div>
        <p class="porque">Aquí se vende <b>${fmt(b.rot, 2)}</b> veces por semana; en su grupo, <b>${fmt(b.ref, 2)}</b> (${fmt(100 * b.rot / b.ref, 0)}% del ritmo normal).</p>
        ${b.dest.length ? `<div class="cat" style="margin-bottom:4px">Mover a (mismo territorio, aún no lo tienen):</div>
          ${b.dest.map(x => { const t2 = porId.get(x.id); return `<button class="destino" data-id="${esc(x.id)}"><span class="dot" style="background:${t2 ? colorAgr(t2.g) : 'var(--muted)'}"></span>
            <span class="lid">${esc(x.id)}</span><span class="lmeta">${t2 ? esc(nombreCorto(agrup.get(t2.g))) : ''}<br>~${fmt(x.esp, 1)} por semana esperado</span></button>`; }).join('')}
          <button class="link" data-ver="${esc(b.p.sku)}">Ver origen y destinos en la red →</button>`
        : '<div class="cat">Sin tienda destino en su territorio con mayor frecuencia de venta.</div>'}
      </div>`).join('')}` : ''}
    ${recibe.has(t.id) ? `<h3 style="margin:14px 0 8px">Podría recibir de otras tiendas</h3>
      ${recibe.get(t.id).slice(0, 5).map(x => `<div class="sug mov"><h4>${esc(x.p.nombre)}</h4>
        <p class="porque">La tienda <button class="link" data-ir="${esc(x.origen)}">${esc(x.origen)}</button> lo vende ${fmt(x.rot, 2)} veces por semana; en el grupo de esta tienda se vende ~${fmt(x.esp, 1)}.</p></div>`).join('')}` : ''}
    <p class="nota">Sugerencias retrospectivas: confirmar disponibilidad y vigencia del producto con Arca antes de usarlas.</p>`;
  $('#detalle').querySelectorAll('button[data-sku]').forEach(b => b.onclick = () => { filtro.sku = b.dataset.sku; aplicarFiltros(); });
  const bv = $('#ver-vecinos');
  if (bv) bv.onclick = () => { filtro.buscar = ''; $('#f-buscar').value = ''; filtro.ids = new Set([t.id, ...t.vec.map(v => tiendas[v].id)]); filtro.idsTxt = `vecinos de ${t.id}`;
    aplicarFiltros(); ajustarVista(tiendas.filter(x => filtro.ids.has(x.id))); seleccionar(t, false); };
  $('#detalle').querySelectorAll('button.destino, button[data-ir]').forEach(b => b.onclick = () => seleccionar(porId.get(b.dataset.id || b.dataset.ir), true));
  $('#detalle').querySelectorAll('button[data-ver]').forEach(b => b.onclick = () => {
    const bb = t.baja.find(x => x.p.sku === b.dataset.ver);
    filtro.buscar = ''; $('#f-buscar').value = '';
    filtro.ids = new Set([t.id, ...bb.dest.map(x => x.id)]); filtro.idsTxt = `mover ${bb.p.nombre.split(' · ').slice(0, 2).join(' · ')} desde ${t.id}`;
    aplicarFiltros(); ajustarVista(tiendas.filter(x => filtro.ids.has(x.id))); seleccionar(t, false);
  });
  pedirDibujo();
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
  seleccion = null; $("#panel").classList.add("con-tienda");
  $('#detalle').innerHTML = `
    ${BTN_VOLVER}<div class="agr-badge" style="margin-top:0"><b style="color:var(--ink);font-size:16px">${esc(p === 'Sin historial' ? 'Sin historial de ventas' : 'Zona ' + capital(p))}</b></div>
    <p class="muted" style="font-size:12.5px;margin:0 0 10px">${p === 'Sin historial' ? 'Tiendas sin ventas en el entrenamiento: reciben lo más vendido en general.'
      : 'Aquí el KNN mejorado busca los vecinos de cada tienda: sus 30 tiendas más parecidas de esta zona, comparando categorías y productos Arca.'}</p>
    <dl class="attrs">
      <dt>Tiendas</dt><dd>${fmtInt(lista.length)}${zi ? ` (${fmtInt(zi.evaluadas)} evaluadas en diciembre)` : ''}</dd>
      ${zi ? `<dt>Precision@3 (dic.)</dt><dd>${fmt(zi.precision3_dic, 1)}%</dd>` : ''}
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
const M = D.metricas;
const met = new Map(M.metodos.map(x => [x.id, x]));
const ORDEN_MET = ['KNN_mejorado', 'KNN', 'Segmento', 'Basket', 'Global', 'Aleatorio'];
const colorMet = id => css(id === 'KNN_mejorado' ? '--m-knn' : id === 'KNN' ? '--m-knn-claro' : id === 'Basket' ? '--m-basket' : id === 'Aleatorio' ? '--m-ref-2' : '--m-ref');
const DEF = {
  precision3: 'Precision@3: de las 3 sugerencias de cada tienda, qué porcentaje se vendió después.',
  hitrate3: 'Hit Rate@3: porcentaje de tiendas en las que al menos 1 de las 3 sugerencias se vendió después.',
  recall3: 'Recall@3: de todos los productos nuevos que apareció vendiendo cada tienda, qué porcentaje se anticipó.',
};
let metrica = 'precision3', rendimientoListo = false;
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

/* A) métodos: barras horizontales */
function chMetodos() {
  const cont = $('#ch-metodos'); cont.innerHTML = '';
  $('#metrica-def').textContent = DEF[metrica];
  const filas = ORDEN_MET.map(id => met.get(id)).filter(Boolean);
  const W = 900, fh = 34, top = 6, izq = 190, der = 170, Hh = top + filas.length * fh + 26;
  const svg = el('svg', { viewBox: `0 0 ${W} ${Hh}`, role: 'img', 'aria-label': 'Métricas por método' }, cont);
  const max = Math.max(...filas.map(f => f[metrica])) * 1.08, ancho = W - izq - der;
  const xs = v => izq + ancho * v / max;
  ticks(max).forEach(v => {
    el('line', { x1: xs(v), x2: xs(v), y1: top, y2: Hh - 22, class: 'grid' }, svg);
    txt(svg, xs(v), Hh - 6, fmt(v, 0) + '%', { 'text-anchor': 'middle' });
  });
  const azar = met.get('Aleatorio')[metrica];
  filas.forEach((f, i) => {
    const y = top + i * fh, v = f[metrica];
    txt(svg, izq - 10, y + fh / 2 + 4, f.id === 'KNN' ? 'KNN evaluado (secc. 3–5)' : f.nombre, { 'text-anchor': 'end', class: f.id === 'KNN_mejorado' ? 't-strong' : 't-ink' });
    barraH(svg, izq, y + 7, Math.max(xs(v) - izq, 1), fh - 14, colorMet(f.id));
    txt(svg, xs(v) + 8, y + fh / 2 + 4, `${fmt(v, 1)}%`, { class: 't-strong' });
    if (f.id !== 'Aleatorio') txt(svg, xs(v) + 58, y + fh / 2 + 4, `${fmt(v / azar, 1)}× el azar`);
    const hit = el('rect', { x: 0, y, width: W, height: fh, class: 'hit' }, svg);
    conTip(hit, `<b>${esc(f.nombre)}</b><br>Precision@3: ${fmt(f.precision3, 2)}%<br>Hit Rate@3: ${fmt(f.hitrate3, 1)}%<br>Recall@3: ${fmt(f.recall3, 2)}%<br>` +
      `Aciertos: ${fmtInt(f.aciertos)} · SKU distintos: ${fmtInt(f.sku_distintos)}`);
  });
  el('line', { x1: izq, x2: izq, y1: top, y2: Hh - 22, class: 'axis' }, svg);
  $('#tb-metodos').innerHTML = `<table><thead><tr><th>Método</th><th>Precision@3</th><th>Hit Rate@3</th><th>Recall@3</th><th>Aciertos</th><th>Veces el azar</th><th>SKU distintos</th><th>Cobertura catálogo</th></tr></thead><tbody>` +
    filas.map(f => `<tr><td>${esc(f.nombre)}</td><td>${fmt(f.precision3, 2)}%</td><td>${fmt(f.hitrate3, 1)}%</td><td>${fmt(f.recall3, 2)}%</td><td>${fmtInt(f.aciertos)}</td><td>${fmt(f.veces_azar, 1)}</td><td>${fmtInt(f.sku_distintos)}</td><td>${fmt(f.cobertura_catalogo, 1)}%</td></tr>`).join('') + '</tbody></table>';
}

/* B) contrastes: punto + intervalo */
function chContrastes() {
  const cont = $('#ch-contrastes'); cont.innerHTML = '';
  const filas = M.contrastes, W = 560, fh = 44, top = 8, izq = 10, der = 10, Hh = top + filas.length * fh + 30;
  const svg = el('svg', { viewBox: `0 0 ${W} ${Hh}`, role: 'img', 'aria-label': 'Diferencias pareadas' }, cont);
  const lo = Math.min(0, ...filas.map(f => f.ic975_low_pp)) - 0.8, hi = Math.max(0, ...filas.map(f => f.ic975_high_pp)) + 0.8;
  const xs = v => izq + (W - izq - der) * (v - lo) / (hi - lo);
  for (let v = Math.ceil(lo / 2) * 2; v <= hi; v += 2) {
    el('line', { x1: xs(v), x2: xs(v), y1: top, y2: Hh - 24, class: 'grid' }, svg);
    txt(svg, xs(v), Hh - 8, (v > 0 ? '+' : '') + v, { 'text-anchor': 'middle' });
  }
  el('line', { x1: xs(0), x2: xs(0), y1: top, y2: Hh - 24, stroke: css('--ink-2'), 'stroke-dasharray': '3 3' }, svg);
  filas.forEach((f, i) => {
    const y = top + i * fh + 30, c = f.comparacion.startsWith('KNN') ? css('--m-knn') : css('--m-basket');
    txt(svg, izq, y - 14, f.comparacion, { class: 't-ink' });
    el('line', { x1: xs(f.ic975_low_pp), x2: xs(f.ic975_high_pp), y1: y, y2: y, stroke: c, 'stroke-width': 2 }, svg);
    [f.ic975_low_pp, f.ic975_high_pp].forEach(v => el('line', { x1: xs(v), x2: xs(v), y1: y - 5, y2: y + 5, stroke: c, 'stroke-width': 2 }, svg));
    el('circle', { cx: xs(f.delta_pp), cy: y, r: 5, fill: c, stroke: css('--surface'), 'stroke-width': 2 }, svg);
    const ok = f.ic975_low_pp > 0, mal = f.ic975_high_pp < 0;
    txt(svg, W - der, y - 14, `${f.delta_pp > 0 ? '+' : ''}${fmt(f.delta_pp, 2)} pp · ${ok ? (f.grupos_low_pp !== null && f.grupos_low_pp <= 0 ? 'mejor, pero frágil' : 'mejor') : mal ? 'peor' : 'sin diferencia'}`, { 'text-anchor': 'end', class: 't-strong' });
    const hit = el('rect', { x: 0, y: y - 26, width: W, height: fh, class: 'hit' }, svg);
    conTip(hit, `<b>${esc(f.comparacion)}</b><br>Diferencia: ${fmt(f.delta_pp, 2)} pp<br>IC por tienda: [${fmt(f.ic975_low_pp, 2)}, ${fmt(f.ic975_high_pp, 2)}] · ${esc(f.lectura_por_tienda)}` +
      (f.grupos_low_pp !== null ? `<br>IC por grupos: [${fmt(f.grupos_low_pp, 2)}, ${fmt(f.grupos_high_pp, 2)}] · ${esc(f.lectura_por_grupos)}` : ''));
  });
  txt(svg, xs(0), Hh - 24 + 0, '', {});
}

/* C) ¿Cuántas agrupaciones conviene usar? (validación interna) */
function chAgrup() {
  const cont = $('#ch-agrup'); cont.innerHTML = '';
  const filas = M.validacion_agrupaciones || [];
  if (!filas.length) { cont.innerHTML = '<p class="muted">Ejecuta el notebook (sección 6f) para ver esta gráfica.</p>'; return; }
  const W = 600, fh = 30, izq = 262, der = 118, top = 4, Hh = top + filas.length * fh + 24;
  const svg = el('svg', { viewBox: `0 0 ${W} ${Hh}`, role: 'img', 'aria-label': 'Precision@3 según número de agrupaciones' }, cont);
  const lo = Math.floor(Math.min(...filas.map(f => f.precision3)) - 1), hi = Math.max(...filas.map(f => f.precision3)) + 0.4;
  const xs = v => izq + (W - izq - der) * (v - lo) / (hi - lo);
  for (let v = lo; v <= hi; v += 1) { el('line', { x1: xs(v), x2: xs(v), y1: top, y2: Hh - 20, class: 'grid' }, svg); txt(svg, xs(v), Hh - 5, v + '%', { 'text-anchor': 'middle' }); }
  filas.forEach((f, i) => {
    const y = top + i * fh, actual = i === 0;
    txt(svg, izq - 8, y + fh / 2 + 4, f.variante, { 'text-anchor': 'end', class: f.elegida ? 't-strong' : 't-ink' });
    barraH(svg, xs(lo), y + 7, Math.max(xs(f.precision3) - xs(lo), 1), fh - 14, f.elegida ? colorMet('KNN_mejorado') : actual ? css('--m-ref') : css('--m-ref-2'));
    txt(svg, xs(f.precision3) + 6, y + fh / 2 + 4, `${fmt(f.precision3, 2)}%`, { class: 't-strong' });
    txt(svg, xs(f.precision3) + 56, y + fh / 2 + 4, `${Math.round(f.grupos)} grupos${f.elegida ? ' · elegida' : ''}`);
    const hit = el('rect', { x: 0, y, width: W, height: fh, class: 'hit' }, svg);
    conTip(hit, `<b>${esc(f.variante)}</b>${f.elegida ? ' (elegida)' : ''}<br>${Math.round(f.grupos)} grupos · ~${Math.round(f.tiendas_por_grupo)} tiendas por grupo<br>` +
      `Precision@3 validación: ${fmt(f.precision3, 2)}% (${f.dif_vs_actual_pp > 0 ? '+' : ''}${fmt(f.dif_vs_actual_pp, 2)} pp vs actual)<br>Hit Rate@3: ${fmt(f.hitrate3, 1)}%`);
  });
  el('line', { x1: xs(lo), x2: xs(lo), y1: top, y2: Hh - 20, class: 'axis' }, svg);
  const c = M.comparacion_subgrupos || [];
  if (c.length) cont.insertAdjacentHTML('beforeend', `<table><thead><tr><th>Diciembre (descriptivo)</th><th>Grupos</th><th>Precision@3</th><th>Hit Rate@3</th><th>SKU distintos</th><th>Repite top 3 de su tamaño–zona</th></tr></thead><tbody>` +
    c.map(r => `<tr><td>${esc(r.metodo)}</td><td>${r.grupos}</td><td>${fmt(r.precision3, 2)}%</td><td>${fmt(r.hitrate3, 1)}%</td><td>${fmtInt(r.sku_distintos)}</td><td>${fmt(r.coincidencia_top3_tamano_zona_pct, 1)}%</td></tr>`).join('') + '</tbody></table>');
}

/* C1) Mejoras de precisión del KNN (validación interna, paso a paso) */
function chMejoras() {
  const cont = $('#ch-mej'); cont.innerHTML = '';
  const filas = M.mejoras || []; if (!filas.length) { cont.innerHTML = '<p class="muted">Ejecuta el notebook (sección 6f.1).</p>'; return; }
  const W = 900, fh = 30, izq = 380, der = 150, top = 4, Hh = top + filas.length * fh + 24;
  const svg = el('svg', { viewBox: `0 0 ${W} ${Hh}`, role: 'img', 'aria-label': 'Mejoras de precisión del KNN' }, cont);
  const lo = Math.floor(Math.min(...filas.map(f => f.precision3)) - 1), hi = Math.max(...filas.map(f => f.precision3)) + 0.3;
  const xs = v => izq + (W - izq - der) * (v - lo) / (hi - lo);
  for (let v = lo; v <= hi; v += 1) { el('line', { x1: xs(v), x2: xs(v), y1: top, y2: Hh - 20, class: 'grid' }, svg); txt(svg, xs(v), Hh - 5, v + '%', { 'text-anchor': 'middle' }); }
  const idxElegida = filas.findIndex(f => f.elegida);
  filas.forEach((f, i) => {
    const y = top + i * fh, descartada = i > idxElegida, color = f.elegida ? colorMet('KNN_mejorado') : descartada ? css('--m-ref-2') : i === 0 ? css('--m-ref') : css('--m-knn-claro');
    txt(svg, izq - 8, y + fh / 2 + 4, f.variante.trim(), { 'text-anchor': 'end', class: f.elegida ? 't-strong' : 't-ink' });
    barraH(svg, xs(lo), y + 7, Math.max(xs(f.precision3) - xs(lo), 1), fh - 14, color);
    txt(svg, xs(f.precision3) + 6, y + fh / 2 + 4, `${fmt(f.precision3, 2)}%`, { class: 't-strong' });
    txt(svg, xs(f.precision3) + 58, y + fh / 2 + 4, i === 0 ? 'referencia' : `${f.dif_vs_evaluado_pp > 0 ? '+' : ''}${fmt(f.dif_vs_evaluado_pp, 2)} pp${descartada ? ' · descartada' : f.elegida ? ' · elegida' : ''}`);
    const hit = el('rect', { x: 0, y, width: W, height: fh, class: 'hit' }, svg);
    conTip(hit, `<b>${esc(f.variante.trim())}</b><br>Precision@3 validación: ${fmt(f.precision3, 2)}%<br>Hit Rate@3: ${fmt(f.hitrate3, 1)}% · SKU distintos: ${fmt(f.sku_distintos, 0)}`);
  });
  el('line', { x1: xs(lo), x2: xs(lo), y1: top, y2: Hh - 20, class: 'axis' }, svg);
  const c = M.comparacion_mejora || [], d = M.validacion_destinos || [];
  if (c.length) cont.insertAdjacentHTML('beforeend', `<table><thead><tr><th>Diciembre (descriptivo)</th><th>Precision@3</th><th>Hit Rate@3</th><th>SKU distintos</th><th>Veces el azar</th></tr></thead><tbody>` +
    c.map(r => `<tr><td>${esc(r.metodo)}</td><td>${fmt(r.precision3, 2)}%</td><td>${fmt(r.hitrate3, 1)}%</td><td>${fmtInt(r.sku_distintos)}</td><td>${fmt(r.veces_azar, 1)}</td></tr>`).join('') + '</tbody></table>');
  if (d.length) cont.insertAdjacentHTML('beforeend', `<table><thead><tr><th>Orden de destinos (validación interna)</th><th>Destinos que lo vendieron</th><th>Resto de candidatas</th></tr></thead><tbody>` +
    d.map(r => `<tr><td>${esc(r.orden)}</td><td>${fmt(r.pct_destinos_que_vendieron, 1)}%</td><td>${fmt(r.pct_resto_candidatas, 1)}%</td></tr>`).join('') + '</tbody></table>');
}

/* C2) Baja rotación: comprobación descriptiva en diciembre */
function chRotacion() {
  const cont = $('#ch-rot'); cont.innerHTML = '';
  const R = M.rotacion; if (!R) { cont.innerHTML = '<p class="muted">Ejecuta el notebook (sección 6f.2).</p>'; return; }
  const v = R.comprobacion.map(x => x.valor);
  const pares = [['En la tienda de origen', 'Productos marcados como baja rotación', v[0], 'Resto de sus productos Arca', v[1], 'siguió vendiéndose en diciembre'],
                 ['En las tiendas destino', 'Destinos propuestos', v[2], 'Otras candidatas del territorio', v[3], 'lo vendió en diciembre sin tenerlo antes']];
  cont.insertAdjacentHTML('beforeend', `<div class="leg"><span><i style="background:${css('--m-basket')}"></i>Marcados / propuestos</span><span><i style="background:${css('--m-ref')}"></i>Comparación</span></div>`);
  const W = 560, Hh = 250, top = 16, bot = 56, izq = 34;
  const svg = el('svg', { viewBox: `0 0 ${W} ${Hh}`, role: 'img', 'aria-label': 'Comprobación de baja rotación' }, cont);
  const max = Math.max(...v) * 1.18, ys = x => Hh - bot - (Hh - bot - top) * x / max;
  ticks(max, 4).forEach(x => { el('line', { x1: izq, x2: W, y1: ys(x), y2: ys(x), class: 'grid' }, svg); txt(svg, izq - 6, ys(x) + 4, x + '%', { 'text-anchor': 'end' }); });
  const gw = (W - izq) / 2, bw = 58;
  pares.forEach(([titulo_, n1, v1, n2, v2, que], i) => {
    const x0 = izq + i * gw + (gw - 2 * bw - 4) / 2;
    [[n1, v1, css('--m-basket')], [n2, v2, css('--m-ref')]].forEach(([n, val, c], j) => {
      const x = x0 + j * (bw + 4);
      barraV(svg, x, Hh - bot, bw, Hh - bot - ys(val), c);
      txt(svg, x + bw / 2, ys(val) - 5, fmt(val, 1) + '%', { 'text-anchor': 'middle', class: 't-strong' });
      const hit = el('rect', { x, y: top, width: bw + 4, height: Hh - bot - top, class: 'hit' }, svg);
      conTip(hit, `<b>${esc(n)}</b><br>${fmt(val, 1)}% ${esc(que)}`);
    });
    txt(svg, izq + i * gw + gw / 2, Hh - bot + 20, titulo_, { 'text-anchor': 'middle', class: 't-ink' });
    txt(svg, izq + i * gw + gw / 2, Hh - bot + 37, que, { 'text-anchor': 'middle' });
  });
  el('line', { x1: izq, x2: W, y1: Hh - bot, y2: Hh - bot, class: 'axis' }, svg);
  $('#rot-resumen').innerHTML = `${fmtInt(R.tiendas_con_baja)} tiendas tienen ${fmtInt(R.productos_baja)} productos Arca que venden a menos de ${fmt(100 * R.umbral, 0)}% del ritmo de su grupo; ` +
    `${fmtInt(R.con_destino)} de esos productos tienen al menos una tienda destino en su mismo territorio cuyo grupo lo vende ${fmt(R.factor_destino, 0)} veces más seguido o más.`;
}

/* D) sensibilidad a k: línea */
function chK() {
  const cont = $('#ch-k'); cont.innerHTML = '';
  cont.insertAdjacentHTML('beforeend', `<div class="leg"><span><i class="linea" style="background:${colorMet('KNN_mejorado')}"></i>KNN</span><span><i class="punteada"></i>Popularidad tamaño–zona</span></div>`);
  const pts = M.sensibilidad_k, W = 560, Hh = 260, top = 16, bot = 34, izq = 40, der = 20;
  const svg = el('svg', { viewBox: `0 0 ${W} ${Hh}`, role: 'img', 'aria-label': 'Sensibilidad a k' }, cont);
  const vals = [...pts.map(p => p.precision3), M.segmento_precision3];
  const lo = Math.floor(Math.min(...vals) - 0.6), hi = Math.ceil(Math.max(...vals) + 0.6);
  const lk = pts.map(p => Math.log2(p.k)), k0 = Math.min(...lk), k1 = Math.max(...lk);
  const xs = k => izq + (W - izq - der) * (Math.log2(k) - k0) / (k1 - k0);
  const ys = v => Hh - bot - (Hh - bot - top) * (v - lo) / (hi - lo);
  for (let v = lo; v <= hi; v += 0.5) if (Math.abs(v * 2 - Math.round(v * 2)) < 1e-9 && (v % 1 === 0)) {
    el('line', { x1: izq, x2: W - der, y1: ys(v), y2: ys(v), class: 'grid' }, svg); txt(svg, izq - 6, ys(v) + 4, v + '%', { 'text-anchor': 'end' });
  }
  pts.forEach(p => txt(svg, xs(p.k), Hh - bot + 18, p.k, { 'text-anchor': 'middle' }));
  txt(svg, (W + izq) / 2, Hh - 2, 'número de vecinos (k)', { 'text-anchor': 'middle' });
  el('line', { x1: izq, x2: W - der, y1: ys(M.segmento_precision3), y2: ys(M.segmento_precision3), stroke: css('--m-ref'), 'stroke-width': 2, 'stroke-dasharray': '6 5' }, svg);
  el('path', { d: pts.map((p, i) => `${i ? 'L' : 'M'}${xs(p.k)},${ys(p.precision3)}`).join(''), fill: 'none', stroke: colorMet('KNN_mejorado'), 'stroke-width': 2 }, svg);
  pts.forEach(p => {
    const elegido = p.k === D.meta.configuracion.k;
    el('circle', { cx: xs(p.k), cy: ys(p.precision3), r: elegido ? 6 : 4.5, fill: colorMet('KNN_mejorado'), stroke: css('--surface'), 'stroke-width': 2 }, svg);
    if (elegido) txt(svg, xs(p.k), ys(p.precision3) - 12, `elegido: ${fmt(p.precision3, 1)}%`, { 'text-anchor': 'middle', class: 't-strong' });
    const hit = el('circle', { cx: xs(p.k), cy: ys(p.precision3), r: 16, class: 'hit' }, svg);
    conTip(hit, `<b>k = ${p.k}</b>${elegido ? ' (elegido en validación)' : ''}<br>Precision@3: ${fmt(p.precision3, 2)}%`);
  });
  el('line', { x1: izq, x2: W - der, y1: Hh - bot, y2: Hh - bot, class: 'axis' }, svg);
}

/* E) sell-in: barras agrupadas */
function chSellin() {
  const cont = $('#ch-sellin'); cont.innerHTML = '';
  const filas = M.sellin.filter(f => f.acierto_con_sellin !== null);
  if (!filas.length) { cont.innerHTML = '<p class="muted">No hubo datos de sell-in en esta corrida.</p>'; return; }
  const ser = [['acierto_con_sellin', 'Ya tenía sell-in', '--m-knn'], ['acierto_sin_sellin', 'Sin sell-in previo', '--m-knn-claro']];
  cont.insertAdjacentHTML('beforeend', `<div class="leg">${ser.map(([, n, c]) => `<span><i style="background:${css(c)}"></i>${n}</span>`).join('')}</div>`);
  const W = 560, Hh = 260, top = 16, bot = 50, izq = 34;
  const svg = el('svg', { viewBox: `0 0 ${W} ${Hh}`, role: 'img', 'aria-label': 'Aciertos según sell-in previo' }, cont);
  const max = Math.max(...filas.flatMap(f => [f.acierto_con_sellin, f.acierto_sin_sellin])) * 1.18;
  const ys = v => Hh - bot - (Hh - bot - top) * v / max;
  ticks(max, 4).forEach(v => { el('line', { x1: izq, x2: W, y1: ys(v), y2: ys(v), class: 'grid' }, svg); txt(svg, izq - 6, ys(v) + 4, v + '%', { 'text-anchor': 'end' }); });
  const gw = (W - izq) / filas.length, bw = 54;
  filas.forEach((f, i) => {
    const x0 = izq + i * gw + (gw - bw * 2 - 2) / 2;
    ser.forEach(([k, n, c], j) => {
      const x = x0 + j * (bw + 2);
      barraV(svg, x, Hh - bot, bw, Hh - bot - ys(f[k]), css(c));
      txt(svg, x + bw / 2, ys(f[k]) - 5, fmt(f[k], 1) + '%', { 'text-anchor': 'middle', class: 't-strong' });
      const hit = el('rect', { x, y: top, width: bw + 2, height: Hh - bot - top, class: 'hit' }, svg);
      conTip(hit, `<b>${esc(f.metodo)}</b> · ${n}<br>Acierto: ${fmt(f[k], 2)}%<br>${fmt(f.pct_con_sellin, 1)}% de sus sugerencias ya tenían sell-in`);
    });
    txt(svg, izq + i * gw + gw / 2, Hh - bot + 20, met.get(f.metodo)?.nombre || f.metodo, { 'text-anchor': 'middle', class: 't-ink' });
    txt(svg, izq + i * gw + gw / 2, Hh - bot + 37, `${fmt(f.pct_con_sellin, 0)}% ya tenía sell-in`, { 'text-anchor': 'middle' });
  });
  el('line', { x1: izq, x2: W, y1: Hh - bot, y2: Hh - bot, class: 'axis' }, svg);
}

/* F) categorías sugeridas */
function chCats() {
  const cont = $('#ch-cats'); cont.innerHTML = '';
  const total = M.categorias_sugeridas.reduce((a, c) => a + c.n, 0);
  const filas = M.categorias_sugeridas.slice(0, 10);
  const W = 900, fh = 26, izq = 190, der = 90, Hh = filas.length * fh + 8;
  const svg = el('svg', { viewBox: `0 0 ${W} ${Hh}`, role: 'img', 'aria-label': 'Categorías más sugeridas' }, cont);
  const max = filas[0].n, xs = v => izq + (W - izq - der) * v / max;
  filas.forEach((f, i) => {
    const y = i * fh + 4;
    txt(svg, izq - 10, y + fh / 2 + 4, titulo(f.categoria), { 'text-anchor': 'end', class: 't-ink' });
    barraH(svg, izq, y + 5, Math.max(xs(f.n) - izq, 1), fh - 10, css('--accent'));
    txt(svg, xs(f.n) + 8, y + fh / 2 + 4, `${fmt(100 * f.n / total, 1)}%`, { class: 't-strong' });
    const hit = el('rect', { x: 0, y, width: W, height: fh, class: 'hit' }, svg);
    conTip(hit, `<b>${esc(f.categoria)}</b><br>${fmtInt(f.n)} sugerencias (${fmt(100 * f.n / total, 1)}%)`);
  });
  el('line', { x1: izq, x2: izq, y1: 0, y2: Hh, class: 'axis' }, svg);
}

/* KPI y texto */
function kpis() {
  const k = met.get('KNN'), cm = (M.comparacion_mejora || []).at(-1), ic = M.mejora_ic;
  const items = cm ? [
    [`${fmt(cm.precision3, 1)}%`, 'de las sugerencias del KNN mejorado se vendieron después (Precision@3, diciembre)'],
    [`${fmt(cm.hitrate3, 0)}%`, 'de las tiendas vendió al menos 1 de sus 3 sugerencias'],
    [`${fmt(cm.veces_azar, 1)}×`, 'más aciertos que sugerir productos al azar'],
    [`+${fmt(ic.delta_pp, 1)} pp`, `frente al KNN evaluado (${fmt(k.precision3, 1)}%); IC 97.5% [${fmt(ic.ic975_low_pp, 1)}, ${fmt(ic.ic975_high_pp, 1)}]`],
  ] : [
    [`${fmt(k.precision3, 1)}%`, 'de las sugerencias de KNN se vendieron después (Precision@3)'],
    [`${fmt(k.hitrate3, 0)}%`, 'de las tiendas vendió al menos 1 de sus 3 sugerencias'],
    [`${fmt(k.veces_azar, 1)}×`, 'más aciertos que sugerir productos al azar'],
  ];
  $('#kpis').innerHTML = items.map(([v, l]) => `<div class="kpi"><div class="v">${v}</div><div class="l">${l}</div></div>`).join('');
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
function dibujarRendimiento() {
  if (!rendimientoListo) {
    kpis();
    $('#hallazgos').innerHTML = md(M.hallazgos);
    $('#sugerencias').innerHTML = md(M.sugerencias);
    rendimientoListo = true;
  }
  chMetodos(); chMejoras(); chContrastes(); chAgrup(); chRotacion(); chK(); chSellin(); chCats();
}
$('#seg-metrica').addEventListener('click', e => {
  const b = e.target.closest('button[data-m]'); if (!b) return;
  metrica = b.dataset.m;
  document.querySelectorAll('#seg-metrica button').forEach(x => x.setAttribute('aria-pressed', x === b));
  chMetodos();
});
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { pedirDibujo(); if (rendimientoListo) dibujarRendimiento(); if (hallazgosListo) dibujarHallazgos(); });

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
  cont.insertAdjacentHTML('beforeend', `<div class="leg"><span><i style="background:${css('--m-knn-claro')}"></i>Potencial: si las tiendas afectadas llegaran a lo que venden sus pares</span>` +
    (conEsp ? `<span><i style="background:${css('--m-knn')}"></i>Esperado con la tasa de acierto validada</span>` : '') + '</div>');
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
    <p class="h-accion"><b>Qué hacer:</b> ${esc(h.accion)}</p>
    <details class="tabla-det"><summary>Cómo se calculó</summary><p class="muted small">${esc(h.calculo)}</p></details>
  </article>`;
}
function dibujarHallazgos() {
  if (!HV) {
    $('#h-intro').textContent = 'No hay hallazgos en data/datos.js: ejecuta el notebook (secciones 6h y 7.6) para generarlos.'; return;
  }
  const c = HV.contexto, lista = HV.lista.slice(0, 6);
  if (!hallazgosListo) {
    const masExt = [...lista].sort((a, b) => b.tiendas - a.tiendas).find(h => h.id !== 'sugerencias') || lista[0];
    $('#h-kpis').innerHTML = [
      [fmtMon(c.venta_arca_semanal), `venta Arca por semana en ${fmtInt(c.tiendas_activas)} tiendas activas (referencia, ${c.semanas} semanas al ${c.corte})`],
      [fmtMon(lista[0].potencial), `mayor potencial semanal (${cortoH(lista[0]).replace(/^\w/, c => c.toLowerCase())})`],
      [`${fmtInt(masExt.tiendas)}`, `tiendas afectadas en el hallazgo más extendido (${cortoH(masExt).replace(/^\w/, c => c.toLowerCase())})`],
      [fmtMon(Math.max(...lista.map(h => h.esperado || 0))), 'mayor ganancia esperada con una tasa de acierto ya validada'],
    ].map(([v, l]) => `<div class="kpi"><div class="v">${v}</div><div class="l">${esc(l)}</div></div>`).join('');
    $('#h-intro').textContent = `Cada tienda se compara con sus pares (${c.pares}; ${c.grupos_pares} grupos) usando el ingreso del sell-out de las ${c.semanas} semanas previas al corte. ` +
      'Se evaluaron ' + HV.lista.length + ' hallazgos y se muestran los 6 con mayor potencial. Clic en una barra para ver su detalle.';
    $('#h-cards').innerHTML = lista.map(tarjetaHallazgo).join('');
    const resto = HV.lista.slice(6);
    $('#h-notas').innerHTML = `<h2>Cómo leer estas cifras</h2><ul>
      <li><b>Potencial</b> es una cota superior: lo que se vendería si las tiendas afectadas llegaran a lo que logran sus pares. Muestra dónde está la diferencia, no garantiza el efecto.</li>
      <li><b>Esperado</b> aplica una tasa ya validada con datos reales: la precisión del KNN mejorado en diciembre para las sugerencias y el % de destinos que vendieron el producto para la baja rotación.</li>
      <li>Una misma tienda puede aparecer en varios hallazgos, así que <b>los potenciales no se suman</b>.</li>
      <li>Montos en la moneda del sell-out (<code>total_revenue</code>), por semana.</li>
      ${resto.length ? `<li>También se evaluaron y quedaron fuera por menor potencial: ${resto.map(h => `${esc(cortoH(h).replace(/^\w/, c => c.toLowerCase()))} (${fmtInt(h.tiendas)} tiendas, ${fmtMon(h.potencial)}/sem)`).join('; ')}.</li>` : ''}
    </ul>`;
    hallazgosListo = true;
  }
  chHallazgos(lista);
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
mostrarTab(location.hash.slice(1) || 'red');
requestAnimationFrame(redimensionar);
})();
