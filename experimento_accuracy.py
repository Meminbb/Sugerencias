"""Experimento para subir el accuracy (Precision@3) de las sugerencias.

Fase A: el modelo sugiere productos SIN importar si la tienda ya los tiene (todo el catálogo candidato de su zona).
        Se mide Precision@3 contra lo que la tienda vendió en la ventana de prueba.
Fase B: con lo aprendido en A, se sugieren SOLO productos que la tienda aún no vende (la métrica del notebook).

Las fechas salen de los datos (misma regla que Recalcular_red.ipynb): las últimas 4 semanas completas son la prueba,
las 8 anteriores el entrenamiento; la validación interna usa dos cortes previos (corte − 4 y corte − 2 semanas, 2 semanas
de etiqueta cada uno). Las decisiones se toman con la validación; la prueba solo se mira al final con el modelo reentrenado.
Uso:  python experimento_accuracy.py [--datos CARPETA] [--salida CARPETA]
      (por defecto ../silver; escribe ejecuciones/accuracy_<fecha>/ e imprime la ruta en la última línea)
"""
import argparse
from datetime import timedelta
from pathlib import Path
from datetime import datetime
import json, time
import duckdb, numpy as np, pandas as pd
from sklearn.ensemble import HistGradientBoostingClassifier

T0 = time.time()
def log(*a): print(f'{time.time()-T0:7.1f}s', *a, flush=True)

NB = Path(__file__).resolve().parent
ap = argparse.ArgumentParser(); ap.add_argument('--datos', default=str(NB.parent / 'silver')); ap.add_argument('--salida', default=None)
ARGS = ap.parse_args()
_c = Path(ARGS.datos).resolve(); SILVER = next((x for x in [_c, _c / 'silver'] if (x / 'tiendas.parquet').exists()), None)
assert SILVER is not None, f'No encontré tiendas.parquet en {_c}'
OUT = Path(ARGS.salida) if ARGS.salida else NB / 'ejecuciones' / ('accuracy_' + datetime.now().strftime('%Y%m%d_%H%M%S'))
OUT.mkdir(parents=True, exist_ok=True)
HAY_SI = (SILVER / 'sellin_semanal.parquet').exists()

con = duckdb.connect()
con.execute("SET threads=4; SET memory_limit='4GB'")
for a, n in [('so', 'sellout_semanal'), ('dim', 'tiendas'), ('prod', 'productos_sellout')] + ([('si', 'sellin_semanal')] if HAY_SI else []):
    con.execute(f"CREATE VIEW {a} AS SELECT * FROM read_parquet('{(SILVER/(n+'.parquet')).as_posix().replace(chr(39), chr(39)*2)}')")
con.execute("CREATE TABLE cat AS SELECT sku_id,is_ac,coalesce(nullif(trim(category),''),'[Sin dato]') category FROM prod")
# Sell-in por tienda (customer_id = tiendas.ac_id), solo Arca, positivo
if HAY_SI:
    con.execute("""CREATE TABLE si_st AS SELECT DISTINCT d.store_id, CAST(s.sku_id AS VARCHAR) sku_id, s.year_week
      FROM si s JOIN dim d ON s.customer_id=d.ac_id WHERE s.dup_rank=1 AND s.total_bottles>0 AND s.sku_id IS NOT NULL""")
else:   # sin sell-in: tabla vacía (las variables de sell-in quedan en cero)
    con.execute("CREATE TABLE si_st (store_id VARCHAR, sku_id VARCHAR, year_week DATE)")
con.execute("""CREATE TABLE so_ac AS SELECT DISTINCT s.store_id,s.sku_id,s.year_week FROM so s JOIN cat c USING(sku_id)
  WHERE s.dup_rank=1 AND s.total_volume>0 AND c.is_ac AND s.store_id IS NOT NULL""")
log('tablas base listas')

