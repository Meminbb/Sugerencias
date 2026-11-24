/* «Recalcular»: pide a servidor_red.py que calcule todo el sitio con una carpeta de datos
   (Recalcular_red.ipynb, experimento_accuracy.py y exportar_sitio.py). Solo se recalcula con este botón.
   Mientras calcula se puede navegar por todo el sitio: un indicador en el encabezado muestra el avance y, al terminar,
   ofrece cargar los datos nuevos (si se está viendo el proceso, se cargan solos).
   - La red se va armando en el área principal: el notebook deja una instantánea por etapa (posición, color y tamaño de
     cada tienda) y aquí se anima con transiciones suaves, con el mismo acomodo que la red del sitio (un círculo por zona).
   - El panel derecho explica el proceso: etapa en curso, qué hace, cifras y tiempos.
   Si el sitio se abrió con doble clic (sin servidor), el panel explica cómo abrirlo con el servidor. */
(() => {
'use strict';
// Los textos usan la configuración de la corrida anterior (data/datos.js) cuando existe.
const CFG = (window.DATOS && window.DATOS.meta && window.DATOS.meta.configuracion) || {};
const pct = v => v === undefined ? '' : ` (${Math.round(100 * v)}%)`;
const ETAPAS = [
  { id: '1', t: 'Tiendas y su mezcla de categorías', d: 'Se eligen las tiendas con ventas casi todas las semanas del entrenamiento y se describe cada una por la proporción de productos que vende en cada categoría. Cada círculo es una zona; las tiendas parecidas quedan cerca.' },
  { id: '2', t: 'Qué tiene ya cada tienda', d: 'Se cruzan las ventas posteriores al corte y el sell-in reciente para no sugerir productos que la tienda ya tiene.' },
  { id: '3', t: 'Grupos por categoría × tamaño × zona', d: 'Cada tienda entra al grupo de la categoría con más tickets y la presentación que más vende. El color es la categoría de su grupo.' },
  { id: '4', t: 'Perfil mixto y KNN mejorado', d: `El perfil suma qué productos Arca vende${pct(CFG.w_arca)} a su mezcla de categorías${pct(CFG.w_cat)}, así que las tiendas se reacomodan. Entran las tiendas con historial que no estaban en la evaluación.` },
  { id: '5', t: 'Vecinos de cada tienda', d: `Cada tienda busca sus ${CFG.k ? CFG.k + ' ' : ''}tiendas más parecidas dentro de su zona. En rojo, los vecinos de la tienda más central de cada zona.` },
  { id: '6', t: '3 sugerencias por tienda', d: 'Productos Arca que venden sus vecinos y la tienda aún no tiene. Punto más grande = sugerencia más respaldada. Se suman las tiendas sin zona y sin historial.' },
  { id: '7', t: 'Baja rotación y destinos', d: 'Productos que una tienda vende a menos de la mitad del ritmo de su grupo y a qué tiendas de su territorio conviene moverlos.' },
  { id: 'final', t: 'Escribir la red', d: 'Se guarda la red nueva en data/datos.js.' },
  { id: 'acc', t: 'Modelo nuevo y los 3 accuracies', d: 'Se entrena el modelo de gradient boosting con dos cortes de validación y se mide en las últimas semanas de los datos: todo el catálogo, productos que aún no vende y nuevos de verdad. Toma unos minutos.' },
  { id: 'sitio', t: 'Ganancias, hallazgos y datos del sitio', d: 'Se calcula la ganancia esperada de cada cambio sugerido, los hallazgos de ventas y se escriben data/accuracy.js, data/ganancias.js y data/manifest.json.' },
];
const N_RED = ETAPAS.findIndex(e => e.id === 'final');
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const fmtInt = v => Number(v).toLocaleString('es-MX');
const capital = s => s ? s.charAt(0) + s.slice(1).toLowerCase() : s;
const api = (ruta, cuerpo) => fetch('api/' + ruta, cuerpo === undefined ? { cache: 'no-store' } :
  { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) }).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); });

const btn = $('#btn-recalcular'), wrap = $('.red-wrap'), panel = $('#panel');
if (!btn || !wrap || !panel) return;

/* ---------------- elementos ---------------- */
const lienzo = document.createElement('canvas'); lienzo.className = 'rc-lienzo'; lienzo.hidden = true; wrap.appendChild(lienzo);
const cinta = document.createElement('div'); cinta.className = 'rc-cinta'; cinta.hidden = true; wrap.appendChild(cinta);
const proc = document.createElement('div'); proc.className = 'rc-proceso'; proc.hidden = true; panel.appendChild(proc);
const ctx = lienzo.getContext('2d');

