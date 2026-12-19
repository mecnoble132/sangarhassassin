# Local server for Rooftop Shade: serves this folder on http://localhost:8000 (or the port you give).
# Like "python -m http.server", but with a longer connection queue (the page loads about 70 files
# at once, and the default queue of 5 makes some of them fail on Windows) and no browser caching.
import http.server, os, sys

class NoCache(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

class Server(http.server.ThreadingHTTPServer):
    request_queue_size = 128

os.chdir(os.path.dirname(os.path.abspath(__file__)))
port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
print(f'Serving on http://localhost:{port} (Ctrl+C to stop)')
Server(('127.0.0.1', port), NoCache).serve_forever()
