"""Servidor local del sitio con el botón «Recalcular red».

Sirve sitio_web/ y, cuando se presiona «Recalcular red», ejecuta Recalcular_red.ipynb (versión ligera, ~1 minuto)
con la carpeta de datos elegida. En cada etapa el notebook deja una instantánea de la red (ejecuciones/_progreso/red_<n>.json)
y la página la anima en el lienzo principal, con el proceso explicado en el panel derecho. Al terminar, el sitio se recarga con el nuevo sitio_web/data/datos.js.
Todo corre en esta computadora (solo escucha en 127.0.0.1).

Uso (desde la carpeta Sugerencias):
    python servidor_red.py               -> abre http://127.0.0.1:8765
    python servidor_red.py --puerto 9000
    python servidor_red.py --sin-navegador
"""
import argparse, json, os, signal, subprocess, sys, threading, time, webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

RAIZ = Path(__file__).resolve().parent
SITIO = RAIZ / 'sitio_web'
NOTEBOOK = RAIZ / 'Recalcular_red.ipynb'
PROGRESO = RAIZ / 'ejecuciones' / '_progreso'      # avance de la corrida en curso (estado.json y red_<n>.json)
DEFECTO = RAIZ.parent / 'silver'                   # misma carpeta que usa el notebook principal

# Ejecuta el notebook en un proceso aparte (así la memoria se libera al terminar).
EJECUTOR = r'''
import sys, nbformat
from nbclient import NotebookClient
nb = nbformat.read(sys.argv[1], as_version=4)
try:
    NotebookClient(nb, timeout=3600, kernel_name='python3', resources={'metadata': {'path': sys.argv[3]}}).execute()
finally:
    nbformat.write(nb, sys.argv[2])
'''
# Ventana nativa para elegir carpeta (en un proceso aparte para no bloquear el servidor).
ELEGIR = r'''
import sys, tkinter as tk
from tkinter import filedialog
r = tk.Tk(); r.withdraw(); r.attributes('-topmost', True)
print(filedialog.askdirectory(initialdir=sys.argv[1], title='Carpeta con los parquet de Silver') or '')
'''

TRABAJO = {'estado': 'libre'}
CANDADO = threading.Lock()
PROC = None


def silver_de(carpeta):
    """Carpeta con los parquet: la indicada o su subcarpeta «silver»."""
    c = Path(carpeta).expanduser()
    return next((x for x in [c, c / 'silver'] if (x / 'tiendas.parquet').exists()), None)


def revisar(carpeta):
    c = Path(carpeta or DEFECTO)
    s = silver_de(c)
    if s is None:
        return dict(ok=False, mensaje=f'No encontré tiendas.parquet en {c} ni en {c / "silver"}.')
    req = ['sellout_semanal.parquet', 'tiendas.parquet', 'productos_sellout.parquet']
    opc = ['sellin_semanal.parquet', 'productos_sellin.parquet']
    faltan = [n for n in req if not (s / n).exists()]
    if faltan:
        return dict(ok=False, silver=str(s), mensaje='Faltan archivos obligatorios: ' + ', '.join(faltan))
    sin = [n for n in opc if not (s / n).exists()]
    return dict(ok=True, silver=str(s), mensaje='Carpeta lista' + (f' (sin opcionales: {", ".join(sin)})' if sin else ' (con sell-in)'))


def error_del_notebook(ruta):
    try:
        nb = json.loads(Path(ruta).read_text(encoding='utf-8'))
        for c in nb['cells']:
            for o in c.get('outputs', []):
                if o.get('output_type') == 'error':
                    return f"{o['ename']}: {o['evalue']}"
    except Exception:
        pass
    return None


def correr(carpeta):
    global PROC
    PROGRESO.mkdir(parents=True, exist_ok=True)
    for f in [*PROGRESO.glob('red_*.json'), PROGRESO / 'estado.json']:
        f.unlink(missing_ok=True)
    salida = PROGRESO / 'ultimo_ejecutado.ipynb'
    env = {**os.environ, 'RED_CARPETA_DATOS': carpeta, 'RED_PROGRESO_DIR': str(PROGRESO), 'PYTHONIOENCODING': 'utf-8'}
    extra = dict(creationflags=subprocess.CREATE_NEW_PROCESS_GROUP) if os.name == 'nt' else dict(start_new_session=True)
    log = open(PROGRESO / 'log.txt', 'w', encoding='utf-8')
    PROC = subprocess.Popen([sys.executable, '-c', EJECUTOR, str(NOTEBOOK), str(salida), str(RAIZ)],
                            cwd=RAIZ, env=env, stdout=log, stderr=subprocess.STDOUT, **extra)
    codigo = PROC.wait()
    log.close()
    with CANDADO:
        TRABAJO['fin'] = time.time()
        if TRABAJO['estado'] == 'cancelando':
            TRABAJO['estado'] = 'cancelado'
        elif codigo == 0:
            TRABAJO['estado'] = 'listo'
        else:
            TRABAJO['estado'] = 'error'
            TRABAJO['error'] = error_del_notebook(salida) or 'El notebook terminó con error; revisa ejecuciones/_progreso/log.txt.'
    PROC = None