let servidor = false, defecto = '', sondeo = null, modo = 'normal';
// Indicador global (encabezado): avance del cálculo visible desde cualquier pestaña
const chipG = document.createElement('button'); chipG.type = 'button'; chipG.className = 'rc-global'; chipG.hidden = true;
btn.insertAdjacentElement('beforebegin', chipG);
let alTerminar = null;
chipG.onclick = () => { if (alTerminar) return alTerminar(); entrar(); };
const viendoProceso = () => $('#tab-red').classList.contains('active') && !proc.hidden;
function entrar(irRed = true) {
  if (irRed) $('.tabs button[data-tab="red"]')?.click();
  panel.classList.add('rc-on'); proc.hidden = false; btn.classList.add('en-uso');
  if (modo === 'corriendo') { wrap.classList.add('rc-on'); lienzo.hidden = false; cinta.hidden = false; medir(); }
}
function salir() {
  if (modo !== 'corriendo') { clearInterval(sondeo); sondeo = null; modo = 'normal'; chipG.hidden = true; }
  anim.activo = false;
  panel.classList.remove('rc-on'); wrap.classList.remove('rc-on'); proc.hidden = true; lienzo.hidden = true; cinta.hidden = true;
  btn.classList.remove('en-uso');
}

/* =====================================================================
   RED ANIMADA (mismo acomodo que app.js: un círculo por zona, 3 por fila)
   ===================================================================== */
const PASO = 4.4, NCOL = 3, GAP_X = 120, GAP_Y = 150, GOLD = Math.PI * (3 - Math.sqrt(5));
const ORD_TAM = { 'Extra Grande': 0, 'Grande': 1, 'Mediano': 2, 'Pequeño': 3, 'Micro': 4 };
const OTRAS = 'OTRAS CATEGORÍAS', SIN_HIST = 'SIN HISTORIAL';
const DUR = 1500, ESCALON = 450, PAUSA = 650;          // ms: transición, escalonado entre tiendas y pausa entre etapas
const nodos = new Map();                              // id -> nodo con estado actual y destino
let hubs = new Map(), hubsDe = new Map(), paneles = [], lineas = { tenues: [], fuertes: [], flechas: [] }, lineasViejas = null;
let subt = {}, cola = [], ultimaPedida = 0, actual = null, inicioAnim = 0, finAnim = 0, leyenda = [];
const vista = { s: 1, tx: 0, ty: 0 }, vistaDe = { s: 1, tx: 0, ty: 0 }, vistaA = { s: 1, tx: 0, ty: 0 };
const anim = { activo: false };
let PAL = {};
const leerPaleta = () => { PAL = Object.fromEntries(['--ink', '--ink-2', '--grid', '--surface', '--bad', '--m-basket', '--accent'].map(n => [n, css(n)])); };
leerPaleta();
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { leerPaleta(); arrancar(); });
let W = 0, H = 0, DPR = 1;

