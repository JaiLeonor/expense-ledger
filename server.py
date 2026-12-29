"""Expense Ledger - local program.

Serves ledger.html at http://127.0.0.1:<port>/ and saves every change to
expenses.json in this folder. Uses only Python's standard library (3.8+).
A dated copy of expenses.json is kept in the backups folder each day you run it.

Start it by double-clicking "Start Ledger" (Windows) or "Start Ledger.command" (Mac).
Stop it by closing its window (or pressing Ctrl+C in it).
"""

import json
import os
import shutil
import sys
import threading
import uuid
import webbrowser
from datetime import date
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))
DATA_FILE = os.path.join(HERE, "expenses.json")
PAGE_FILE = os.path.join(HERE, "ledger.html")
BACKUP_DIR = os.path.join(HERE, "backups")
KEEP_BACKUPS = 30
PORTS = range(8765, 8776)

EXPENSE_FIELDS = {"date", "amount", "description", "category", "kind", "note",
                  "budgetMonth", "createdAt", "editedAt", "example"}
SETTINGS_FIELDS = {"budget", "weeklyBudget", "monthlyNeeds", "monthlyWants"}
MAX_BODY = 64 * 1024

lock = threading.Lock()


# ---------- storage ----------

def load():
    if not os.path.exists(DATA_FILE):
        return {"version": 1, "settings": {}, "expenses": []}
    with open(DATA_FILE, "r", encoding="utf-8") as f:
        data = json.load(f)
    data.setdefault("settings", {})
    data.setdefault("expenses", [])
    return data


def save(data):
    """Write to a temp file first, then swap it in, so a crash never leaves a half-written file."""
    tmp = DATA_FILE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)
        f.flush()
        os.fsync(f.fileno())
    os.replace(tmp, DATA_FILE)


def daily_backup():
    if not os.path.exists(DATA_FILE):
        return
    os.makedirs(BACKUP_DIR, exist_ok=True)
    target = os.path.join(BACKUP_DIR, "expenses-%s.json" % date.today().isoformat())
    if not os.path.exists(target):
        shutil.copy2(DATA_FILE, target)
    old = sorted(n for n in os.listdir(BACKUP_DIR) if n.startswith("expenses-") and n.endswith(".json"))
    for name in old[:-KEEP_BACKUPS]:
        os.remove(os.path.join(BACKUP_DIR, name))


# ---------- validation ----------

def clean_expense(body, partial=False):
    if not isinstance(body, dict):
        raise ValueError("expected an object")
    rec = {k: v for k, v in body.items() if k in EXPENSE_FIELDS}
    if not partial or "date" in rec:
        d = rec.get("date")
        if not (isinstance(d, str) and len(d) == 10 and d[4] == "-" and d[7] == "-"):
            raise ValueError("date must be yyyy-mm-dd")
    if not partial or "amount" in rec:
        a = rec.get("amount")
        if isinstance(a, bool) or not isinstance(a, (int, float)) or not a > 0:
            raise ValueError("amount must be a number above zero")
    for k in ("description", "category", "kind", "note", "budgetMonth"):
        if k in rec and not isinstance(rec[k], str):
            raise ValueError(k + " must be text")
    return rec


def clean_settings(body):
    if not isinstance(body, dict):
        raise ValueError("expected an object")
    out = {}
    for k, v in body.items():
        if k in SETTINGS_FIELDS:
            if isinstance(v, bool) or not isinstance(v, (int, float)) or v < 0:
                raise ValueError(k + " must be a number")
            out[k] = v
    return out


# ---------- HTTP ----------

class Handler(BaseHTTPRequestHandler):
    server_version = "ExpenseLedger/1"

    def log_message(self, fmt, *args):  # keep the window quiet
        pass

    def allowed(self):
        """Only answer this computer's own browser tab (blocks other websites from reaching the ledger)."""
        port = self.server.server_address[1]
        hosts = {"127.0.0.1:%d" % port, "localhost:%d" % port}
        if self.headers.get("Host") not in hosts:
            return False
        origin = self.headers.get("Origin")
        if origin and origin not in {"http://" + h for h in hosts}:
            return False
        return True

    def send(self, code, payload=None, ctype="application/json; charset=utf-8", raw=None):
        body = raw if raw is not None else (json.dumps(payload, ensure_ascii=False).encode("utf-8") if payload is not None else b"")
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(body)

    def read_json(self):
        if "application/json" not in (self.headers.get("Content-Type") or ""):
            raise ValueError("expected JSON")
        n = int(self.headers.get("Content-Length") or 0)
        if n > MAX_BODY:
            raise ValueError("request too large")
        return json.loads(self.rfile.read(n) or b"null")

    def route(self, method):
        if not self.allowed():
            return self.send(403, {"error": "forbidden"})
        path = self.path.split("?", 1)[0]
        try:
            if method == "GET" and path in ("/", "/index.html", "/ledger.html"):
                with open(PAGE_FILE, "rb") as f:
                    return self.send(200, raw=f.read(), ctype="text/html; charset=utf-8")
            if method == "GET" and path == "/api/data":
                with lock:
                    return self.send(200, load())
            if method == "PUT" and path == "/api/settings":
                body = clean_settings(self.read_json())
                with lock:
                    data = load()
                    data["settings"].update(body)
                    save(data)
                    return self.send(200, data["settings"])
            if method == "POST" and path == "/api/expenses":
                rec = clean_expense(self.read_json())
                rec["id"] = uuid.uuid4().hex[:20]
                with lock:
                    data = load()
                    data["expenses"].append(rec)
                    save(data)
                return self.send(201, rec)
            if path.startswith("/api/expenses/") and method in ("PATCH", "DELETE"):
                eid = path.rsplit("/", 1)[1]
                with lock:
                    data = load()
                    rec = next((x for x in data["expenses"] if x.get("id") == eid), None)
                    if rec is None:
                        return self.send(404, {"error": "not found"})
                    if method == "DELETE":
                        data["expenses"].remove(rec)
                        save(data)
                        return self.send(200, {"ok": True})
                    rec.update(clean_expense(self.read_json(), partial=True))
                    save(data)
                    return self.send(200, rec)
            return self.send(404, {"error": "not found"})
        except ValueError as e:
            return self.send(400, {"error": str(e)})
        except Exception as e:  # report, but keep the program running
            print("Error:", e, file=sys.stderr)
            return self.send(500, {"error": "the ledger could not save that"})

    def do_GET(self):
        self.route("GET")

    def do_POST(self):
        self.route("POST")

    def do_PUT(self):
        self.route("PUT")

    def do_PATCH(self):
        self.route("PATCH")

    def do_DELETE(self):
        self.route("DELETE")


def main():
    try:
        load()
    except Exception as e:
        print("expenses.json could not be read (%s)." % e)
        print("Restore a copy from the backups folder, then start again.")
        input("Press Enter to close.")
        return
    daily_backup()
    server = None
    for port in PORTS:
        try:
            server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
            break
        except OSError:
            continue
    if server is None:
        print("No free port between %d and %d. Close other copies of the ledger and try again." % (PORTS[0], PORTS[-1]))
        input("Press Enter to close.")
        return
    url = "http://127.0.0.1:%d/" % server.server_address[1]
    print("Expense Ledger is running at", url)
    print("Your data is saved in:", DATA_FILE)
    print("Keep this window open while you use the ledger. Close it to stop.")
    if "--no-browser" not in sys.argv:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