# ---------------------------------------------------------------- calendario desde los datos (regla de Recalcular_red.ipynb)
sem = con.execute("SELECT year_week w,count(DISTINCT store_id) n FROM so WHERE store_id IS NOT NULL AND year_week IS NOT NULL GROUP BY 1 ORDER BY 1").df()
sem['w'] = pd.to_datetime(sem.w); completas = sem.copy()
while len(completas) > 9 and completas.n.iloc[-1] < 0.95 * completas.n.iloc[-9:-1].median(): completas = completas.iloc[:-1]   # última semana a medias
assert len(completas) >= 16, f'Se necesitan al menos 16 semanas completas; hay {len(completas)}.'
_d = lambda t: t.date().isoformat()
_C = completas.w.iloc[-1] - timedelta(weeks=4)
CORTE = _d(_C)
WIN0 = _d(_C - timedelta(weeks=7))            # inicio de la ventana de entrenamiento (8 semanas)
HIST0 = _d(sem.w.min())                       # primer dato disponible: historia larga (antes de la ventana)
TEST = (_d(_C + timedelta(weeks=1)), _d(_C + timedelta(weeks=4)))
NSEM_WIN = 8
log(f'calendario: historia {HIST0} · entrenamiento {WIN0} → {CORTE} · prueba {TEST[0]} → {TEST[1]} · sell-in: {"sí" if HAY_SI else "no"}')

# ---------------------------------------------------------------- réplica de prepare() del notebook
def prepare(end, min_train, support=3):
    con.execute(f"CREATE OR REPLACE TEMP VIEW past AS SELECT * FROM so WHERE year_week BETWEEN DATE '{WIN0}' AND DATE '{end}'")
    con.execute("CREATE OR REPLACE TEMP TABLE tw AS SELECT store_id,count(DISTINCT year_week) n_weeks FROM past WHERE store_id IS NOT NULL GROUP BY store_id")
    con.execute("CREATE OR REPLACE TEMP TABLE tp AS SELECT DISTINCT store_id,sku_id FROM past WHERE dup_rank=1 AND total_volume>0 AND store_id IS NOT NULL AND sku_id IS NOT NULL")
    con.execute(f"CREATE OR REPLACE TEMP TABLE eligible AS SELECT store_id FROM tw WHERE n_weeks>={min_train}")
    con.execute("""CREATE OR REPLACE TEMP TABLE attr AS SELECT e.store_id,trim(d.size) size,trim(d.zone_d) zone_d
      FROM eligible e JOIN dim d USING(store_id) WHERE nullif(trim(d.size),'') IS NOT NULL
      AND nullif(trim(d.zone_d),'') IS NOT NULL AND lower(trim(d.size))<>'sin tamaño'""")
    con.execute("CREATE OR REPLACE TEMP TABLE gr AS SELECT size,zone_d,count(*) n_group FROM attr GROUP BY ALL HAVING count(*)>=5")
    con.execute("CREATE OR REPLACE TEMP TABLE target AS SELECT a.*,g.n_group FROM attr a JOIN gr g USING(size,zone_d)")
    targets = con.execute('SELECT * FROM target ORDER BY store_id').df()
    skus = con.execute('SELECT DISTINCT p.sku_id FROM tp p JOIN cat c USING(sku_id) WHERE c.is_ac IS TRUE ORDER BY p.sku_id').df().sku_id.to_numpy()
    counts = con.execute("SELECT p.store_id,c.category,count(*) n FROM tp p JOIN target t USING(store_id) JOIN cat c USING(sku_id) GROUP BY p.store_id,c.category").df()
    profiles = counts.pivot(index='store_id', columns='category', values='n').reindex(targets.store_id).fillna(0)
    totals = profiles.sum(axis=1).to_numpy()
    X = profiles.to_numpy(dtype=float) / np.maximum(totals[:, None], 1)
    pairs = con.execute('SELECT p.store_id,p.sku_id FROM tp p JOIN target t USING(store_id) JOIN cat c USING(sku_id) WHERE c.is_ac IS TRUE').df()
    P = np.zeros((len(targets), len(skus)), dtype=bool)
    P[pd.Index(targets.store_id).get_indexer(pairs.store_id), pd.Index(skus).get_indexer(pairs.sku_id)] = True
    glob = con.execute('SELECT p.sku_id,count(*) n FROM tp p JOIN eligible e USING(store_id) JOIN cat c USING(sku_id) WHERE c.is_ac IS TRUE GROUP BY p.sku_id').df()
    gp = glob.set_index('sku_id').n.reindex(skus, fill_value=0).to_numpy(float) / con.execute('SELECT count(*) FROM eligible').fetchall()[0][0]
    zl = targets.zone_d.fillna('sin zona').factorize()[0]
    groups, zpop, cand = [], np.zeros(P.shape), np.zeros(P.shape, bool)
    for g in np.unique(zl):
        ix = np.flatnonzero(zl == g); groups.append(ix); supp = P[ix].sum(axis=0)
        zpop[ix] = supp / len(ix); cand[ix] = (supp >= support)
    return dict(targets=targets, skus=skus, X=X, P=P, gp=gp, group_pop=zpop, zone_ok=cand, candidate=cand & ~P,
                groups=groups, totals=totals, features=profiles.columns.tolist(), end=end, n_weeks_win=None)