const suave = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;   // easeInOutCubic
const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return ((h >>> 0) % 1000) / 1000; };
const lienzoColor = document.createElement('canvas').getContext('2d');
function rgb(color) {
  lienzoColor.fillStyle = '#000'; lienzoColor.fillStyle = color; const c = lienzoColor.fillStyle;
  if (c.startsWith('#')) return [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
  const m = c.match(/[\d.]+/g); return m ? m.slice(0, 3).map(Number) : [150, 150, 150];
}

function acomodo(snap) {
  // paneles y su radio según cuántas tiendas tiene cada uno (igual que el sitio)
  const n = new Map();
  snap.p.forEach(p => { const k = p || 'Sin zona'; n.set(k, (n.get(k) || 0) + 1); });
  const zonas = [...n.keys()].filter(p => p !== 'Sin zona' && p !== 'Sin historial').sort((a, b) => a.localeCompare(b, 'es'));
  paneles = [...zonas, 'Sin zona', 'Sin historial'].filter(p => n.has(p));
  const radio = p => PASO * Math.sqrt(n.get(p)) * 1.3 + 24;
  const filas = []; for (let i = 0; i < paneles.length; i += NCOL) filas.push(paneles.slice(i, i + NCOL));
  const anchoCol = [...Array(NCOL)].map((_, j) => Math.max(...filas.map(f => f[j] ? radio(f[j]) : 0)));
  const altoFila = filas.map(f => Math.max(...f.map(radio)));
  const nuevos = new Map(); let y = 0;
  filas.forEach((f, i) => {
    y += altoFila[i]; let x = 0;
    f.forEach((p, j) => { x += anchoCol[j]; nuevos.set(p, { x, y, R: radio(p), n: n.get(p) }); x += anchoCol[j] + GAP_X; });
    y += altoFila[i] + GAP_Y;
  });
  // posición destino de cada tienda
  const destino = new Array(snap.ids.length), sinPos = new Map();
  snap.ids.forEach((id, i) => {
    const p = snap.p[i] || 'Sin zona', h = nuevos.get(p);
    if (snap.x[i] !== null && snap.x[i] !== undefined) destino[i] = [h.x + snap.x[i] * (h.R - 14), h.y + snap.y[i] * (h.R - 14), p];
    else { if (!sinPos.has(p)) sinPos.set(p, []); sinPos.get(p).push(i); }
  });
  sinPos.forEach((lista, p) => {      // girasol: al centro las tiendas más grandes
    const h = nuevos.get(p), Rin = h.R - 14;
    lista.sort((a, b) => (ORD_TAM[snap.t[a]] ?? 9) - (ORD_TAM[snap.t[b]] ?? 9) || snap.ids[a].localeCompare(snap.ids[b]));
    const paso = Math.min(PASO, Rin / Math.sqrt(lista.length + 6));
    lista.forEach((i, k) => { const rr = paso * Math.sqrt(k + 6), a = k * GOLD; destino[i] = [h.x + rr * Math.cos(a), h.y + rr * Math.sin(a), p]; });
  });
  return { nuevos, destino };
}

function colores(snap) {
  const cuenta = new Map();
  snap.c.forEach(c => { if (c && c !== OTRAS && c !== SIN_HIST) cuenta.set(c, (cuenta.get(c) || 0) + 1); });
  const top = [...cuenta.keys()].sort((a, b) => cuenta.get(b) - cuenta.get(a)).slice(0, 3);
  const mapa = new Map(top.map((c, i) => [c, rgb(css('--g' + i))]));
  const gS = rgb(css('--gS')), gS2 = rgb(css('--gS2')), neutro = rgb(css('--ink-2'));
  leyenda = top.map((c, i) => [capital(c), css('--g' + i)]);
  if (snap.c.some(c => c && !mapa.has(c) && c !== SIN_HIST)) leyenda.push(['Otras', css('--gS')]);
  if (snap.c.includes(SIN_HIST)) leyenda.push(['Sin historial', css('--gS2')]);
  return c => !c ? neutro : c === SIN_HIST ? gS2 : mapa.get(c) || gS;
}

function encuadre(destinoPts) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const mete = (x, y) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
  destinoPts.forEach(p => p && mete(p[0], p[1]));
  hubs.forEach(h => { mete(h.x - h.R, h.y - h.R - 54); mete(h.x + h.R, h.y + h.R); });
  const top = 64, pad = 30, Hu = Math.max(H - top - 20, 120);
  const s = Math.min((W - pad * 2) / Math.max(x1 - x0, 1), (Hu - pad * 2) / Math.max(y1 - y0, 1));
  const ss = Math.min(Math.max(s, 0.15), 6);
  return { s: ss, tx: W / 2 - ss * (x0 + x1) / 2, ty: top + Hu / 2 - ss * (y0 + y1) / 2 };
}

// Valores actuales (interpolados) de un nodo en el instante `ahora`.
function valor(nd, ahora) {
  const t = suave(Math.min(Math.max((ahora - inicioAnim - nd.retraso) / DUR, 0), 1));
  const L = (a, b) => a + (b - a) * t;
  return { x: L(nd.de.x, nd.a.x), y: L(nd.de.y, nd.a.y), r: L(nd.de.r, nd.a.r), g: L(nd.de.g, nd.a.g), b: L(nd.de.b, nd.a.b),
           s: L(nd.de.s, nd.a.s), al: L(nd.de.al, nd.a.al) };
}

