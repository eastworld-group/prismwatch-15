"""Run the packaged Prismwatch V3 trial on its dedicated loopback address."""
import os
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

BASE = "/prismwatch-playtest/"
ROOT = Path(__file__).resolve().parent
URL = "http://127.0.0.1:4312" + BASE


class Trial(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map,
                      ".js": "text/javascript", ".webmanifest": "application/manifest+json"}

    def list_directory(self, path):
        self.send_error(404)

    def log_message(self, fmt, *args):
        pass


if __name__ == "__main__":
    os.chdir(ROOT)
    if not (ROOT / BASE.strip("/") / "index.html").is_file():
        raise SystemExit("Extract the entire Prismwatch V3 folder first.")
    try:
        server = ThreadingHTTPServer(("127.0.0.1", 4312), Trial)
    except OSError:
        raise SystemExit("Port 4312 is in use. Close the previous playtest before starting another.")
    with server:
        print(f"Prismwatch V3 is running at {URL}\nPress Ctrl+C here to stop.")
        webbrowser.open(URL)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