# ---------------------------------------------------------------- KNN mejorado (idéntico al notebook)
MEJORA = dict(w_cat=0.3, w_arca=0.7, k=30, peso='coseno')
def idf_de(P): return np.log((1 + len(P)) / (1 + P.sum(axis=0))) + 1
def perfil_mixto(Xcat, P, idf, w_cat, w_arca):
    Xc = np.sqrt(Xcat); Xc = Xc / np.maximum(np.linalg.norm(Xc, axis=1, keepdims=True), 1e-15)
    Xs = P.astype(float) * idf; Xs = Xs / np.maximum(np.linalg.norm(Xs, axis=1, keepdims=True), 1e-15)
    return np.hstack([np.sqrt(w_cat) * Xc, np.sqrt(w_arca) * Xs])
def knn_mejorado(d, cfg=MEJORA, T=None):
    P = d['P']; Z = perfil_mixto(d['X'], P, idf_de(P.astype(float)), cfg['w_cat'], cfg['w_arca'])
    T = P.astype(float) if T is None else T; S = np.zeros(P.shape); simmax = np.zeros(len(P))
    for ix in d['groups']:
        sim = np.clip(Z[ix] @ Z[ix].T, 0, None); np.fill_diagonal(sim, -1); k_ = min(cfg['k'], len(ix) - 1)
        if k_ < 1: S[ix] = d['group_pop'][ix]; continue
        top = np.argpartition(-sim, k_ - 1, axis=1)[:, :k_]
        for loc, i in enumerate(ix):
            nb = top[loc]; w = sim[loc, nb]; m = w > 0; nb, w = nb[m], w[m]
            if not len(nb): S[i] = d['group_pop'][i]; continue
            S[i] = w @ T[ix[nb]] / w.sum(); simmax[i] = w.mean()
    return S, simmax

def basket_scores(d, minsup=25):   # BEST_B del notebook: soporte 25, confianza
    Pf = d['P'].astype(np.float32); C = Pf.T @ Pf; sup = np.diag(C).copy(); N = len(Pf)
    conf = C / np.maximum(sup[:, None], 1); lift = conf / np.maximum(sup[None, :] / N, 1e-12)
    W = np.where((C >= minsup) & (lift > 1), conf, 0).astype(np.float32); np.fill_diagonal(W, 0)
    S = np.zeros(d['P'].shape, np.float32)
    for i in range(N):
        b = np.flatnonzero(d['P'][i])
        if len(b): S[i] = W[b].max(axis=0)
    return S

# ---------------------------------------------------------------- matrices tienda × SKU desde SQL
def mat(d, df, col):
    M = np.zeros(d['P'].shape, np.float32)
    ii = pd.Index(d['targets'].store_id).get_indexer(df.store_id); jj = pd.Index(d['skus']).get_indexer(df.sku_id)
    ok = (ii >= 0) & (jj >= 0); M[ii[ok], jj[ok]] = df[col].to_numpy()[ok]; return M

def wk(date, n): return (pd.Timestamp(date) - pd.Timedelta(days=7 * n)).date()