function aplicar(snap) {
  const ahora = performance.now();
  // congelar el estado actual como punto de partida
  nodos.forEach(nd => { nd.de = valor(nd, ahora); nd.retraso = 0; });
  hubsDe = new Map([...hubs].map(([p, h]) => [p, { ...h }]));
  Object.assign(vistaDe, vista);
  const { nuevos, destino } = acomodo(snap), color = colores(snap);
  hubs = nuevos;
  const vistos = new Set();
  // escalonado: cada tienda arranca un poco después según su posición (barrido suave de izquierda a derecha)
  let xmin = Infinity, xmax = -Infinity; destino.forEach(d => { xmin = Math.min(xmin, d[0]); xmax = Math.max(xmax, d[0]); });
  snap.ids.forEach((id, i) => {
    const [x, y, p] = destino[i], [r, g, b] = color(snap.c[i]), h = nuevos.get(p);
    let nd = nodos.get(id);
    if (!nd) {   // tienda nueva: sale del centro de su zona
      const a0 = hash(id) * 6.283, r0 = 6 + 10 * hash(id + 'r');
      nd = { de: { x: h.x + r0 * Math.cos(a0), y: h.y + r0 * Math.sin(a0), r, g, b, s: 0.2, al: 0 } }; nodos.set(id, nd);
    }
    nd.a = { x, y, r, g, b, s: snap.s[i] ?? 1, al: 1 }; nd.p = p; vistos.add(id);
    nd.retraso = ESCALON * (0.6 * (x - xmin) / Math.max(xmax - xmin, 1) + 0.4 * hash(id));
  });
  nodos.forEach((nd, id) => { if (!vistos.has(id)) { nd.a = { ...nd.de, al: 0, s: 0.2 }; nd.retraso = 0; } });
  const ref = snap.ids.map(id => nodos.get(id));
  lineasViejas = lineas;
  lineas = { tenues: snap.lineas.map(([a, b]) => [ref[a], ref[b]]), fuertes: snap.fuertes.map(([a, b]) => [ref[a], ref[b]]),
             flechas: snap.flechas.map(([a, b]) => [ref[a], ref[b]]) };
  subt = snap.subt || {};
  Object.assign(vistaA, encuadre(destino));
  inicioAnim = ahora; finAnim = ahora + DUR + ESCALON;
  actual = snap;
  pintarCinta(snap);
  arrancar();
}

let temporizador = null;
function siguiente() {
  // si el notebook va adelantado, la pausa entre etapas se acorta para alcanzarlo
  if (!cola.length || temporizador) return;
  const falta = finAnim + (cola.length > 1 ? 120 : PAUSA) - performance.now();
  if (falta <= 0) { aplicar(cola.shift()); return; }
  temporizador = setTimeout(() => { temporizador = null; if (cola.length) aplicar(cola.shift()); }, falta);
}

// Solo se redibuja mientras algo se mueve: en reposo el lienzo no gasta CPU (el notebook corre a la par).
function arrancar() { siguiente(); if (!anim.activo) { anim.activo = true; requestAnimationFrame(cuadro); } }
function cuadro(ahora) {
  dibujar(ahora);
  if (ahora < finAnim + 50) requestAnimationFrame(cuadro);
  else { anim.activo = false; siguiente(); }
}