def lanzar(carpeta):
    r = revisar(carpeta)
    if not r['ok']:
        return dict(ok=False, mensaje=r['mensaje'])
    with CANDADO:
        if TRABAJO['estado'] in ('corriendo', 'cancelando'):
            return dict(ok=False, mensaje='Ya hay un recálculo en curso.')
        TRABAJO.clear()
        TRABAJO.update(estado='corriendo', inicio=time.time(), carpeta=r['silver'])
    threading.Thread(target=correr, args=(r['silver'],), daemon=True).start()
    return dict(ok=True)


def cancelar():
    with CANDADO:
        if TRABAJO['estado'] != 'corriendo' or PROC is None:
            return dict(ok=False, mensaje='No hay nada en curso.')
        TRABAJO['estado'] = 'cancelando'
    if os.name == 'nt':   # termina el proceso y el kernel que abrió
        subprocess.run(['taskkill', '/F', '/T', '/PID', str(PROC.pid)], capture_output=True)
    else:
        os.killpg(PROC.pid, signal.SIGTERM)
    return dict(ok=True)


def estado():
    with CANDADO:
        e = dict(TRABAJO)
    if e['estado'] != 'libre':
        try:
            e.update(json.loads((PROGRESO / 'estado.json').read_text(encoding='utf-8')))
        except Exception:
            pass
        e['segundos'] = round(e.get('fin', time.time()) - e['inicio'], 1)
    e['defecto'] = str(DEFECTO)
    return e


class Manejador(SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=str(SITIO), **k)

    def log_message(self, fmt, *args):
        pass

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def _json(self, obj, code=200):
        b = json.dumps(obj, ensure_ascii=False).encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def _cuerpo(self):
        n = int(self.headers.get('Content-Length') or 0)
        try:
            return json.loads(self.rfile.read(n) or b'{}')
        except ValueError:
            return {}

    def do_GET(self):
        ruta = urlparse(self.path).path
        if ruta == '/api/estado':
            return self._json(estado())
        if ruta == '/api/red':   # instantánea n de la red (posiciones, colores y líneas de una etapa)
            try:
                n = int(parse_qs(urlparse(self.path).query).get('v', ['0'])[0])
            except ValueError:
                return self.send_error(400)
            f = PROGRESO / f'red_{n}.json'
            if not f.exists():
                return self.send_error(404)
            b = f.read_bytes()
            self.send_response(200)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self.send_header('Content-Length', str(len(b)))
            self.end_headers()
            return self.wfile.write(b)
        return super().do_GET()

    def do_POST(self):
        ruta = urlparse(self.path).path
        q = self._cuerpo()
        if ruta == '/api/recalcular':
            return self._json(lanzar(q.get('carpeta') or None))
        if ruta == '/api/cancelar':
            return self._json(cancelar())
        if ruta == '/api/revisar':
            return self._json(revisar(q.get('carpeta') or None))
        if ruta == '/api/elegir':
            ini = q.get('carpeta') or str(DEFECTO if DEFECTO.exists() else RAIZ)
            r = subprocess.run([sys.executable, '-c', ELEGIR, ini], capture_output=True, text=True, timeout=600)
            c = r.stdout.strip()
            return self._json(dict(carpeta=c, **(revisar(c) if c else dict(ok=False, mensaje='No se eligió carpeta.'))))
        self.send_error(404)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--puerto', type=int, default=8765)
    ap.add_argument('--sin-navegador', action='store_true')
    a = ap.parse_args()
    assert NOTEBOOK.exists(), f'No encontré {NOTEBOOK}'
    srv = ThreadingHTTPServer(('127.0.0.1', a.puerto), Manejador)
    url = f'http://127.0.0.1:{a.puerto}/'
    print(f'Sitio en {url}  (Ctrl+C para detener)')
    if not a.sin_navegador:
        webbrowser.open(url)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == '__main__':
    main()