def features(d):
    end = d['end']; n, m = d['P'].shape
    con.execute('CREATE OR REPLACE TEMP TABLE tg AS SELECT store_id FROM target').fetchall()
    q = lambda sql: con.execute(sql).df()
    F = {}
    # --- propia historia en la ventana (lo que la tienda ya vende)
    so_w = q(f"""SELECT store_id,sku_id,count(*) w,max(year_week) AS last FROM so_ac JOIN tg USING(store_id)
               WHERE year_week BETWEEN DATE '{WIN0}' AND DATE '{end}' GROUP BY ALL""")
    so_w['rec'] = (pd.Timestamp(end) - pd.to_datetime(so_w['last'])).dt.days / 7
    nweeks = (pd.Timestamp(end) - pd.Timestamp(WIN0)).days // 7 + 1
    F['own_weeks'] = mat(d, so_w, 'w') / nweeks
    F['own_recency'] = np.where(d['P'], mat(d, so_w, 'rec'), 99).astype(np.float32)
    # --- historia larga (antes de la ventana): ¿la tienda ya lo vendió en el año?
    so_l = q(f"""SELECT store_id,sku_id,count(*) w,max(year_week) AS last FROM so_ac JOIN tg USING(store_id)
               WHERE year_week BETWEEN DATE '{HIST0}' AND DATE '{WIN0}' - INTERVAL 1 DAY GROUP BY ALL""")
    so_l['rec'] = (pd.Timestamp(WIN0) - pd.to_datetime(so_l['last'])).dt.days / 7
    F['long_weeks'] = mat(d, so_l, 'w') / 40
    has_l = mat(d, so_l, 'w') > 0
    F['long_recency'] = np.where(has_l, mat(d, so_l, 'rec'), 99).astype(np.float32)
    # --- sell-in (la tienda recibió el producto)
    si_w = q(f"""SELECT store_id,sku_id,count(*) w,max(year_week) AS last FROM si_st JOIN tg USING(store_id)
               WHERE year_week BETWEEN DATE '{HIST0}' AND DATE '{end}' GROUP BY ALL""")
    si_w['rec'] = (pd.Timestamp(end) - pd.to_datetime(si_w['last'])).dt.days / 7
    has_si = mat(d, si_w, 'w') > 0
    F['si_weeks'] = mat(d, si_w, 'w') / 48
    F['si_recency'] = np.where(has_si, mat(d, si_w, 'rec'), 99).astype(np.float32)
    # --- colaborativos
    S, simmax = knn_mejorado(d); F['knn'] = (S + 1e-9 * d['group_pop']).astype(np.float32)   # desempate como el notebook
    F['knn_long'] = knn_mejorado(d, T=(d['P'] | has_l).astype(float))[0].astype(np.float32)   # vecinos con historia larga
    F['zone_pop'] = d['group_pop'].astype(np.float32)
    F['glob_pop'] = np.broadcast_to(d['gp'].astype(np.float32), (n, m))
    F['basket'] = basket_scores(d)
    # --- SKU: tendencia de adopción (productos que se están expandiendo)
    sk = q(f"""WITH x AS (SELECT sku_id,store_id,min(year_week) f FROM so_ac WHERE year_week<=DATE '{end}' GROUP BY ALL)
             SELECT sku_id,count(*) FILTER (WHERE f> DATE '{wk(end,2)}') adopt2, count(*) FILTER (WHERE f> DATE '{wk(end,4)}') adopt4,
                    count(*) n_all, min(f) AS first FROM x GROUP BY 1""").set_index('sku_id').reindex(d['skus'])
    sk_recent = q(f"""SELECT sku_id,count(DISTINCT store_id) FILTER (WHERE year_week> DATE '{wk(end,2)}') s2,
                    count(DISTINCT store_id) FILTER (WHERE year_week BETWEEN DATE '{wk(end,6)}' AND DATE '{wk(end,4)}') s_prev
                    FROM so_ac WHERE year_week<=DATE '{end}' GROUP BY 1""").set_index('sku_id').reindex(d['skus'])
    nall = sk.n_all.fillna(0).to_numpy(float) + 1
    rowv = lambda v: np.broadcast_to(np.asarray(v, np.float32), (n, m))
    F['sku_adopt2'] = rowv(sk.adopt2.fillna(0) / nall); F['sku_adopt4'] = rowv(sk.adopt4.fillna(0) / nall)
    F['sku_age_w'] = rowv((pd.Timestamp(end) - pd.to_datetime(sk['first'])).dt.days.fillna(0) / 7)
    F['sku_growth'] = rowv(np.log((sk_recent.s2.fillna(0) + 1) / (sk_recent.s_prev.fillna(0) + 1)))
    # --- tienda
    st = q(f"""WITH x AS (SELECT store_id,sku_id,min(year_week) f FROM so_ac JOIN tg USING(store_id) WHERE year_week<=DATE '{end}' GROUP BY ALL)
             SELECT store_id,count(*) FILTER (WHERE f> DATE '{wk(end,4)}') nov4,count(*) n FROM x GROUP BY 1""").set_index('store_id').reindex(d['targets'].store_id)
    colv = lambda v: np.broadcast_to(np.asarray(v, np.float32)[:, None], (n, m))
    F['store_novelty'] = colv(st.nov4.fillna(0) / (st.n.fillna(0) + 1)); F['store_nsku'] = colv(np.log1p(d['P'].sum(1)))
    F['store_simmax'] = colv(simmax)
    # --- afinidad de categoría: peso de la categoría del SKU en el perfil de la tienda
    cmap = q("SELECT sku_id,category FROM cat").set_index('sku_id').category.reindex(d['skus'])
    ci = pd.Index(d['features']).get_indexer(cmap.to_numpy())
    F['cat_share'] = np.where(ci[None, :] >= 0, d['X'][:, np.maximum(ci, 0)], 0).astype(np.float32)
    pass
    d['has_long'] = has_l; d['has_si'] = has_si
    return F