function dibujar(ahora) {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.clearRect(0, 0, W, H);
  const tG = suave(Math.min(Math.max((ahora - inicioAnim) / (DUR + ESCALON), 0), 1));
  vista.s = vistaDe.s + (vistaA.s - vistaDe.s) * tG; vista.tx = vistaDe.tx + (vistaA.tx - vistaDe.tx) * tG; vista.ty = vistaDe.ty + (vistaA.ty - vistaDe.ty) * tG;
  const P = (x, y) => [x * vista.s + vista.tx, y * vista.s + vista.ty];
  const ink = PAL['--ink'], ink2 = PAL['--ink-2'], grid = PAL['--grid'], surface = PAL['--surface'];
  const hubAhora = p => { const a = hubs.get(p), d = hubsDe.get(p) || a; return { x: d.x + (a.x - d.x) * tG, y: d.y + (a.y - d.y) * tG, R: d.R + (a.R - d.R) * tG, n: a.n }; };
  // contorno de cada zona
  paneles.forEach(p => {
    const h = hubAhora(p), [x, y] = P(h.x, h.y);
    ctx.beginPath(); ctx.arc(x, y, h.R * vista.s, 0, 7);
    ctx.strokeStyle = grid; ctx.lineWidth = 1; ctx.globalAlpha = 1; ctx.stroke();
  });
  // valores actuales de todos los nodos
  const val = new Map(); nodos.forEach(nd => val.set(nd, valor(nd, ahora)));
  const linea = (lista, color, ancho, alfa) => {
    if (!lista.length || alfa <= 0.01) return;
    ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = ancho; ctx.globalAlpha = alfa; ctx.beginPath();
    for (const [a, b] of lista) { const va = val.get(a), vb = val.get(b); if (!va || !vb) continue; const [x1, y1] = P(va.x, va.y), [x2, y2] = P(vb.x, vb.y); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); }
    ctx.stroke(); ctx.restore();
  };
  const entra = Math.min(Math.max((ahora - inicioAnim - DUR * 0.45) / (DUR * 0.8), 0), 1), sale = 1 - Math.min((ahora - inicioAnim) / (DUR * 0.4), 1);
  if (lineasViejas) { linea(lineasViejas.tenues, ink2, 0.6, 0.22 * sale); linea(lineasViejas.fuertes, PAL['--bad'], 1.2, 0.8 * sale); linea(lineasViejas.flechas, PAL['--m-basket'], 1.3, 0.75 * sale); }
  linea(lineas.tenues, ink2, 0.6, 0.22 * entra);
  linea(lineas.fuertes, PAL['--bad'], 1.2, 0.8 * entra);
  linea(lineas.flechas, PAL['--m-basket'], 1.3, 0.75 * entra);
  // tiendas: agrupadas por color y transparencia (pocas llamadas de pintura por cuadro)
  const r0 = Math.max(1.6, Math.min(1.6 * vista.s, 6.5)), lotes = new Map();
  val.forEach(v => {
    if (v.al <= 0.02) return;
    const k = ((v.r >> 2) << 16 | (v.g >> 2) << 8 | (v.b >> 2)) * 16 + Math.round(v.al * 10);
    let l = lotes.get(k); if (!l) lotes.set(k, l = { c: `rgb(${(v.r >> 2) << 2},${(v.g >> 2) << 2},${(v.b >> 2) << 2})`, a: Math.round(v.al * 10) / 10, p: [] });
    l.p.push(v);
  });
  lotes.forEach(l => {
    ctx.globalAlpha = l.a; ctx.fillStyle = l.c; ctx.beginPath();
    for (const v of l.p) { const [x, y] = P(v.x, v.y), rr = Math.max(r0 * v.s, 0.6); ctx.moveTo(x + rr, y); ctx.arc(x, y, rr, 0, 7); }
    ctx.fill();
  });
  ctx.globalAlpha = 1;
  // destinos de baja rotación: anillo
  if (lineas.flechas.length && entra > 0) {
    ctx.save(); ctx.strokeStyle = PAL['--m-basket']; ctx.globalAlpha = 0.9 * entra; ctx.lineWidth = 1.3;
    const vistos = new Set();
    for (const [, b] of lineas.flechas) { if (vistos.has(b)) continue; vistos.add(b); const v = val.get(b); const [x, y] = P(v.x, v.y); ctx.beginPath(); ctx.arc(x, y, r0 * v.s + 2.5, 0, 7); ctx.stroke(); }
    ctx.restore();
  }
  // etiqueta de cada zona
  paneles.forEach(p => {
    const h = hubAhora(p), [x, y] = P(h.x, h.y - h.R - 30);
    const l1 = p === 'Sin historial' ? 'Sin historial de ventas' : capital(p);
    const l2 = `${fmtInt(h.n)} tiendas` + (subt[p] ? ` · ${subt[p]}` : p === 'Sin historial' ? ' · por popularidad' : '');
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.font = '600 14px system-ui, sans-serif'; const w1 = ctx.measureText(l1).width;
    ctx.font = '11.5px system-ui, sans-serif'; const w = Math.max(w1, ctx.measureText(l2).width) + 18;
    ctx.globalAlpha = 0.92; ctx.fillStyle = surface; ctx.beginPath(); ctx.roundRect(x - w / 2, y - 18, w, 40, 7); ctx.fill(); ctx.globalAlpha = 1;
    ctx.strokeStyle = grid; ctx.lineWidth = 1; ctx.stroke();
    ctx.font = '600 14px system-ui, sans-serif'; ctx.fillStyle = ink; ctx.fillText(l1, x, y);
    ctx.font = '11.5px system-ui, sans-serif'; ctx.fillStyle = ink2; ctx.fillText(l2, x, y + 15);
  });
}

function medir() {
  const r = wrap.getBoundingClientRect(); if (!r.width) return;
  DPR = window.devicePixelRatio || 1; W = r.width; H = r.height;
  lienzo.width = Math.round(W * DPR); lienzo.height = Math.round(H * DPR);
  if (actual) { const { destino } = acomodo(actual); Object.assign(vistaA, encuadre(destino)); if (performance.now() > finAnim) Object.assign(vista, vistaA), Object.assign(vistaDe, vistaA); }
  arrancar();
}
new ResizeObserver(() => { if (!lienzo.hidden) medir(); }).observe(wrap);

