from http.server import SimpleHTTPRequestHandler, HTTPServer
from urllib.parse import urlparse, parse_qs, unquote, urlencode
from urllib.request import Request as UrlRequest, urlopen
from pathlib import Path
import base64
import csv
import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
import threading
import time
import xml.etree.ElementTree as ET
import zipfile

ROOT_DIR = Path(__file__).resolve().parent.parent
PORT = int(os.environ.get("PORT", "3000"))
DATASHEET_DIR = ROOT_DIR / "User login datasheet"
AUTH_DB_FILE = ROOT_DIR / "data" / "users_auth.db"
AUTH_SECRET_FILE = ROOT_DIR / "data" / ".auth_secret"
DB_LOCK = threading.Lock()
TOKEN_TTL_SECONDS = 60 * 60 * 24 * 30  # 30 days for offline field continuity
OTP_TTL_SECONDS = 300  # 5 minutes
OTP_MAX_ATTEMPTS = 5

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
HIDDEN_FILES = {"server.py", "package.json", "package-lock.json", "data/users.json", "data/.auth_secret", "data/users_auth.db"}


def _get_auth_secret() -> bytes:
    AUTH_SECRET_FILE.parent.mkdir(parents=True, exist_ok=True)
    if AUTH_SECRET_FILE.exists():
        raw = AUTH_SECRET_FILE.read_bytes().strip()
        if raw:
            return raw
    secret = secrets.token_hex(32).encode("utf-8")
    AUTH_SECRET_FILE.write_bytes(secret)
    return secret


def _hash_otp(otp: str, salt_hex: str | None = None) -> tuple[str, str]:
    salt = bytes.fromhex(salt_hex) if salt_hex else os.urandom(16)
    digest = hashlib.pbkdf2_hmac("sha256", otp.encode("utf-8"), salt, 40000)
    return salt.hex(), digest.hex()


def _verify_otp_hash(otp: str, salt_hex: str, expected_hash_hex: str) -> bool:
    _, computed_hex = _hash_otp(otp, salt_hex)
    return hmac.compare_digest(computed_hex, expected_hash_hex)