def labels(d, start, end, min_test):
    ev = con.execute(f"""SELECT store_id FROM so WHERE year_week BETWEEN DATE '{start}' AND DATE '{end}' AND store_id IS NOT NULL
                       GROUP BY 1 HAVING count(DISTINCT year_week)>={min_test}""").df().store_id
    y = con.execute(f"SELECT DISTINCT store_id,sku_id,1 v FROM so_ac WHERE year_week BETWEEN DATE '{start}' AND DATE '{end}'").df()
    return d['targets'].store_id.isin(ev).to_numpy(), mat(d, y, 'v') > 0

# ---------------------------------------------------------------- evaluación top-3
def top3(score, cand):
    key = np.where(cand, score, -np.inf); o = np.argsort(-key, axis=1, kind='stable')[:, :3]
    ok = np.take_along_axis(key, o, 1) > -np.inf; return o, ok
def metric(score, cand, Y, evm, strict=None):
    o, ok = top3(score, cand); hit = np.take_along_axis(Y, o, 1) & ok
    h = hit[evm].sum(1); r = dict(precision3=100 * h.mean() / 3, hitrate3=100 * (h > 0).mean(), aciertos=int(h.sum()),
                                 sku_distintos=int(len(np.unique(o[evm][ok[evm]]))))
    if strict is not None:   # aciertos en productos que la tienda nunca había vendido ni recibido
        hs = (hit & np.take_along_axis(strict, o, 1))[evm].sum(1); r['precision3_estricta'] = 100 * hs.mean() / 3
    return r

FEATS = None
def stack(F, mask, names):
    return np.column_stack([F[k][mask] for k in names]).astype(np.float32)
def fit(Fs, masks, Ys, names, seed=42):
    X = np.vstack([stack(F, mk, names) for F, mk in zip(Fs, masks)]); y = np.concatenate([Y[mk] for Y, mk in zip(Ys, masks)])
    clf = HistGradientBoostingClassifier(learning_rate=0.06, max_iter=400, max_leaf_nodes=63, min_samples_leaf=200,
                                         l2_regularization=1.0, random_state=seed)
    clf.fit(X, y); return clf
def predict(clf, F, mask, names):
    S = np.full(mask.shape, -np.inf); S[mask] = clf.predict_proba(stack(F, mask, names))[:, 1]; return S

# ================================================================= construir los 3 cortes
_w = lambda k: _d(_C + timedelta(weeks=k))
CUTS = [('f1', _w(-4), 4, _w(-3), _w(-2), 2),     # validación 1: 4 semanas de ventana, 2 de etiqueta
        ('f2', _w(-2), 6, _w(-1), _w(0), 2),      # validación 2: 6 semanas de ventana, 2 de etiqueta
        ('dic', CORTE, 7, TEST[0], TEST[1], 3)]   # prueba final: 8 semanas de ventana, 4 de etiqueta
LBL_VAL, LBL_TEST = 'validacion', 'prueba'
D = {}
for name, end, mt, ls, le, mtest in CUTS:
    d = prepare(end, mt); F = features(d); evm, Y = labels(d, ls, le, mtest)
    # Etiquetas restringidas al conjunto evaluable; "todos" = cualquier SKU de la zona con soporte (incluye lo que ya tiene)
    d.update(F=F, evm=evm, Y=Y, all_c=d['zone_ok'] | d['P'], strict=~(d['P'] | d['has_long'] | d['has_si']))
    D[name] = d
    log(f'corte {name}: {len(d["targets"])} tiendas · {len(d["skus"])} SKU · evaluadas {evm.sum()} · nuevos positivos {int((Y & d["candidate"])[evm].sum())}')

