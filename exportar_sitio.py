"""Escribe los datos del sitio que no son la red, a partir de la carpeta de datos cargada:

  sitio_web/data/accuracy.js   · los 3 accuracies, todos los métodos, diagnóstico e importancia (de experimento_accuracy.py)
  sitio_web/data/ganancias.js  · ganancia semanal esperada de cada cambio sugerido (tienda × producto × zona)
  sitio_web/data/datos.js      · actualiza `hallazgos_ventas` (pestaña Hallazgos) con los datos y tasas de esta corrida
  sitio_web/data/manifest.json · de qué carpeta y corrida salió cada cosa (el servidor lo usa para saber si hay que recalcular)

Fórmulas (las mismas de la sección 6h del notebook principal):
  · Producto nuevo: potencial = ingreso semanal mediano del producto en las tiendas pares (misma zona y tamaño) que lo venden,
    en las semanas previas al corte. Esperado = potencial × Precision@3 del método en el periodo de prueba.
  · Mover baja rotación: potencial = (tickets/semana esperados en el destino − tickets/semana en el origen) × ingreso por ticket.
    Esperado = potencial × % de destinos propuestos que vendieron el producto (validación del notebook principal; si no existe, sin esperado).

Uso: python exportar_sitio.py --datos CARPETA --run ejecuciones/accuracy_<fecha>
     (sin --run toma la corrida de accuracy más reciente; requiere que sitio_web/data/datos.js venga de Recalcular_red.ipynb)
"""
from pathlib import Path
from datetime import datetime, timezone
import argparse, hashlib, json
import duckdb, numpy as np, pandas as pd

NB = Path(__file__).resolve().parent
SITIO = NB / 'sitio_web' / 'data'
PARQUETS = ['sellout_semanal', 'tiendas', 'productos_sellout', 'sellin_semanal', 'productos_sellin']
SEMANAS_H = 12          # semanas previas al corte para medir ingreso (igual que el notebook)


def silver_de(carpeta):
    c = Path(carpeta).expanduser()
    return next((x for x in [c, c / 'silver'] if (x / 'tiendas.parquet').exists()), None)


def firma(carpeta):
    """Huella de la carpeta de datos (nombre, tamaño y fecha de cada parquet): cambia si se cargan otros archivos."""
    s = silver_de(carpeta)
    if s is None: return None
    h = hashlib.sha256(str(s.resolve()).lower().encode())
    for n in PARQUETS:
        f = s / (n + '.parquet')
        if f.exists(): st = f.stat(); h.update(f'{n}|{st.st_size}|{int(st.st_mtime)}'.encode())
    return h.hexdigest()[:16]


def leer_js(p):
    s = p.read_text(encoding='utf-8'); return json.loads(s[s.index('{'):s.rindex('}') + 1])


