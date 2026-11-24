# Reporte: cómo subir el accuracy (Precision@3) de las sugerencias

**Script:** [experimento_accuracy.py](experimento_accuracy.py) · **Resultados:** `ejecuciones/accuracy_20261123_230321/` (`resultados.csv`, `importancia_variables.csv`, `sugerencias_gbm_sin_sellin.csv`, log). El script corre en unos 8 minutos.

## Resumen

| Escenario (diciembre, 2,672 tiendas, 3 sugerencias) | Antes (KNN mejorado) | Ahora (modelo nuevo) |
|---|---|---|
| **Fase A**: todos los productos, aunque la tienda ya los tenga | 84.3 % | **91.9 %** |
| **Fase B**: solo productos que la tienda no vendió en las 8 semanas de entrenamiento | 27.3 % | **41.1 %** (+13.8 pp, 1.5×) |
| Fase B sin usar sell-in (no sugiere lo que ya se le surte) | 27.3 % | **36.2 – 36.4 %** (+9 pp) |
| Fase B2: nuevos de verdad (nunca los vendió ni los recibió en el año) | 5.7 % | **6.7 %** (+1.1 pp) |

Hit Rate@3 en la fase B pasa de 55.8 % a 73.4 %: 3 de cada 4 tiendas tienen al menos un acierto.

## Qué se hizo

1. **Fase A (tu propuesta).** Para entrenar, el modelo puede sugerir cualquier producto Arca con soporte en la zona, **incluidos los que la tienda ya vende**. La etiqueta es: ¿lo vendió en la ventana siguiente? Así el modelo aprende de unos 1.6 millones de pares tienda–producto, en vez de solo los pares nuevos.
2. **Modelo.** Se usa gradient boosting (`HistGradientBoostingClassifier` de scikit-learn) con 19 variables por par tienda–producto:
   - **Colaborativas:** puntaje del KNN mejorado, KNN con la historia larga de los vecinos, basket, popularidad de la zona y global.
   - **Historia propia:** semanas con venta en la ventana y la recencia.
   - **Historia larga:** semanas con venta entre enero y septiembre de 2025, y cuándo fue la última. Esto es la mayor novedad: el notebook solo mira 8 semanas, pero hay datos desde el 30/12/2024.
   - **Sell-in:** semanas con surtido y la recencia.
   - **Tendencia del producto:** tiendas que lo adoptaron en las últimas 2 y 4 semanas, crecimiento y antigüedad.
   - **Tienda:** tasa de novedad, tamaño del surtido y similitud con sus vecinos.
   - **Afinidad de categoría.**
3. **Fase B.** Se usa el mismo modelo, pero solo se rankean los productos que la tienda aún no vende.
4. **Protocolo, igual que el notebook.** Se entrena con el corte del 27/10 y se valida con el del 10/11 (sin diciembre). Para diciembre se reentrena con los dos cortes, se predice con el corte del 24/11 y se evalúa del 01/12 al 22/12. El baseline reproduce el notebook: 27.26 % contra 27.25 %.

## Resultados completos

| Fase | Método | Validación P@3 | Diciembre P@3 | Dic. Hit@3 | SKU distintos |
|---|---|---|---|---|---|
| A | Popularidad de la zona | 81.5 | 87.3 | 95.2 | 7 |
| A | KNN mejorado | 77.9 | 84.3 | 95.6 | 113 |
| A | Repetir lo que más vende | 86.3 | 90.7 | 96.7 | 192 |
| A | **GBM todos los pares** | **87.5** | **91.9** | 97.4 | 129 |
| B | Popularidad de la zona | 12.9 | 22.1 | 47.1 | 151 |
| B | KNN mejorado (entregable actual) | 16.9 | 27.3 | 55.8 | 222 |
| B | **Modelo fase A → filtrar nuevos** | **28.4** | **41.1** | 73.4 | 354 |
| B | Modelo fase A → nuevos, sin sell-in | 25.5 | 36.4 | 69.8 | 339 |
| B | GBM entrenado solo en pares nuevos | 28.6 | 40.6 | 72.9 | 364 |
| B | GBM pares nuevos, sin sell-in | 25.4 | 36.2 | 69.1 | 350 |
| B | GBM pares nuevos, solo 8 semanas | 17.2 | 27.4 | 56.9 | 267 |
| B2 | KNN mejorado (nuevos de verdad) | 2.5 | 5.7 | 15.3 | 271 |
| B2 | GBM nuevos de verdad, sin sell-in | 3.1 | 6.7 | 17.4 | 287 |

## Hallazgo clave: ¿de dónde sale la mejora?

En diciembre aparecen 23,147 pares tienda–producto "nuevos". De ellos:

- **15,391 (66 %)** la tienda ya los había vendido antes de octubre (enero–septiembre).
- **14,181 (61 %)** ya tenían sell-in.
- Solo **3,900 (17 %)** eran nuevos de verdad: nunca vendidos ni surtidos en el año.

Así que la mayoría de lo que el notebook llama "nuevo" en realidad es **reactivación**: productos intermitentes o estacionales que la tienda vuelve a vender. Las variables más importantes del modelo lo confirman:

1. Recencia del sell-in.
2. Recencia en la historia larga.
3. Semanas vendidas en la historia larga.
4. Basket.
5. KNN.

El modelo con solo 8 semanas, sin historia larga ni sell-in, da 27.4 %, prácticamente igual que el KNN. **Casi toda la ganancia viene de usar la historia completa, no de cambiar de algoritmo.**

Sobre tu propuesta: entrenar con todos los pares y después filtrar los nuevos (41.1 %) rinde lo mismo que entrenar directo en pares nuevos (40.6 %). Las dos cosas funcionan. Tu forma tiene una ventaja: un solo modelo sirve para las dos listas, la de "todo el catálogo" y la de "solo nuevos".

## Recomendación

Separar las sugerencias en dos listas, porque significan cosas distintas para el negocio:

1. **Reactivación** (productos que la tienda vendió antes y dejó de vender). Se usa el GBM sin sell-in: **36 % de precisión en diciembre**, contra 27 % hoy. Es la que conviene reportar como el nuevo accuracy del entregable. Usar sell-in sube a 41 %, pero significa sugerir productos que Arca ya le está surtiendo, y eso contradice la regla del sitio de "la tienda aún no lo tiene".
2. **Descubrimiento** (productos que nunca ha tenido). Aquí el techo es bajo: 6.7 % con GBM contra 5.7 % con KNN. Se presenta como exploración, no como predicción segura.

Otras ideas que no se probaron y podrían sumar:

- Más cortes de entrenamiento (por ejemplo, uno por semana desde julio), que da más ejemplos al modelo.
- Atributos del catálogo de sell-in (marca, sabor, envase) para el arranque en frío de productos nuevos.
- Ajustar los hiperparámetros con la validación interna.

## Advertencias

- Diciembre ya lo había consultado el equipo antes, así que no es una prueba inédita. Todas las decisiones de este experimento se tomaron con el corte del 10/11, y en validación el orden de los métodos es el mismo que en diciembre.
- La ventana de validación es de 2 semanas y la de diciembre de 4, así que los porcentajes absolutos de validación son más bajos. Lo que se compara es el orden de los métodos.
- Igual que en el notebook, un acierto significa que la tienda vendió el producto después. No prueba que sugerirlo cause la venta.
- Los cambios están en un script aparte. El notebook y el sitio web no se modificaron.