function pintarCinta(snap) {
  const i = ETAPAS.findIndex(e => e.id === String(snap.etapa));
  cinta.innerHTML = `<div class="rc-pastilla"><span class="rc-giro"></span><b>${i >= 0 ? (snap.etapa === 'final' ? 'Red lista' : `Etapa ${snap.etapa} de ${N_RED}`) : ''}</b> · ${esc(snap.titulo)}</div>` +
    (leyenda.length ? `<div class="rc-leyenda">${leyenda.map(([n, c]) => `<span><i style="background:${c}"></i>${esc(n)}</span>`).join('')}</div>` : '');
}

/* =====================================================================
   PANEL DERECHO
   ===================================================================== */
function sinServidor() {
  modo = 'form'; entrar();
  proc.innerHTML = `<div class="rc-cab"><h2>Recalcular el sitio</h2><button class="link" data-x>Cerrar</button></div>
    <p>Para recalcular desde aquí, el sitio debe abrirse con su servidor local (abierto con doble clic no puede ejecutar Python).</p>
    <p>En una terminal, dentro de la carpeta <b>Sugerencias</b>:</p><pre class="rc-cmd">python servidor_red.py</pre>
    <p class="muted">Se abre el sitio en http://127.0.0.1:8765 con el botón activo. También puedes correr <b>Recalcular_red.ipynb</b> directamente.</p>`;
  proc.querySelector('[data-x]').onclick = salir;
}

function formulario(msg) {
  modo = 'form'; entrar();
  proc.innerHTML = `<div class="rc-cab"><h2>Recalcular el sitio</h2><button class="link" data-x>Cerrar</button></div>
    <p class="muted">Se calcula todo con la carpeta elegida: la red (<b>Recalcular_red.ipynb</b>), el modelo y los accuracies (<b>experimento_accuracy.py</b>) y las ganancias y hallazgos (<b>exportar_sitio.py</b>). Verás cómo se arma la red aquí al lado y cada paso en este panel.</p>
    <label class="rc-campo"><span>Carpeta con los parquet de Silver</span>
      <input id="rc-carpeta" type="text" placeholder="${esc(defecto)}" autocomplete="off" spellcheck="false"></label>
    <div class="rc-fila"><button class="rc-sec" id="rc-elegir">Elegir carpeta…</button><button class="link" id="rc-defecto">Usar la de siempre</button></div>
    <p id="rc-msg" class="rc-msg">${esc(msg || `Vacío = la carpeta actual (${defecto}).`)}</p>
    <button class="rc-prim rc-ancho" id="rc-ir">↻ Recalcular todo</button>
`;
  proc.querySelector('[data-x]').onclick = salir;
  const inp = $('#rc-carpeta', proc), msgEl = $('#rc-msg', proc);
  const pinta = r => { msgEl.textContent = r.mensaje + (r.silver ? ` · ${r.silver}` : ''); msgEl.className = 'rc-msg ' + (r.ok ? 'ok' : 'mal'); };
  inp.value = localStorage.getItem('rc-carpeta') || '';
  inp.onchange = () => api('revisar', { carpeta: inp.value.trim() }).then(pinta).catch(() => {});
  $('#rc-defecto', proc).onclick = () => { inp.value = ''; inp.onchange(); };
  $('#rc-elegir', proc).onclick = async e => {
    e.target.disabled = true; msgEl.textContent = 'Se abrió una ventana para elegir la carpeta (puede quedar detrás del navegador)…'; msgEl.className = 'rc-msg';
    try { const r = await api('elegir', { carpeta: inp.value.trim() }); if (r.carpeta) inp.value = r.carpeta; pinta(r); }
    catch { msgEl.textContent = 'No se pudo abrir la ventana; escribe la ruta.'; }
    e.target.disabled = false;
  };
  $('#rc-ir', proc).onclick = async e => {
    e.target.disabled = true;
    const carpeta = inp.value.trim(); localStorage.setItem('rc-carpeta', carpeta);
    try {
      const r = await api('recalcular', { carpeta });
      if (!r.ok) { pinta(r); e.target.disabled = false; return; }
      empezar();
    } catch { msgEl.textContent = 'Se perdió la conexión con el servidor.'; e.target.disabled = false; }
  };
  if (inp.value) inp.onchange();
}