def escribir_js(p, var, obj):
    p.write_text(f'window.{var}=' + json.dumps(obj, ensure_ascii=False, separators=(',', ':')) + ';\n', encoding='utf-8')


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--datos', default=str(NB.parent / 'silver')); ap.add_argument('--run', default=None)
    a = ap.parse_args()
    SILVER = silver_de(a.datos); assert SILVER is not None, f'No encontré tiendas.parquet en {a.datos}'
    SILVER = SILVER.resolve()
    run = Path(a.run) if a.run else sorted((NB / 'ejecuciones').glob('accuracy_*'))[-1]
    R = pd.read_csv(run / 'resultados.csv', encoding='utf-8-sig')
    imp = pd.read_csv(run / 'importancia_variables.csv', encoding='utf-8-sig')
    res = json.loads((run / 'resumen.json').read_text(encoding='utf-8'))
    D = leer_js(SITIO / 'datos.js')
    F = {c: i for i, c in enumerate(D['campos_tienda'])}
    PER = res['periodos']; CORTE = PER['entrenamiento'][1]; TEST = PER['prueba']
    assert D['meta']['corte'] == CORTE, f"La red ({D['meta']['corte']}) y el experimento ({CORTE}) usan cortes distintos: vuelve a correr ambos con la misma carpeta."

    # ------------------------------------------------------------ 1) accuracy.js
    FASE = {'A: todos los productos': 'A', 'B: solo nuevos': 'B', 'B2: nuevos de verdad': 'B2'}
    R['f'] = R.fase.map(FASE); R['metodo'] = R.metodo.str.strip()
    def v(fase, metodo, col='precision3', corte='prueba'):
        x = R[(R.f == fase) & (R.metodo == metodo) & (R.corte == corte)]; return round(float(x[col].iloc[0]), 2)
    NOMBRES = {'si_recency': 'Recencia del sell-in', 'long_recency': 'Última venta antes de la ventana', 'long_weeks': 'Semanas vendidas antes de la ventana',
               'basket': 'Basket (reglas A→B)', 'knn': 'KNN mejorado', 'store_simmax': 'Similitud con sus vecinos', 'store_nsku': 'Tamaño del surtido',
               'store_novelty': 'Tienda que incorpora productos', 'zone_pop': 'Popularidad en la zona', 'knn_long': 'KNN con historia larga',
               'cat_share': 'Afinidad de categoría', 'sku_adopt4': 'Producto en expansión (4 sem)', 'si_weeks': 'Semanas con sell-in',
               'sku_growth': 'Crecimiento del producto', 'glob_pop': 'Popularidad global', 'sku_adopt2': 'Producto en expansión (2 sem)',
               'sku_age_w': 'Antigüedad del producto', 'own_recency': 'Recencia propia', 'own_weeks': 'Semanas con venta (propia)'}
    tres = [dict(id='A', titulo='Todo el catálogo', sub='Sugiere cualquier producto, aunque la tienda ya lo venda',
                 antes=v('A', 'KNN mejorado (vecinos)'), ahora=v('A', 'GBM todos los pares · todas las variables'), hit=v('A', 'GBM todos los pares · todas las variables', 'hitrate3')),
            dict(id='B', titulo='Productos que aún no vende', sub=f"Reactivación + nuevos: no los vendió en las {PER['semanas_ventana']} semanas previas",
                 antes=v('B', 'KNN mejorado (entregable actual)'), ahora=v('B', 'Modelo fase A → todos los pares · todas las variables'),
                 ahora_sin_sellin=v('B', 'GBM pares nuevos · sin sell-in'), hit=v('B', 'Modelo fase A → todos los pares · todas las variables', 'hitrate3')),
            dict(id='B2', titulo='Nuevos de verdad', sub='Nunca los vendió ni los recibió por sell-in antes del corte',
                 antes=v('B2', 'KNN mejorado'), ahora=v('B2', 'GBM pares nunca vistos · sin sell-in'), hit=v('B2', 'GBM pares nunca vistos · sin sell-in', 'hitrate3'))]
    solo_ventana = R[(R.f == 'B') & (R.corte == 'prueba') & R.metodo.str.contains('solo ')].precision3
    ACC = dict(corrida=run.name, datos=res['datos'], sellin=res['sellin'], periodos=PER, tiendas_evaluadas=res['tiendas_evaluadas'],
               n_variables=res['n_variables'], n_pares_entrenamiento=res['n_pares_entrenamiento_A'], tres=tres,
               solo_ventana_p3=round(float(solo_ventana.iloc[0]), 2) if len(solo_ventana) else None,
               metodos=[dict(fase=r.f, metodo=r.metodo, corte=r.corte, precision3=round(r.precision3, 2), hitrate3=round(r.hitrate3, 2), aciertos=int(r.aciertos),
                             sku_distintos=int(r.sku_distintos)) for r in R.itertuples()],
               diagnostico=res['diagnostico'],
               importancia=[dict(variable=r.variable, nombre=NOMBRES.get(r.variable, r.variable), valor=round(float(r.importancia), 4)) for r in imp.itertuples() if r.importancia > 0])
    escribir_js(SITIO / 'accuracy.js', 'ACCURACY', ACC)
    print('accuracy.js listo')

    # ------------------------------------------------------------ 2) ingreso por producto en tiendas pares
    con = duckdb.connect()
    q = lambda p: p.as_posix().replace("'", "''")
    for al, n in [('so', 'sellout_semanal'), ('dim', 'tiendas'), ('pso', 'productos_sellout')]:
        con.execute(f"CREATE VIEW {al} AS SELECT * FROM read_parquet('{q(SILVER / (n + '.parquet'))}')")
    tiene_psi = (SILVER / 'productos_sellin.parquet').exists()
    if tiene_psi: con.execute(f"CREATE VIEW psi AS SELECT * FROM read_parquet('{q(SILVER / 'productos_sellin.parquet')}')")
    con.execute(f"""CREATE TABLE h_w AS SELECT store_id,sku_id,year_week,total_revenue rev,num_tickets tk FROM so
        WHERE dup_rank=1 AND total_volume>0 AND store_id IS NOT NULL AND is_ac
          AND year_week > DATE '{CORTE}' - INTERVAL {SEMANAS_H} WEEK AND year_week <= DATE '{CORTE}'""")
    st = con.execute(f"""SELECT n.store_id,n.nsem,trim(d.zone_d) zona,trim(d.size) tam FROM (SELECT store_id,count(DISTINCT year_week) nsem FROM so
          WHERE dup_rank=1 AND total_volume>0 AND year_week > DATE '{CORTE}' - INTERVAL {SEMANAS_H} WEEK AND year_week <= DATE '{CORTE}' GROUP BY 1) n
        JOIN dim d USING(store_id)""").df()
    st = st[(st.nsem >= 4) & st.zona.notna() & st.tam.notna()].copy(); st['par'] = st.zona + ' · ' + st.tam
    st = st[st.groupby('par').store_id.transform('size') >= 20]
    skr = con.execute("SELECT store_id,sku_id,sum(rev) r,sum(tk) tk FROM h_w GROUP BY ALL").df().merge(st[['store_id', 'par', 'nsem']], on='store_id')
    skr['r'] /= skr.nsem; skr['tk'] /= skr.nsem
    med_par = skr.groupby(['par', 'sku_id']).r.median().rename('r_par').reset_index(); med_glob = skr.groupby('sku_id').r.median().rename('r_glob')
    rpt = (skr.groupby('sku_id').r.sum() / skr.groupby('sku_id').tk.sum().replace(0, np.nan)).rename('rpt')
    info = con.execute("SELECT store_id,trim(zone_d) zona,trim(size) tam FROM dim").df(); info['par'] = info.zona + ' · ' + info.tam
    cat = con.execute(("""SELECT o.sku_id,coalesce(nullif(trim(o.category),''),'[Sin dato]') categoria,o.brand marca,i.flavor sabor,i.net_content_ml ml,i.container envase
        FROM pso o LEFT JOIN (SELECT sku_id,any_value(flavor) flavor,any_value(net_content_ml) net_content_ml,any_value(container) container FROM psi GROUP BY 1) i USING(sku_id)""")
        if tiene_psi else "SELECT sku_id,coalesce(nullif(trim(category),''),'[Sin dato]') categoria,brand marca,NULL sabor,NULL ml,NULL envase FROM pso").df().set_index('sku_id')
    def nombre(k):
        if k not in cat.index: return k
        r = cat.loc[k]; p = [r.categoria, r.marca] + ([str(r.sabor).capitalize()] if isinstance(r.sabor, str) and r.sabor else []) + \
            ([f'{r.ml:.0f} ml'] if pd.notna(r.ml) else []) + ([str(r.envase).lower()] if isinstance(r.envase, str) and r.envase else [])
        return ' · '.join(str(x) for x in p if x is not None)
    def valorar(sug):
        x = sug.merge(info, on='store_id', how='left').merge(med_par, on=['par', 'sku_id'], how='left').join(med_glob, on='sku_id')
        x['pot'] = x.r_par.fillna(x.r_glob).fillna(0); x['zona'] = x.zona.fillna('Sin zona'); return x

    prods = D['productos']
    # ---- Sugerencias finales del sitio: el modelo nuevo (gradient boosting sin sell-in) en las tiendas donde se evaluó,
    #      y el KNN de la red en las demás. Se reescriben en datos.js para que el mapa, Mi tienda y el resumen coincidan.
    if 'sug_knn' not in D:   # las del KNN, tal como las dejó Recalcular_red.ipynb (se conservan para poder volver a exportar)
        D['sug_knn'] = {r[F['store_id']]: r[F['sugerencias']] for r in D['tiendas']}
    ya = con.execute(f"SELECT DISTINCT store_id,sku_id FROM so WHERE dup_rank=1 AND total_volume>0 AND year_week>DATE '{CORTE}'").df()
    if (SILVER / 'sellin_semanal.parquet').exists():   # sell-in de las últimas 8 semanas (lo que Arca ya le surte)
        con.execute(f"CREATE VIEW si AS SELECT * FROM read_parquet('{q(SILVER / 'sellin_semanal.parquet')}')")
        ya = pd.concat([ya, con.execute("""WITH m AS (SELECT max(year_week) mx FROM si WHERE dup_rank=1)
            SELECT DISTINCT d.store_id,CAST(s.sku_id AS VARCHAR) sku_id FROM si s JOIN dim d ON s.customer_id=d.ac_id, m
            WHERE s.dup_rank=1 AND s.total_bottles>0 AND s.year_week > m.mx - INTERVAL 8 WEEK""").df()])
    ya = set(map(tuple, ya[['store_id', 'sku_id']].to_numpy()))
    g10 = pd.read_csv(run / 'sugerencias_gbm_sin_sellin.csv', encoding='utf-8-sig')
    g10 = g10[[(a_, b_) not in ya for a_, b_ in zip(g10.store_id, g10.sku_id)]].sort_values(['store_id', 'rank'])
    gbm = g10.groupby('store_id').head(3)[['store_id', 'sku_id']]
    tiendas_gbm = set(gbm.store_id)
    ix_t = {r[F['store_id']]: i for i, r in enumerate(D['tiendas'])}
    # % de sus tiendas vecinas que vendieron el producto en la ventana de entrenamiento (la razón que ve el tendero)
    vendido = set(map(tuple, con.execute(f"""SELECT DISTINCT store_id,sku_id FROM so WHERE dup_rank=1 AND total_volume>0
        AND year_week BETWEEN DATE '{PER['entrenamiento'][0]}' AND DATE '{CORTE}'""").df().to_numpy()))
    pidx = {p_[0]: i for i, p_ in enumerate(prods)}
    for k in set(gbm.sku_id) - set(pidx):
        pidx[k] = len(prods); prods.append([k, nombre(k), cat.categoria.get(k, '[Sin dato]')])
    nuevas = {}
    for s_, g in gbm.groupby('store_id'):
        r = D['tiendas'][ix_t[s_]]; vec = [D['tiendas'][j][F['store_id']] for j in (r[F['vecinos']] or [])]
        nuevas[s_] = [[pidx[k], round(100 * sum((v_, k) in vendido for v_ in vec) / max(len(vec), 1)), len(vec)] for k in g.sku_id]
        for x in D['sug_knn'][s_]:          # si quedaron menos de 3, se completa con las del KNN
            if len(nuevas[s_]) >= 3: break
            if x[0] not in [y[0] for y in nuevas[s_]]: nuevas[s_].append(x)
    for r in D['tiendas']:
        sid = r[F['store_id']]
        r[F['sugerencias']] = nuevas.get(sid) or D['sug_knn'][sid]
    D['meta']['sugerencias_de'] = dict(modelo_nuevo=len(tiendas_gbm), knn=len(D['tiendas']) - len(tiendas_gbm))
    print(f'sugerencias: modelo nuevo en {len(tiendas_gbm):,} tiendas, KNN en {len(D["tiendas"]) - len(tiendas_gbm):,}')
    todas = pd.DataFrame([(r[F['store_id']], prods[p][0]) for r in D['tiendas'] for p, _, _ in r[F['sugerencias']]], columns=['store_id', 'sku_id'])
    knn = todas[~todas.store_id.isin(tiendas_gbm)]; gbm = todas[todas.store_id.isin(tiendas_gbm)]
    bj = pd.DataFrame([(r[F['store_id']], prods[p][0], rot, dest[0][0], dest[0][1]) for r in D['tiendas'] for p, rot, ref, dest in (r[F['baja_rotacion']] or []) if dest],
                      columns=['store_id', 'sku_id', 'rot', 'dest', 'esp'])

    # tasas medidas en el periodo de prueba
    P_KNN = tres[1]['antes'] / 100; P_GBM = tres[1]['ahora_sin_sellin'] / 100
    # Tasa de destinos: los destinos de la red excluyen lo que la tienda vendió después del corte, así que no pueden medirse
    # en la prueba con estos mismos datos. Se usa la validación del notebook principal (destinos armados solo con datos al corte).
    comp = ((D.get('metricas') or {}).get('rotacion') or {}).get('comprobacion') or []
    fila = next((c for c in comp if 'destinos propuestos' in c.get('indicador', '')), None)
    P_DEST = fila['valor'] / 100 if fila else None
    ORIGEN_DEST = D['meta'].get('otras_pestanas_de')

    bj = bj.join(rpt, on='sku_id').merge(info[['store_id', 'zona']], on='store_id', how='left')
    bj['pot'] = ((bj.esp - bj.rot).clip(lower=0) * bj.rpt).fillna(0); bj['zona'] = bj.zona.fillna('Sin zona')
    nom_m = D['meta'].get('metodo_entregable') or 'KNN'
    partes = [('gbm', 'Productos nuevos · modelo nuevo', valorar(gbm), P_GBM), ('knn', f'Productos nuevos · {nom_m}', valorar(knn), P_KNN),
              ('mov', 'Mover baja rotación', bj, P_DEST or 0)]
    T_IX, K_IX, Z_IX = {}, {}, {}
    ix = lambda m, k: m.setdefault(k, len(m))
    pal = {}
    for clave, nom, df, p in partes:
        pal[clave] = dict(nombre=nom, tasa=round(p, 4), tasa_de=('notebook principal · ' + str(ORIGEN_DEST)) if clave == 'mov' else 'experimento · ' + run.name, t=[ix(T_IX, s_) for s_ in df.store_id], k=[ix(K_IX, k) for k in df.sku_id],
                          z=[ix(Z_IX, z) for z in df.zona], pot=[round(float(x), 1) for x in df.pot])
        print(f'{nom}: {len(df):,} cambios · potencial ${df.pot.sum():,.0f}/sem · esperado ${p * df.pot.sum():,.0f}/sem')
    GAN = dict(corte=CORTE, semanas=SEMANAS_H, prueba=TEST, zonas=list(Z_IX), tiendas=list(T_IX), palancas=pal,
               productos=[[k, nombre(k), cat.categoria.get(k, '[Sin dato]')] for k in K_IX],
               nota=f'Potencial = ingreso semanal mediano del producto en tiendas pares (misma zona y tamaño) que lo venden, {SEMANAS_H} semanas al corte {CORTE}. '
                    f'Esperado = potencial × tasa de acierto medida del {TEST[0]} al {TEST[1]}. Montos en la moneda del sell-out (total_revenue), por semana.')
    escribir_js(SITIO / 'ganancias.js', 'GANANCIAS', GAN)
    print('ganancias.js listo')

    # ------------------------------------------------------------ 2b) mitienda.js: lo que ve el tendero de SU tienda
    # Por sugerencia: rango de venta semanal en tiendas parecidas que lo venden (cuartiles) y si la tienda ya lo vendió antes.
    q_par = skr.groupby(['par', 'sku_id']).r.quantile([.25, .5, .75]).unstack().rename(columns={.25: 'p25', .5: 'p50', .75: 'p75'}).reset_index()
    q_glob = skr.groupby('sku_id').r.quantile([.25, .5, .75]).unstack().rename(columns={.25: 'g25', .5: 'g50', .75: 'g75'})
    s4 = todas.merge(info[['store_id', 'par']], on='store_id', how='left').merge(q_par, on=['par', 'sku_id'], how='left').join(q_glob, on='sku_id')
    for a_, b_ in [('p25', 'g25'), ('p50', 'g50'), ('p75', 'g75')]: s4[a_] = s4[a_].fillna(s4[b_]).fillna(0)
    con.register('sg', todas)
    antes = con.execute(f"""SELECT s.store_id,s.sku_id,max(so.year_week) ult FROM sg s JOIN so ON so.store_id=s.store_id AND so.sku_id=s.sku_id
        WHERE so.dup_rank=1 AND so.total_volume>0 AND so.year_week<=DATE '{CORTE}' GROUP BY ALL""").df()
    con.unregister('sg')
    s4 = s4.merge(antes, on=['store_id', 'sku_id'], how='left')
    # Por tienda: venta Arca, productos Arca y participación de Arca en refrescos, contra la mediana de tiendas parecidas
    tt = con.execute(f"""SELECT store_id,sum(total_revenue) rev,coalesce(sum(total_revenue) FILTER (WHERE is_ac),0) rev_ac,
            count(DISTINCT sku_id) FILTER (WHERE is_ac) sku_ac,
            coalesce(sum(total_revenue) FILTER (WHERE trim(category)='REFRESCOS'),0) rev_ref,
            coalesce(sum(total_revenue) FILTER (WHERE trim(category)='REFRESCOS' AND is_ac),0) rev_ref_ac
        FROM so WHERE dup_rank=1 AND total_volume>0 AND store_id IS NOT NULL
          AND year_week > DATE '{CORTE}' - INTERVAL {SEMANAS_H} WEEK AND year_week <= DATE '{CORTE}' GROUP BY 1""").df().merge(st[['store_id', 'par', 'nsem']], on='store_id')
    for c_ in ['rev', 'rev_ac', 'rev_ref', 'rev_ref_ac']: tt[c_] = tt[c_] / tt.nsem
    tt['sh'] = np.where(tt.rev_ref > 0, tt.rev_ref_ac / tt.rev_ref.where(tt.rev_ref > 0), np.nan)
    g_ = tt.groupby('par')
    for c_ in ['rev_ac', 'sku_ac', 'sh']: tt['m_' + c_] = g_[c_].transform('median')
    r1 = lambda v: None if pd.isna(v) else round(float(v), 1)
    r3 = lambda v: None if pd.isna(v) else round(float(v), 3)
    tiendas_mt = {r.store_id: [r1(r.rev_ac), r1(r.m_rev_ac), int(r.sku_ac), r1(r.m_sku_ac), r3(r.sh), r3(r.m_sh)] for r in tt.itertuples()}
    sug_mt = {}
    for r in s4.itertuples():
        sug_mt.setdefault(r.store_id, []).append([r.sku_id, r1(r.p25), r1(r.p50), r1(r.p75), None if pd.isna(r.ult) else str(pd.Timestamp(r.ult).date())])
    azar = R[(R.f == 'B') & (R.corte == 'prueba') & (R.metodo == 'Al azar (referencia)')].precision3
    conf = dict(gbm=dict(precision=v('B', 'GBM pares nuevos · sin sell-in'), tiendas_con_acierto=v('B', 'GBM pares nuevos · sin sell-in', 'hitrate3')),
                knn=dict(precision=v('B', 'KNN mejorado (entregable actual)'), tiendas_con_acierto=v('B', 'KNN mejorado (entregable actual)', 'hitrate3')),
                azar=round(float(azar.iloc[0]), 2) if len(azar) else None, prueba=TEST)
    MT = dict(corte=CORTE, semanas=SEMANAS_H, tasa=P_KNN, confianza=conf, fuente_gbm=sorted(tiendas_gbm), campos_tienda=['venta_arca', 'venta_arca_parecidas', 'productos_arca', 'productos_arca_parecidas',
              'parte_arca_refrescos', 'parte_arca_refrescos_parecidas'], tiendas=tiendas_mt, sugerencias=sug_mt,
              productos={k: [nombre(k), cat.categoria.get(k, '[Sin dato]')] for k in set(s4.sku_id) | set(bj.sku_id)})
    escribir_js(SITIO / 'mitienda.js', 'MITIENDA', MT)
    print('mitienda.js listo')

    # ------------------------------------------------------------ 2c) red_extra.js: qué tiendas venden cada producto Arca (para el mapa)
    vend = con.execute(f"""SELECT DISTINCT store_id,sku_id FROM so WHERE dup_rank=1 AND total_volume>0 AND is_ac
        AND year_week BETWEEN DATE '{PER['entrenamiento'][0]}' AND DATE '{CORTE}'""").df()
    vend['i'] = vend.store_id.map(ix_t); vend = vend.dropna(subset=['i'])
    por_sku = vend.groupby('sku_id').i.apply(lambda x: sorted(int(v) for v in x))
    por_sku = por_sku[por_sku.map(len) >= 3]
    RX = dict(ventana=[PER['entrenamiento'][0], CORTE], skus=[[k, nombre(k), cat.categoria.get(k, '[Sin dato]')] for k in por_sku.index],
              vende=por_sku.tolist())
    escribir_js(SITIO / 'red_extra.js', 'RED_EXTRA', RX)
    print(f'red_extra.js listo ({len(por_sku)} productos)')

    # ------------------------------------------------------------ 3) hallazgos (función de la sección 6h del notebook principal)
    nb = json.loads((NB / 'Entrega2_Componente2_KNN_agrupaciones_basket.ipynb').read_text(encoding='utf-8'))
    src = next(''.join(c['source']) for c in nb['cells'] if c['cell_type'] == 'code' and 'def hallazgos_ventas' in ''.join(c['source']))
    src = src[src.index('def hallazgos_ventas'):src.index('# Insumos')]
    ns = dict(np=np, pd=pd); exec(src, ns)
    con2 = duckdb.connect()
    for al, n in [('so', 'sellout_semanal'), ('dim', 'tiendas')]:
        con2.execute(f"CREATE VIEW {al} AS SELECT * FROM read_parquet('{q(SILVER / (n + '.parquet'))}')")
    P_FIN = (P_GBM * len(gbm) + P_KNN * len(knn)) / max(len(gbm) + len(knn), 1)
    H, ctx = ns['hallazgos_ventas'](con2, CORTE, todas.astype(str), bj[['store_id', 'sku_id', 'rot', 'esp']], P_FIN, P_DEST or 0)
    for h_ in H:
        for x_ in h_.get('top', []):
            if 'sku' in x_: x_['producto'] = nombre(x_['sku'])
        if h_['id'] == 'sugerencias':
            h_['calculo'] = h_['calculo'].replace('en diciembre', 'en el periodo de prueba')
            h_['titulo'] = 'Las 3 sugerencias por tienda'
    ctx['prueba'] = TEST
    D['hallazgos_ventas'] = dict(contexto=ctx, lista=H)
    D['meta']['hallazgos_de'] = run.name
    D['meta']['tasas'] = dict(knn=P_KNN, gbm=P_GBM, destinos=P_DEST)
    (SITIO / 'datos.js').write_text('window.DATOS=' + json.dumps(D, ensure_ascii=False, separators=(',', ':')) + ';\n', encoding='utf-8')
    print('hallazgos listos en datos.js')

    # ------------------------------------------------------------ 4) manifest
    man = dict(carpeta=str(SILVER), firma=firma(SILVER), generado=datetime.now(timezone.utc).isoformat(timespec='seconds'), corte=CORTE, periodos=PER,
               red=D['meta'].get('corrida'), accuracy=run.name, metricas_de=D['meta'].get('otras_pestanas_de'))
    (SITIO / 'manifest.json').write_text(json.dumps(man, ensure_ascii=False, indent=2), encoding='utf-8')
    print('manifest listo:', man['firma'])


if __name__ == '__main__':
    main()
