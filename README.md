# Instrucciones para ejecutar la página de sugerencias

**Prerrequisito:** Carpeta Silver dentro de Carpeta principal. Se puede encontrar silver en:
https://drive.google.com/file/d/1E_6I1Ypcod-qTlSrUJeLDom0dqITaQDt/view?usp=sharing

## 1. ORGANIZAR LOS ARCHIVOS

La carpeta principal debe contener la carpeta silver y la carpeta del
proyecto Sugerencias-main al mismo nivel, de la siguiente forma:

```text
Carpeta principal/
│
├── silver/
│   ├── basket_sellout.parquet
│   ├── productos_sellin.parquet
│   ├── productos_sellout.parquet
│   ├── sellin_semanal.parquet
│   ├── sellout_semanal.parquet
│   └── tiendas.parquet
│
└── Sugerencias-main/
    ├── sitio_web/
    ├── Recalcular_red.ipynb
    ├── experimento_accuracy.py
    ├── exportar_sitio.py
    └── servidor_red.py
```

Los archivos parquet deben conservar los nombres indicados. La carpeta
silver contiene los datos necesarios para realizar el análisis.

## 2. INSTALAR PYTHON Y LAS LIBRERÍAS

Instala Python 3 si todavía no lo tienes. En Windows, durante la
instalación, selecciona la opción para agregar Python al PATH.

Abre una terminal y ejecuta el siguiente comando para instalar las
librerías necesarias:

```bash
python -m pip install duckdb numpy pandas scikit-learn matplotlib nbformat nbclient ipykernel
```

Si el comando python no funciona en Windows, intenta usar py en su lugar.

## 3. INICIAR LA PÁGINA

Abre una terminal y entra en la carpeta Sugerencias-main que contiene
el archivo servidor_red.py. Por ejemplo:

```bash
cd ruta\a\la\carpeta\principal\Sugerencias-main
```

Después ejecuta:

```bash
python servidor_red.py
```

La página debería abrirse automáticamente en el navegador. Si no se
abre, entra manualmente a:

http://127.0.0.1:8765

Mantén la terminal abierta mientras uses la página.

## 4. REALIZAR EL ANÁLISIS

Al iniciar, la página muestra los resultados previamente calculados, si
están disponibles. Para analizarlos con los archivos de tu carpeta
silver:

1. Haz clic en el botón «Recalcular».
2. Selecciona la carpeta silver que contiene los archivos parquet.
3. Haz clic en «Recalcular todo».
4. Espera a que terminen las etapas del cálculo. El proceso puede tardar
   dependiendo de los datos y de la capacidad de la computadora.

Cuando el cálculo termine, la página mostrará los resultados actualizados.

## 5. CERRAR LA PÁGINA

Para detener el servidor, regresa a la terminal y presiona Ctrl + C.

Si el puerto 8765 está ocupado, puedes iniciar el servidor en otro puerto:

```bash
python servidor_red.py --puerto 9000
```

En ese caso, abre http://127.0.0.1:9000 en tu navegador.