const vistoEn = {};          // segundo en que se vio empezar cada etapa (para mostrar su duración)
let ultimaEtapa = null;
function empezar(retomar = false) {
  modo = 'corriendo'; entrar(!retomar); alTerminar = null;
  wrap.classList.add('rc-on'); lienzo.hidden = false; cinta.hidden = false;
  if (!retomar) { nodos.clear(); hubs = new Map(); paneles = []; lineas = { tenues: [], fuertes: [], flechas: [] }; lineasViejas = null; cola = []; ultimaPedida = 0; actual = null; }
  Object.keys(vistoEn).forEach(k => delete vistoEn[k]); ultimaEtapa = null;
  cinta.innerHTML = '<div class="rc-pastilla"><span class="rc-giro"></span><b>Arrancando el notebook…</b></div>';
  proc.innerHTML = `<div class="rc-cab"><h2>Calculando el sitio</h2><span class="rc-chip" id="rc-chip">En curso</span></div>
    <dl class="rc-info" id="rc-info"><dt>Datos</dt><dd class="muted">leyendo…</dd></dl>
    <div class="rc-barra"><i id="rc-barra"></i></div>
    <ol class="rc-pasos" id="rc-pasos">${ETAPAS.map((e, i) => `<li data-e="${e.id}"><span class="rc-num">${i + 1}</span><div class="rc-paso"><div class="rc-titulo"><b>${esc(e.t)}</b><span class="rc-dur"></span></div>
      <p class="rc-desc">${esc(e.d)}</p><p class="rc-dato"></p></div></li>`).join('')}</ol>
    <div class="rc-pie"><span id="rc-tiempo" class="muted">0 s</span><span><button class="link" id="rc-ocultar">Seguir navegando</button> <button class="rc-sec" id="rc-cancelar">Cancelar</button></span></div>`;
  $('#rc-ocultar', proc).onclick = () => { salir(); $('.tabs button[data-tab="inicio"]')?.click(); };
  $('#rc-cancelar', proc).onclick = e => { e.target.disabled = true; e.target.textContent = 'Cancelando…'; api('cancelar', {}).catch(() => {}); };
  medir();
  clearInterval(sondeo); sondeo = setInterval(sondear, 500); sondear(retomar);
}

let pidiendo = false;
async function sondear(soloUltima = false) {
  if (pidiendo) return; pidiendo = true;
  try {
    const e = await api('estado');
    // instantáneas nuevas de la red, en orden (al retomar tras recargar la página, solo la última)
    if (e.red && e.red > ultimaPedida) {
      const desde = soloUltima === true ? e.red : ultimaPedida + 1;
      for (let v = desde; v <= e.red; v++) { try { cola.push(await api('red?v=' + v)); } catch { } }
      ultimaPedida = e.red; arrancar();
    }
    pintarProceso(e);
  } catch { } finally { pidiendo = false; }
}

