# Petit serveur local pour Seb Easy DAW.
# Il sert le dossier du projet en réglant deux types MIME que le serveur standard de Python
# ne connaît pas : sans eux, le moteur de la voix parlée (fichiers .mjs et .wasm) refuse de charger.
import http.server, os, sys

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8123
DOSSIER = os.path.dirname(os.path.abspath(__file__))

http.server.SimpleHTTPRequestHandler.extensions_map['.mjs'] = 'text/javascript'
http.server.SimpleHTTPRequestHandler.extensions_map['.wasm'] = 'application/wasm'

class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=DOSSIER, **kw)

    def end_headers(self):
        # pas de cache : on veut toujours la dernière version des fichiers pendant qu'on travaille
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def log_message(self, *a):
        pass

print('Seb Easy DAW sur http://localhost:%d/daw.html' % PORT)
print('Garde cette fenetre ouverte. Ctrl+C pour arreter.')
http.server.HTTPServer(('127.0.0.1', PORT), Handler).serve_forever()
