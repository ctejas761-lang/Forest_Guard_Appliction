from http.server import SimpleHTTPRequestHandler, HTTPServer
from urllib.parse import urlparse, parse_qs, unquote
from pathlib import Path
import base64
import hashlib
import hmac
import json
import os
import secrets
import threading
import time

ROOT_DIR = Path(__file__).resolve().parent.parent
PORT = 3000
USERS_FILE = ROOT_DIR / "data" / "users.json"
AUTH_SECRET_FILE = ROOT_DIR / "data" / ".auth_secret"
USER_STORE_LOCK = threading.Lock()
TOKEN_TTL_SECONDS = 60 * 60 * 24 * 30  # 30 days for field offline continuity

ALLOWED_GEOJSON_FILES = {
    "data/boundaries/Division_outer.geojson",
    "data/boundaries/Range_Json.geojson",
    "data/boundaries/Round_File.geojson",
    "data/boundaries/Beat_Boundary.geojson",
    "data/boundaries/Comparment_Modify1.geojson",
    "data/boundaries/Central_Chanda_Village.geojson",
    "data/boundaries/Village_file_1.geojson",
    "data/boundaries/firewatchtower.geojson",
    "data/boundaries/Jogapur_Safari_Route.geojson",
    "data/boundaries/karwa_Safari_Route_Demo.geojson",
    "data/boundaries/FDCM.geojson",
    "data/boundaries/Kanhargaon WLS.geojson",
    "data/boundaries/Tendu_Unit.geojson",
    "data/boundaries/Stream_Network.geojson",
    "data/boundaries/Waterbody.geojson",
    "data/boundaries/Waterbody_cc.geojson",
    "data/boundaries/Range office Headquarters.geojson",
    "data/boundaries/Round_Office_Headquarters.sbx.geojson",
    "data/boundaries/Rest House.geojson",
    "data/boundaries/Soil_Depth.geojson",
    "data/boundaries/Soil_Erosion.geojson",
    "data/boundaries/Soil_Slope.geojson",
    "data/boundaries/Soil_Productivity.geojson",
    "data/boundaries/Soil_Texture.geojson",
    "data/boundaries/AWC_Coupe.geojson",
    "data/boundaries/FDWC_Coupe.geojson",
    "data/boundaries/SCI_Coupe.geojson",
    "data/boundaries/IWC_Coupe.geojson",
    "data/boundaries/OTPL_Coupe.geojson",
    "data/boundaries/IWC.geojson",
    "data/boundaries/FWC.geojson",
    "data/boundaries/SCL.geojson",
    "data/boundaries/OTPL.geojson",
}
HIDDEN_FILES = {"server.py", "package.json", "package-lock.json", "data/users.json", "data/.auth_secret"}


def _get_auth_secret() -> bytes:
    AUTH_SECRET_FILE.parent.mkdir(parents=True, exist_ok=True)
    if AUTH_SECRET_FILE.exists():
        raw = AUTH_SECRET_FILE.read_bytes().strip()
        if raw:
            return raw
    secret = secrets.token_hex(32).encode("utf-8")
    AUTH_SECRET_FILE.write_bytes(secret)
    return secret


def _hash_password(password: str, salt_hex: str | None = None) -> tuple[str, str]:
    salt = bytes.fromhex(salt_hex) if salt_hex else os.urandom(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, 120000)
    return salt.hex(), digest.hex()


def _verify_password(password: str, salt_hex: str, expected_hash_hex: str) -> bool:
    _, computed_hex = _hash_password(password, salt_hex)
    return hmac.compare_digest(computed_hex, expected_hash_hex)


def _create_token(user: dict) -> str:
    payload = {
        "sub": user["username"],
        "name": user.get("fullName", user["username"]),
        "designation": user.get("designation", "Forest Guard"),
        "exp": int(time.time()) + TOKEN_TTL_SECONDS,
    }
    payload_b64 = base64.urlsafe_b64encode(json.dumps(payload, separators=(",", ":")).encode("utf-8")).rstrip(b"=").decode("ascii")
    sig = hmac.new(_get_auth_secret(), payload_b64.encode("ascii"), hashlib.sha256).digest()
    sig_b64 = base64.urlsafe_b64encode(sig).rstrip(b"=").decode("ascii")
    return f"{payload_b64}.{sig_b64}"


def _verify_token(token: str) -> dict | None:
    if not token or "." not in token:
        return None
    try:
        payload_b64, sig_b64 = token.split(".", 1)
        expected_sig = hmac.new(_get_auth_secret(), payload_b64.encode("ascii"), hashlib.sha256).digest()
        expected_b64 = base64.urlsafe_b64encode(expected_sig).rstrip(b"=").decode("ascii")
        if not hmac.compare_digest(sig_b64, expected_b64):
            return None
        padded = payload_b64 + "=" * (-len(payload_b64) % 4)
        payload = json.loads(base64.urlsafe_b64decode(padded).decode("utf-8"))
        if payload.get("exp", 0) < int(time.time()):
            return None
        return payload
    except Exception:
        return None


def _load_users() -> dict:
    USERS_FILE.parent.mkdir(parents=True, exist_ok=True)
    if not USERS_FILE.exists():
        return {}
    try:
        with USERS_FILE.open("r", encoding="utf-8") as f:
            data = json.load(f)
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def _save_users(users: dict) -> None:
    USERS_FILE.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = USERS_FILE.with_suffix(".json.tmp")
    with tmp_path.open("w", encoding="utf-8") as f:
        json.dump(users, f, indent=2)
    tmp_path.replace(USERS_FILE)


class ApiRequestHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT_DIR), **kwargs)

    def guess_type(self, path):
        if path.lower().endswith(".webmanifest"):
            return "application/manifest+json"
        return super().guess_type(path)

    def _send_json(self, status_code: int, payload: dict):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _read_json_body(self) -> dict | None:
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            return None
        if length <= 0 or length > 65536:
            return None
        try:
            raw = self.rfile.read(length)
            data = json.loads(raw.decode("utf-8"))
            return data if isinstance(data, dict) else None
        except Exception:
            return None

    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path == "/":
            self.path = "/index_2.html"
            return super().do_GET()

        if parsed.path == "/api/geojson":
            return self.handle_geojson_api(parsed)

        if parsed.path == "/api/auth/me":
            return self.handle_auth_me()

        normalized_path = parsed.path.lstrip("/")
        if (
            normalized_path in HIDDEN_FILES
            or normalized_path.startswith("data/users")
            or normalized_path.startswith("data/.")
            or normalized_path.endswith((".geojson", ".py"))
        ):
            self.send_error(404, "Not found")
            return

        return super().do_GET()

    def do_POST(self):
        parsed = urlparse(self.path)
        if parsed.path == "/api/auth/login":
            return self.handle_auth_login()
        if parsed.path == "/api/auth/register":
            return self.handle_auth_register()
        self._send_json(404, {"error": "Endpoint not found"})

    def handle_auth_register(self):
        body = self._read_json_body()
        if not body:
            return self._send_json(400, {"error": "Invalid JSON body"})

        username = str(body.get("username", "")).strip().lower()
        password = str(body.get("password", ""))
        full_name = str(body.get("fullName", "")).strip() or username
        designation = str(body.get("designation", "")).strip() or "Forest Guard"

        if len(username) < 2 or len(username) > 40:
            return self._send_json(400, {"error": "Guard ID / username must be 2-40 characters."})
        if len(password) < 4:
            return self._send_json(400, {"error": "Password / PIN must be at least 4 characters."})

        with USER_STORE_LOCK:
            users = _load_users()
            if username in users:
                return self._send_json(409, {"error": "This Guard ID is already registered. Please sign in."})
            salt_hex, hash_hex = _hash_password(password)
            user_record = {
                "username": username,
                "fullName": full_name[:80],
                "designation": designation[:80],
                "salt": salt_hex,
                "passwordHash": hash_hex,
                "createdAt": int(time.time()),
            }
            users[username] = user_record
            _save_users(users)

        token = _create_token(user_record)
        return self._send_json(201, {
            "token": token,
            "user": {
                "username": user_record["username"],
                "fullName": user_record["fullName"],
                "designation": user_record["designation"],
            },
        })

    def handle_auth_login(self):
        body = self._read_json_body()
        if not body:
            return self._send_json(400, {"error": "Invalid JSON body"})

        username = str(body.get("username", "")).strip().lower()
        password = str(body.get("password", ""))
        if not username or not password:
            return self._send_json(400, {"error": "Guard ID and password are required."})

        with USER_STORE_LOCK:
            users = _load_users()
            user_record = users.get(username)

        if not user_record or not _verify_password(password, user_record["salt"], user_record["passwordHash"]):
            return self._send_json(401, {"error": "Invalid Guard ID or password."})

        token = _create_token(user_record)
        return self._send_json(200, {
            "token": token,
            "user": {
                "username": user_record["username"],
                "fullName": user_record["fullName"],
                "designation": user_record["designation"],
            },
        })

    def handle_auth_me(self):
        auth_header = self.headers.get("Authorization", "")
        token = auth_header[7:].strip() if auth_header.startswith("Bearer ") else ""
        payload = _verify_token(token)
        if not payload:
            return self._send_json(401, {"error": "Unauthorized"})
        return self._send_json(200, {
            "user": {
                "username": payload["sub"],
                "fullName": payload.get("name", payload["sub"]),
                "designation": payload.get("designation", "Forest Guard"),
            }
        })

    def handle_geojson_api(self, parsed):
        query = parse_qs(parsed.query)
        file_name = query.get("file", [""])[0]
        file_name = unquote(file_name)

        if file_name not in ALLOWED_GEOJSON_FILES:
            self.send_error(404, "GeoJSON file not found")
            return

        file_path = ROOT_DIR / file_name
        if not file_path.exists() or not file_path.is_file():
            self.send_error(404, "GeoJSON file not found")
            return

        try:
            with file_path.open("r", encoding="utf-8") as f:
                payload = json.load(f)
        except Exception as exc:
            self.send_error(500, "Failed to read GeoJSON file")
            return

        response_body = json.dumps(payload).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(response_body)))
        self.end_headers()
        self.wfile.write(response_body)

    def translate_path(self, path):
        if path == "/":
            return str(ROOT_DIR / "index_2.html")
        return super().translate_path(path)


def run(server_class=HTTPServer, handler_class=ApiRequestHandler):
    server_address = ("", PORT)
    httpd = server_class(server_address, handler_class)
    print(f"Serving at http://localhost:{PORT}")
    print("Open the page in a browser and use the API for GeoJSON data.")
    httpd.serve_forever()

if __name__ == "__main__":
    run()