ALL = list(D['f1']['F'].keys())
SIN_SI = [f for f in ALL if not f.startswith('si_')]
VENTANA = [f for f in SIN_SI if not f.startswith('long_') and f != 'knn_long']     # solo las 8 semanas del protocolo
res = []
def add(fase, metodo, corte, r): res.append(dict(fase=fase, metodo=metodo, corte=corte, **r)); log(fase, corte, metodo, {k: round(v, 2) for k, v in r.items()})

# Diagnóstico: ¿qué son los "nuevos" del periodo de prueba?
dd = D['dic']; newY = dd['Y'] & ~dd['P'] & dd['evm'][:, None]
diag = dict(nuevos=int(newY.sum()), ya_vendido_antes=int((newY & dd['has_long']).sum()),
            con_sellin_previo=int((newY & dd['has_si']).sum()), totalmente_nuevos=int((newY & dd['strict']).sum()),
            alcanzables_candidatos=int((newY & dd['candidate']).sum()))
log('diagnóstico nuevos de la prueba', diag)

# ================================================================= FASE A: sin importar si ya está en la tienda
def faseA(train, test, lbl):
    t = D[test]
    add('A: todos los productos', 'Popularidad de la zona', lbl, metric(t['group_pop'], t['all_c'], t['Y'], t['evm']))
    add('A: todos los productos', 'KNN mejorado (vecinos)', lbl, metric(t['F']['knn'], t['all_c'], t['Y'], t['evm']))
    add('A: todos los productos', 'Repetir lo que más vende (semanas con venta)', lbl,
        metric(t['F']['own_weeks'] + 1e-3 * t['F']['knn'], t['all_c'], t['Y'], t['evm']))
    for nm, names in [('GBM todos los pares · todas las variables', ALL), ('GBM todos los pares · sin sell-in', SIN_SI)]:
        clf = fit([D[k]['F'] for k in train], [D[k]['all_c'] & D[k]['evm'][:, None] for k in train], [D[k]['Y'] for k in train], names)
        add('A: todos los productos', nm, lbl, metric(predict(clf, t['F'], t['all_c'], names), t['all_c'], t['Y'], t['evm']))
        MODELS_A[(nm, lbl)] = clf

# ================================================================= FASE B: solo productos que aún no vende
def faseB(train, test, lbl):
    t = D[test]; c = t['candidate']; sd = dict(strict=t['strict'])
    add('B: solo nuevos', 'KNN mejorado (entregable actual)', lbl, metric(t['F']['knn'], c, t['Y'], t['evm'], **sd))
    add('B: solo nuevos', 'Popularidad de la zona', lbl, metric(t['group_pop'], c, t['Y'], t['evm'], **sd))
    # referencia: 3 productos al azar entre los candidatos (promedio de 5 sorteos)
    az = [metric(np.random.default_rng(42 + k).random(c.shape), c, t['Y'], t['evm']) for k in range(5)]
    add('B: solo nuevos', 'Al azar (referencia)', lbl, {m: float(np.mean([a[m] for a in az])) for m in az[0]})
    add('B: solo nuevos', 'KNN con historia larga de vecinos', lbl, metric(t['F']['knn_long'], c, t['Y'], t['evm'], **sd))
    # 1) Propuesta del equipo: modelo entrenado con TODOS los pares (fase A) y luego se filtran los nuevos
    for nm in ['GBM todos los pares · todas las variables', 'GBM todos los pares · sin sell-in']:
        names = ALL if 'todas' in nm else SIN_SI
        add('B: solo nuevos', nm.replace('GBM', 'Modelo fase A →'), lbl,
            metric(predict(MODELS_A[(nm, lbl)], t['F'], c, names), c, t['Y'], t['evm'], **sd))
    # 2) Modelo entrenado directamente en pares nuevos (candidatos)
    for nm, names in [('GBM pares nuevos · todas las variables', ALL), ('GBM pares nuevos · sin sell-in', SIN_SI),
                      (f'GBM pares nuevos · solo {NSEM_WIN} semanas (sin historia larga ni sell-in)', VENTANA)]:
        clf = fit([D[k]['F'] for k in train], [D[k]['candidate'] & D[k]['evm'][:, None] for k in train], [D[k]['Y'] for k in train], names)
        S = predict(clf, t['F'], c, names); add('B: solo nuevos', nm, lbl, metric(S, c, t['Y'], t['evm'], **sd))
        MODELS_B[(nm, lbl)] = (clf, S)
    # 3) Variante "descubrimiento": excluye lo que la tienda ya vendió antes o ya recibió por sell-in
    c2 = c & t['strict']
    add('B2: nuevos de verdad', 'KNN mejorado', lbl, metric(t['F']['knn'], c2, t['Y'], t['evm']))
    clf = fit([D[k]['F'] for k in train], [D[k]['candidate'] & D[k]['strict'] & D[k]['evm'][:, None] for k in train], [D[k]['Y'] for k in train], SIN_SI)
    add('B2: nuevos de verdad', 'GBM pares nunca vistos · sin sell-in', lbl, metric(predict(clf, t['F'], c2, SIN_SI), c2, t['Y'], t['evm']))