def _create_token(user: dict) -> str:
    payload = {
        "sub": user["mobile"],
        "mobile": user["mobile"],
        "name": user.get("fullName", user["mobile"]),
        "designation": user.get("designation", "Forest Guard"),
        "division": user.get("division", ""),
        "range": user.get("range", ""),
        "round": user.get("round", ""),
        "beat": user.get("beat", ""),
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


def _normalize_mobile(raw) -> str:
    if raw is None:
        return ""
    text = str(raw).strip()
    if not text:
        return ""
    if re.fullmatch(r"\d+(\.\d+)?([eE][+-]?\d+)?", text):
        try:
            text = str(int(round(float(text))))
        except Exception:
            pass
    digits = re.sub(r"\D", "", text)
    if len(digits) == 12 and digits.startswith("91"):
        digits = digits[2:]
    elif len(digits) == 11 and digits.startswith("0"):
        digits = digits[1:]
    elif len(digits) > 10 and digits.startswith("91"):
        digits = digits[-10:]
    if len(digits) > 12:
        m = re.search(r"(?:\+?91[\s-]*)?([6-9]\d{9})\b", text)
        if m:
            return m.group(1)
    return digits


def _col_ref_to_index(cell_ref: str) -> int:
    letters = "".join(ch for ch in cell_ref if ch.isalpha()).upper()
    idx = 0
    for ch in letters:
        idx = idx * 26 + (ord(ch) - ord("A") + 1)
    return max(0, idx - 1)


def _matrix_to_objects(rows_matrix: list[list[str]]) -> list[dict]:
    if not rows_matrix:
        return []
    header_keywords = ("mobile", "phone", "contact", "whatsapp", "mob", "cell", "number", "mo_no", "ph_no", "name", "guard")
    header_row_idx = -1
    for r in range(min(len(rows_matrix), 10)):
        joined = [re.sub(r"[^a-z0-9]+", "_", str(c or "").lower()) for c in rows_matrix[r]]
        if any(any(k in cell for k in header_keywords) for cell in joined):
            header_row_idx = r
            break

    if header_row_idx == -1:
        return [{f"col_{idx}": val or "" for idx, val in enumerate(row)} for row in rows_matrix]

    headers = [str(h or "").strip() for h in rows_matrix[header_row_idx]]
    records = []
    for raw_row in rows_matrix[header_row_idx + 1:]:
        rec = {}
        for i, header in enumerate(headers):
            key = header or f"col_{i}"
            rec[key] = raw_row[i] if i < len(raw_row) else ""
        for i in range(len(headers), len(raw_row)):
            if raw_row[i]:
                rec[f"col_{i}"] = raw_row[i]
        records.append(rec)
    return records


def _read_xlsx_rows(file_path: Path) -> list[dict]:
    all_records: list[dict] = []
    with zipfile.ZipFile(file_path, "r") as zf:
        shared_strings: list[str] = []
        if "xl/sharedStrings.xml" in zf.namelist():
            ss_root = ET.fromstring(zf.read("xl/sharedStrings.xml"))
            for si in ss_root.iter():
                if si.tag.endswith("}si") or si.tag == "si":
                    parts = [t.text or "" for t in si.iter() if t.tag.endswith("}t") or t.tag == "t"]
                    shared_strings.append("".join(parts))

        sheet_names = sorted(
            n for n in zf.namelist()
            if n.startswith("xl/worksheets/sheet") and n.endswith(".xml")
        )
        if not sheet_names:
            return []

        for sheet_name in sheet_names:
            rows_matrix: list[list[str]] = []
            ws_root = ET.fromstring(zf.read(sheet_name))
            for row_el in ws_root.iter():
                if not (row_el.tag.endswith("}row") or row_el.tag == "row"):
                    continue
                row_vals: dict[int, str] = {}
                max_col = -1
                for cell in row_el:
                    if not (cell.tag.endswith("}c") or cell.tag == "c"):
                        continue
                    ref = cell.attrib.get("r", "")
                    col_idx = _col_ref_to_index(ref) if ref else (max_col + 1)
                    max_col = max(max_col, col_idx)
                    cell_type = cell.attrib.get("t", "")
                    val_text = ""

                    if cell_type == "inlineStr":
                        val_text = "".join(t.text or "" for t in cell.iter() if t.tag.endswith("}t") or t.tag == "t")
                    else:
                        v_el = next((c for c in cell if c.tag.endswith("}v") or c.tag == "v"), None)
                        raw_val = v_el.text if v_el is not None and v_el.text is not None else ""
                        if cell_type == "s" and raw_val.isdigit():
                            s_idx = int(raw_val)
                            val_text = shared_strings[s_idx] if s_idx < len(shared_strings) else ""
                        else:
                            val_text = raw_val
                    row_vals[col_idx] = str(val_text).strip()

                if row_vals:
                    row_list = [row_vals.get(i, "") for i in range(max_col + 1)]
                    if any(cell != "" for cell in row_list):
                        rows_matrix.append(row_list)
            all_records.extend(_matrix_to_objects(rows_matrix))
    return all_records


def _read_csv_rows(file_path: Path) -> list[dict]:
    with file_path.open("r", encoding="utf-8-sig", newline="") as f:
        sample = f.read(2048)
        f.seek(0)
        delimiter = "\t" if ("\t" in sample and "," not in sample) else (";" if (";" in sample and "," not in sample) else ",")
        rows_matrix = [[cell.strip() for cell in row] for row in csv.reader(f, delimiter=delimiter) if any(cell.strip() for cell in row)]
        return _matrix_to_objects(rows_matrix)


def _read_json_rows(file_path: Path) -> list[dict]:
    with file_path.open("r", encoding="utf-8") as f:
        data = json.load(f)
    if isinstance(data, list):
        return [item for item in data if isinstance(item, dict)]
    if isinstance(data, dict):
        if isinstance(data.get("users"), list):
            return [item for item in data["users"] if isinstance(item, dict)]
        return [dict(v, mobile=k) if isinstance(v, dict) else {"mobile": k} for k, v in data.items()]
    return []


def _extract_field(norm_row: dict[str, str], candidates: tuple[str, ...]) -> str:
    for cand in candidates:
        for key, val in norm_row.items():
            if key == cand or cand in key:
                if str(val).strip():
                    return str(val).strip()
    return ""


def _ensure_datasheet_dir_ready() -> None:
    DATASHEET_DIR.mkdir(parents=True, exist_ok=True)
    supported = [
        p for p in DATASHEET_DIR.iterdir()
        if p.is_file() and p.suffix.lower() in {".csv", ".xlsx", ".json"}
    ]
    if not supported:
        starter = DATASHEET_DIR / "authorized_users.csv"
        with starter.open("w", encoding="utf-8", newline="") as f:
            writer = csv.writer(f)
            writer.writerow(["Mobile", "Name", "Designation", "Division", "Range", "Round", "Beat", "Status"])


def _get_db_connection() -> sqlite3.Connection:
    AUTH_DB_FILE.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(AUTH_DB_FILE))
    conn.row_factory = sqlite3.Row
    return conn