function pintarProceso(e) {
  const info = e.info || {};
  if (info.carpeta) $('#rc-info', proc).innerHTML =
    `<dt>Datos</dt><dd title="${esc(info.carpeta)}">${esc(info.carpeta)}</dd>` +
    (info.entrenamiento ? `<dt>Entrenamiento</dt><dd>${esc(info.entrenamiento[0])} → ${esc(info.entrenamiento[1])}</dd>` : '') +
    `<dt>Prueba</dt><dd>${info.prueba ? `${esc(info.prueba[0])} → ${esc(info.prueba[1])}` : 'sin semanas de prueba'}</dd>` +
    `<dt>Sell-in</dt><dd>${info.sellin ? 'sí, se verifica' : 'no encontrado'}</dd>`;
  const id = e.etapa === undefined || e.etapa === null ? null : String(e.etapa);
  if (id && id !== ultimaEtapa) { vistoEn[id] = e.t ?? e.segundos ?? 0; ultimaEtapa = id; }
  const pos = id ? ETAPAS.findIndex(x => x.id === id) : -1, listo = e.estado === 'listo';
  ETAPAS.forEach((et, i) => {
    const li = proc.querySelector(`li[data-e="${et.id}"]`); if (!li) return;
    const hecha = listo || i < pos, enCurso = !listo && i === pos;
    li.className = hecha ? 'hecha' : enCurso ? 'actual' : '';
    if (hecha && vistoEn[et.id] !== undefined) {
      const sig = ETAPAS.slice(i + 1).map(x => vistoEn[x.id]).find(v => v !== undefined) ?? e.t ?? e.segundos;
      li.querySelector('.rc-dur').textContent = sig !== undefined ? `${Math.max(sig - vistoEn[et.id], 0.1).toFixed(1)} s` : '';
    }
  });
  if (id && pos >= 0 && e.nota) { const d = proc.querySelector(`li[data-e="${id}"] .rc-dato`); if (d) d.textContent = e.nota; }
  const avance = listo ? 100 : pos < 0 ? 3 : Math.round(100 * (pos + (e.titulo && !e.titulo.endsWith('…') ? 1 : 0.5)) / ETAPAS.length);
  $('#rc-barra', proc).style.width = avance + '%';
  chipG.hidden = false; chipG.className = 'rc-global';
  chipG.innerHTML = `<span class="rc-giro"></span> Calculando · ${avance}% <span class="muted">· ${esc(pos >= 0 ? ETAPAS[pos].t : 'arrancando')}</span>`;
  chipG.title = 'Ver el proceso';
  $('#rc-tiempo', proc).textContent = `${Math.round(e.segundos ?? 0)} s`;
  if (e.estado === 'corriendo' || e.estado === 'cancelando') return;
  clearInterval(sondeo); sondeo = null;
  const chip = $('#rc-chip', proc), pie = $('.rc-pie', proc);
  if (listo) {
    chip.textContent = 'Listo'; chip.className = 'rc-chip ok';
    modo = 'fin';
    if (viendoProceso()) {
      pie.innerHTML = `<span class="rc-ok"><b>Sitio recalculado en ${Math.round(e.segundos)} s.</b> Cargando los datos nuevos…</span>`;
      // se espera a que termine la última animación y se recarga el sitio con los datos nuevos
      const espera = () => { if (cola.length || performance.now() < finAnim + 900) return setTimeout(espera, 200); location.reload(); };
      espera();
    } else {   // el usuario está en otra pestaña: no se le interrumpe, se ofrece cargar
      pie.innerHTML = `<span class="rc-ok"><b>Sitio recalculado en ${Math.round(e.segundos)} s.</b></span><button class="rc-prim" id="rc-cargar">Cargar datos nuevos</button>`;
      $('#rc-cargar', proc).onclick = () => location.reload();
      chipG.hidden = false; chipG.className = 'rc-global ok'; chipG.innerHTML = '✓ Datos nuevos listos · <b>Cargar</b>'; chipG.title = 'Recarga el sitio con los datos nuevos';
      alTerminar = () => location.reload();
    }
  } else {
    modo = 'fin';
    chipG.hidden = false; chipG.className = 'rc-global mal'; chipG.textContent = e.estado === 'cancelado' ? 'Cálculo cancelado' : 'El cálculo falló · ver detalle';
    alTerminar = null;
    chip.textContent = e.estado === 'cancelado' ? 'Cancelado' : 'Error'; chip.className = 'rc-chip mal';
    pie.innerHTML = `<span>${e.estado === 'cancelado' ? 'Recálculo cancelado. El sitio no cambió.' : `<b class="rc-mal">Error:</b> ${esc(e.error)}<br>El sitio no cambió.`}</span>
      <button class="rc-sec" id="rc-volver">Volver a la red</button>`;
    $('#rc-volver', proc).onclick = () => { modo = 'normal'; salir(); chipG.hidden = true; };
    cinta.innerHTML = `<div class="rc-pastilla mal"><b>${e.estado === 'cancelado' ? 'Cancelado' : 'Error'}</b> · ${e.paso ? 'parte del sitio pudo actualizarse; vuelve a calcular' : 'el sitio no cambió'}</div>`;
  }
}

/* ---------------- arranque ---------------- */
btn.onclick = () => {
  if (modo === 'corriendo' || modo === 'fin') { entrar(); return; }
  if (modo === 'form' && viendoProceso()) { salir(); return; }
  if (!servidor) sinServidor(); else formulario();
};
api('estado').then(e => {
  servidor = true; defecto = e.defecto || ''; btn.classList.add('activo');
  if (e.estado === 'corriendo' || e.estado === 'cancelando') { empezar(true); salir(); }   // se recargó a media corrida: avance en el encabezado
  else if (e.faltan && e.faltan.length) { chipG.hidden = false; chipG.className = 'rc-global mal'; chipG.textContent = 'Faltan datos · presiona Recalcular'; alTerminar = () => btn.click(); }
  else if (e.al_dia === false) { chipG.hidden = false; chipG.className = 'rc-global'; chipG.textContent = 'Los datos cambiaron · Recalcular'; alTerminar = () => btn.click(); }
}).catch(() => { btn.title = 'Abre el sitio con «python servidor_red.py» para recalcular'; });
})();