MODELS_A, MODELS_B = {}, {}
faseA(['f1'], 'f2', LBL_VAL); faseB(['f1'], 'f2', LBL_VAL)
faseA(['f1', 'f2'], 'dic', LBL_TEST); faseB(['f1', 'f2'], 'dic', LBL_TEST)

R = pd.DataFrame(res); R.to_csv(OUT / 'resultados.csv', index=False, encoding='utf-8-sig')
# importancia (permutación rápida sobre el modelo final de fase B, todas las variables)
from sklearn.inspection import permutation_importance
clf, _ = MODELS_B[('GBM pares nuevos · todas las variables', LBL_TEST)]
t = D['f2']; mk = t['candidate'] & t['evm'][:, None]; Xs = stack(t['F'], mk, ALL); ys = t['Y'][mk]
rng = np.random.default_rng(0); sel = rng.choice(len(ys), size=min(200000, len(ys)), replace=False)
pi = permutation_importance(clf, Xs[sel], ys[sel], scoring='average_precision', n_repeats=3, random_state=0)
imp = pd.DataFrame(dict(variable=ALL, importancia=pi.importances_mean)).sort_values('importancia', ascending=False)
imp.to_csv(OUT / 'importancia_variables.csv', index=False, encoding='utf-8-sig')
# sugerencias finales del periodo de prueba con el modelo elegido (sin sell-in, para no sugerir lo que ya se le surte)
clf_s, S_s = MODELS_B[('GBM pares nuevos · sin sell-in', LBL_TEST)]
# se guardan los 10 mejores por tienda: el sitio quita los que la tienda ya recibe y se queda con 3
key = np.where(D['dic']['candidate'], S_s, -np.inf); o = np.argsort(-key, axis=1, kind='stable')[:, :10]; ok = np.take_along_axis(key, o, 1) > -np.inf
dd = D['dic']; rows = [(s, r + 1, dd['skus'][o[i, r]], float(S_s[i, o[i, r]])) for i, s in enumerate(dd['targets'].store_id) for r in range(10) if ok[i, r]]
pd.DataFrame(rows, columns=['store_id', 'rank', 'sku_id', 'prob']).to_csv(OUT / 'sugerencias_gbm_sin_sellin.csv', index=False, encoding='utf-8-sig')
periodos = dict(historia=[HIST0, _d(_C - timedelta(weeks=8))], entrenamiento=[WIN0, CORTE], prueba=list(TEST), semanas_ventana=NSEM_WIN,
                validacion=[dict(corte=c[1], etiqueta=[c[3], c[4]]) for c in CUTS[:2]])
n_pares_A = int(sum((D[k]['all_c'] & D[k]['evm'][:, None]).sum() for k in ['f1', 'f2']))
(OUT / 'resumen.json').write_text(json.dumps(dict(datos=str(SILVER), sellin=HAY_SI, periodos=periodos, diagnostico=diag,
    tiendas_evaluadas=int(D['dic']['evm'].sum()), n_variables=len(ALL), n_pares_entrenamiento_A=n_pares_A,
    segundos=round(time.time() - T0, 1), variables=ALL), indent=2, ensure_ascii=False), encoding='utf-8')
pd.set_option('display.width', 250); pd.set_option('display.max_colwidth', 70)
print(R.round(2).to_string()); print(imp.round(4).to_string()); log('listo ->', OUT)