def _init_db() -> None:
    with DB_LOCK:
        with _get_db_connection() as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS authorized_users (
                    mobile TEXT PRIMARY KEY,
                    full_name TEXT NOT NULL,
                    designation TEXT NOT NULL DEFAULT 'Forest Guard',
                    division TEXT NOT NULL DEFAULT '',
                    range_name TEXT NOT NULL DEFAULT '',
                    round_name TEXT NOT NULL DEFAULT '',
                    beat_name TEXT NOT NULL DEFAULT '',
                    status TEXT NOT NULL DEFAULT 'active',
                    source_file TEXT NOT NULL DEFAULT '',
                    synced_at INTEGER NOT NULL
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS otp_requests (
                    mobile TEXT PRIMARY KEY,
                    otp_hash TEXT NOT NULL,
                    salt TEXT NOT NULL,
                    expires_at INTEGER NOT NULL,
                    attempts INTEGER NOT NULL DEFAULT 0,
                    created_at INTEGER NOT NULL
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS login_logs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    mobile TEXT NOT NULL,
                    full_name TEXT NOT NULL DEFAULT '',
                    status TEXT NOT NULL,
                    event_time INTEGER NOT NULL
                )
                """
            )
            conn.commit()


def sync_datasheet_to_db() -> int:
    _ensure_datasheet_dir_ready()
    _init_db()

    parsed_users: dict[str, dict] = {}
    sheet_files = sorted(
        (p for p in DATASHEET_DIR.rglob("*") if p.is_file() and p.suffix.lower() in {".csv", ".tsv", ".txt", ".xlsx", ".json"}),
        key=lambda p: p.name.lower(),
    )

    for sheet_path in sheet_files:
        try:
            ext = sheet_path.suffix.lower()
            if ext in {".csv", ".tsv", ".txt"}:
                rows = _read_csv_rows(sheet_path)
            elif ext == ".xlsx":
                rows = _read_xlsx_rows(sheet_path)
            else:
                rows = _read_json_rows(sheet_path)
        except Exception as exc:
            print(f"[Auth Datasheet] Skipping {sheet_path.name}: {exc}")
            continue

        for raw_row in rows:
            norm_row = {re.sub(r"[^a-z0-9]+", "_", str(k).strip().lower()).strip("_"): str(v or "").strip() for k, v in raw_row.items() if k is not None}
            raw_mobile = _extract_field(norm_row, ("mobile", "mobile_number", "mobile_no", "phone", "phone_number", "contact", "whatsapp", "mob", "mo_no", "ph_no", "cell", "number"))
            mobile = _normalize_mobile(raw_mobile)
            if len(mobile) < 10:
                for val in norm_row.values():
                    cand = _normalize_mobile(val)
                    if re.fullmatch(r"[6-9]\d{9}", cand):
                        mobile = cand
                        break
            if len(mobile) < 10:
                continue

            full_name = _extract_field(norm_row, ("full_name", "fullname", "guard_name", "employee_name", "user_name", "name")) or f"Guard {mobile[-4:]}"
            designation = _extract_field(norm_row, ("designation", "role", "post", "rank")) or "Forest Guard"
            division = _extract_field(norm_row, ("division", "div"))
            range_name = _extract_field(norm_row, ("range", "range_name"))
            round_name = _extract_field(norm_row, ("round", "round_name"))
            beat_name = _extract_field(norm_row, ("beat", "beat_name"))
            status = (_extract_field(norm_row, ("status", "active", "permission", "allowed", "enabled")) or "active").lower()

            parsed_users[mobile] = {
                "mobile": mobile,
                "full_name": full_name[:80],
                "designation": designation[:80],
                "division": division[:80],
                "range_name": range_name[:80],
                "round_name": round_name[:80],
                "beat_name": beat_name[:80],
                "status": status[:30],
                "source_file": sheet_path.name,
            }

    now_ts = int(time.time())
    with DB_LOCK:
        with _get_db_connection() as conn:
            # Replace sheet-synced users so removals from datasheet take effect immediately
            conn.execute("DELETE FROM authorized_users WHERE source_file != 'manual_db'")
            for u in parsed_users.values():
                conn.execute(
                    """
                    INSERT INTO authorized_users (
                        mobile, full_name, designation, division, range_name, round_name, beat_name, status, source_file, synced_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(mobile) DO UPDATE SET
                        full_name = excluded.full_name,
                        designation = excluded.designation,
                        division = excluded.division,
                        range_name = excluded.range_name,
                        round_name = excluded.round_name,
                        beat_name = excluded.beat_name,
                        status = excluded.status,
                        source_file = excluded.source_file,
                        synced_at = excluded.synced_at
                    """,
                    (
                        u["mobile"],
                        u["full_name"],
                        u["designation"],
                        u["division"],
                        u["range_name"],
                        u["round_name"],
                        u["beat_name"],
                        u["status"],
                        u["source_file"],
                        now_ts,
                    ),
                )
            conn.commit()
    return len(parsed_users)


def _find_authorized_user(mobile: str) -> dict | None:
    sync_datasheet_to_db()
    with DB_LOCK:
        with _get_db_connection() as conn:
            row = conn.execute("SELECT * FROM authorized_users WHERE mobile = ?", (mobile,)).fetchone()
            if not row:
                return None
            return {
                "mobile": row["mobile"],
                "fullName": row["full_name"],
                "designation": row["designation"],
                "division": row["division"],
                "range": row["range_name"],
                "round": row["round_name"],
                "beat": row["beat_name"],
                "status": row["status"],
                "sourceFile": row["source_file"],
            }


def _is_user_active(user: dict) -> bool:
    status = str(user.get("status", "active")).strip().lower()
    return status not in {"inactive", "disabled", "blocked", "no", "false", "0", "revoked"}


def _deliver_otp_sms(mobile: str, otp: str, user: dict) -> tuple[str, str | None]:
    provider = os.environ.get("OTP_SMS_PROVIDER", "").strip().lower()
    message = f"Your Central Chanda Forest GIS login OTP is {otp}. Valid for 5 minutes."

    if provider == "fast2sms" and os.environ.get("FAST2SMS_API_KEY"):
        req = UrlRequest(
            "https://www.fast2sms.com/dev/bulkV2",
            data=json.dumps({
                "route": "otp",
                "variables_values": otp,
                "numbers": mobile,
            }).encode("utf-8"),
            headers={
                "authorization": os.environ["FAST2SMS_API_KEY"],
                "Content-Type": "application/json",
            },
            method="POST",
        )
        with urlopen(req, timeout=15) as resp:
            if resp.status < 300:
                return "sms", None

    if provider == "msg91" and os.environ.get("MSG91_AUTH_KEY") and os.environ.get("MSG91_TEMPLATE_ID"):
        req = UrlRequest(
            "https://control.msg91.com/api/v5/otp",
            data=json.dumps({
                "template_id": os.environ["MSG91_TEMPLATE_ID"],
                "mobile": mobile if mobile.startswith("91") else f"91{mobile}",
                "otp": otp,
            }).encode("utf-8"),
            headers={
                "authkey": os.environ["MSG91_AUTH_KEY"],
                "Content-Type": "application/json",
            },
            method="POST",
        )
        with urlopen(req, timeout=15) as resp:
            if resp.status < 300:
                return "sms", None

    if provider == "twilio" and os.environ.get("TWILIO_ACCOUNT_SID") and os.environ.get("TWILIO_AUTH_TOKEN") and os.environ.get("TWILIO_FROM_NUMBER"):
        sid = os.environ["TWILIO_ACCOUNT_SID"]
        token = os.environ["TWILIO_AUTH_TOKEN"]
        from_num = os.environ["TWILIO_FROM_NUMBER"]
        to_num = mobile if mobile.startswith("+") else f"+91{mobile}"
        auth_b64 = base64.b64encode(f"{sid}:{token}".encode("utf-8")).decode("ascii")
        body = urlencode({"To": to_num, "From": from_num, "Body": message}).encode("utf-8")
        req = UrlRequest(
            f"https://api.twilio.com/2010-04-01/Accounts/{sid}/Messages.json",
            data=body,
            headers={"Authorization": f"Basic {auth_b64}"},
            method="POST",
        )
        with urlopen(req, timeout=15) as resp:
            if resp.status < 300:
                return "sms", None

    if provider == "webhook" and os.environ.get("OTP_WEBHOOK_URL"):
        req = UrlRequest(
            os.environ["OTP_WEBHOOK_URL"],
            data=json.dumps({"mobile": mobile, "otp": otp, "message": message, "user": user}).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urlopen(req, timeout=15) as resp:
            if resp.status < 300:
                return "sms", None

    # Local / Demo mode when no SMS API provider is configured
    print(f"[OTP DEMO MODE] Authorized user {user.get('fullName')} ({mobile}) -> OTP: {otp}")
    return "demo", otp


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
        if parsed.path in {"/", "/index_2.html"}:
            self.path = "/index.html"
            return super().do_GET()

        if parsed.path == "/api/geojson":
            return self.handle_geojson_api(parsed)

        if parsed.path == "/api/auth/me":
            return self.handle_auth_me()

        normalized_path = unquote(parsed.path).lstrip("/")
        lower_path = normalized_path.lower()
        if (
            normalized_path in HIDDEN_FILES
            or lower_path.startswith("user login datasheet")
            or lower_path.startswith("data/users")
            or lower_path.startswith("data/.")
            or lower_path.endswith((".geojson", ".py", ".db", ".sqlite", ".csv", ".xlsx", ".xls"))
        ):
            self.send_error(404, "Not found")
            return

        return super().do_GET()

    def do_POST(self):
        parsed = urlparse(self.path)
        if parsed.path == "/api/auth/send-otp":
            return self.handle_send_otp()
        if parsed.path == "/api/auth/verify-otp":
            return self.handle_verify_otp()
        self._send_json(404, {"error": "Endpoint not found"})

    def handle_send_otp(self):
        body = self._read_json_body()
        if not body:
            return self._send_json(400, {"error": "Invalid JSON body."})

        mobile = _normalize_mobile(body.get("mobile", ""))
        if len(mobile) < 10:
            return self._send_json(400, {"error": "Enter a valid 10-digit mobile number."})

        user = _find_authorized_user(mobile)
        if not user:
            with DB_LOCK:
                with _get_db_connection() as conn:
                    total_rows = conn.execute("SELECT COUNT(*) FROM authorized_users").fetchone()[0]
            if total_rows == 0:
                return self._send_json(500, {
                    "error": "No mobile numbers were found in User login datasheet. Add a .csv or .xlsx sheet with a Mobile column inside \"User login datasheet/\"."
                })
            return self._send_json(403, {
                "error": "This mobile number is not in the authorized User Login Datasheet. Only permitted mobile numbers can login."
            })

        if not _is_user_active(user):
            return self._send_json(403, {
                "error": "Access for this mobile number is currently inactive. Contact administrator."
            })

        otp = str(secrets.randbelow(900000) + 100000)
        salt_hex, otp_hash = _hash_otp(otp)
        now_ts = int(time.time())

        with DB_LOCK:
            with _get_db_connection() as conn:
                conn.execute(
                    """
                    INSERT INTO otp_requests (mobile, otp_hash, salt, expires_at, attempts, created_at)
                    VALUES (?, ?, ?, ?, 0, ?)
                    ON CONFLICT(mobile) DO UPDATE SET
                        otp_hash = excluded.otp_hash,
                        salt = excluded.salt,
                        expires_at = excluded.expires_at,
                        attempts = 0,
                        created_at = excluded.created_at
                    """,
                    (mobile, otp_hash, salt_hex, now_ts + OTP_TTL_SECONDS, now_ts),
                )
                conn.commit()

        try:
            delivery_mode, demo_otp = _deliver_otp_sms(mobile, otp, user)
        except Exception as exc:
            return self._send_json(502, {"error": f"Failed to send OTP SMS: {exc}"})

        resp_payload = {
            "ok": True,
            "mobile": mobile,
            "maskedMobile": ("*" * max(0, len(mobile) - 4)) + mobile[-4:],
            "fullName": user["fullName"],
            "expiresInSeconds": OTP_TTL_SECONDS,
            "deliveryMode": delivery_mode,
        }
        if demo_otp is not None:
            resp_payload["demoOtp"] = demo_otp
        return self._send_json(200, resp_payload)

    def handle_verify_otp(self):
        body = self._read_json_body()
        if not body:
            return self._send_json(400, {"error": "Invalid JSON body."})

        mobile = _normalize_mobile(body.get("mobile", ""))
        otp = re.sub(r"\D", "", str(body.get("otp", "")).strip())
        if len(mobile) < 10 or len(otp) != 6:
            return self._send_json(400, {"error": "Enter your 10-digit mobile number and 6-digit OTP."})

        user = _find_authorized_user(mobile)
        if not user or not _is_user_active(user):
            return self._send_json(403, {"error": "Mobile number is not authorized in the datasheet."})

        now_ts = int(time.time())
        with DB_LOCK:
            with _get_db_connection() as conn:
                otp_row = conn.execute("SELECT * FROM otp_requests WHERE mobile = ?", (mobile,)).fetchone()
                if not otp_row:
                    return self._send_json(400, {"error": "No active OTP found. Tap Send OTP first."})

                if otp_row["expires_at"] < now_ts:
                    conn.execute("DELETE FROM otp_requests WHERE mobile = ?", (mobile,))
                    conn.commit()
                    return self._send_json(401, {"error": "OTP expired. Please request a new OTP."})

                if otp_row["attempts"] >= OTP_MAX_ATTEMPTS:
                    conn.execute("DELETE FROM otp_requests WHERE mobile = ?", (mobile,))
                    conn.commit()
                    return self._send_json(429, {"error": "Too many wrong OTP attempts. Request a new OTP."})

                if not _verify_otp_hash(otp, otp_row["salt"], otp_row["otp_hash"]):
                    conn.execute("UPDATE otp_requests SET attempts = attempts + 1 WHERE mobile = ?", (mobile,))
                    conn.execute(
                        "INSERT INTO login_logs (mobile, full_name, status, event_time) VALUES (?, ?, 'failed_otp', ?)",
                        (mobile, user["fullName"], now_ts),
                    )
                    conn.commit()
                    return self._send_json(401, {"error": "Incorrect OTP. Please try again."})

                conn.execute("DELETE FROM otp_requests WHERE mobile = ?", (mobile,))
                conn.execute(
                    "INSERT INTO login_logs (mobile, full_name, status, event_time) VALUES (?, ?, 'success', ?)",
                    (mobile, user["fullName"], now_ts),
                )
                conn.commit()

        token = _create_token(user)
        return self._send_json(200, {
            "token": token,
            "user": {
                "mobile": user["mobile"],
                "username": user["mobile"],
                "fullName": user["fullName"],
                "designation": user["designation"],
                "division": user.get("division", ""),
                "range": user.get("range", ""),
                "round": user.get("round", ""),
                "beat": user.get("beat", ""),
            },
        })

    def handle_auth_me(self):
        auth_header = self.headers.get("Authorization", "")
        token = auth_header[7:].strip() if auth_header.startswith("Bearer ") else ""
        payload = _verify_token(token)
        if not payload:
            return self._send_json(401, {"error": "Unauthorized"})

        # Re-check datasheet/database permission when online
        user = _find_authorized_user(payload.get("mobile", payload["sub"]))
        if not user or not _is_user_active(user):
            return self._send_json(401, {"error": "Mobile number permission revoked in datasheet."})

        return self._send_json(200, {
            "user": {
                "mobile": user["mobile"],
                "username": user["mobile"],
                "fullName": user["fullName"],
                "designation": user["designation"],
                "division": user.get("division", ""),
                "range": user.get("range", ""),
                "round": user.get("round", ""),
                "beat": user.get("beat", ""),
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
        except Exception:
            self.send_error(500, "Failed to read GeoJSON file")
            return

        response_body = json.dumps(payload).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(response_body)))
        self.end_headers()
        self.wfile.write(response_body)

    def translate_path(self, path):
        if path in {"/", "/index_2.html"}:
            return str(ROOT_DIR / "index.html")
        return super().translate_path(path)


def run(server_class=HTTPServer, handler_class=ApiRequestHandler):
    count = sync_datasheet_to_db()
    server_address = ("", PORT)
    httpd = server_class(server_address, handler_class)
    print(f"Serving at http://localhost:{PORT}")
    print(f"Synced {count} authorized mobile number(s) from {DATASHEET_DIR} into {AUTH_DB_FILE}")
    httpd.serve_forever()


if __name__ == "__main__":
    run()
