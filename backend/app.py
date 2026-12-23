"""Backend REST API untuk Sistem Reservasi Ruang Rapat & Studio.

Mengimplementasikan relasi dua entitas (rooms 1:N reservations),
validasi jadwal atomik untuk mencegah bentrok waktu (double booking),
alur perubahan status workflow, pelacakan Container ID via JSON & header X-Handled-By,
serta persistensi SQLite (WAL mode) pada Docker Named Volume.
"""

from __future__ import annotations

import os
import socket
import sqlite3
import time
from datetime import datetime, timedelta, timezone
from typing import Any

from flask import Flask, jsonify, request

VALID_ROOM_TYPES = ("Ruang Rapat", "Studio")
VALID_ROOM_STATUSES = ("Available", "Maintenance")
ACTIVE_RESERVATION_STATUSES = ("Pending", "Confirmed")
ALL_RESERVATION_STATUSES = ("Pending", "Confirmed", "Completed", "Cancelled")
VALID_STATUS_TRANSITIONS = {
    "Pending": {"Pending", "Confirmed", "Cancelled"},
    "Confirmed": {"Confirmed", "Completed", "Cancelled"},
    "Completed": {"Completed"},
    "Cancelled": {"Cancelled"},
}

# Zona waktu kampus (WIB). Kontainer berjalan dalam UTC, sehingga "hari ini" harus dihitung eksplisit.
WIB = timezone(timedelta(hours=7))

SEED_ROOMS = [
    (
        "Ruang Rapat Utama Garuda",
        "Ruang Rapat",
        20,
        "Gedung A Lt. 3",
        "Proyektor 4K, Video Conference, Whiteboard, AC",
        "Available",
    ),
    (
        "Ruang Diskusi Alpha",
        "Ruang Rapat",
        8,
        "Gedung B Lt. 2",
        "Smart TV 55\", Whiteboard, Wi-Fi 6",
        "Available",
    ),
    (
        "Ruang Diskusi Beta",
        "Ruang Rapat",
        10,
        "Gedung B Lt. 2",
        "Monitor HDMI, Papan Tulis Kaca, Stopkontak Meja",
        "Available",
    ),
    (
        "Studio Podcast & Audio",
        "Studio",
        4,
        "Gedung Multimedia Lt. 1",
        "4x Mic Condenser, Audio Mixer, Peredam Akustik",
        "Available",
    ),
    (
        "Studio Foto & Video",
        "Studio",
        12,
        "Gedung Multimedia Lt. 1",
        "Green Screen, 3-Point Lighting, Tripod Kamera",
        "Available",
    ),
    (
        "Ruang Seminar Mini",
        "Ruang Rapat",
        30,
        "Gedung C Lt. 1",
        "Sound System, Podium, Dual Screen Proyektor",
        "Available",
    ),
]


def get_container_id() -> str:
    """Mengembalikan ID kontainer (hostname) untuk pelacakan Load Balancing."""
    return os.environ.get("HOSTNAME") or socket.gethostname()


def utc_now_iso() -> str:
    """Mengembalikan timestamp UTC berformat ISO-8601."""
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def today_wib() -> str:
    """Mengembalikan tanggal hari ini (WIB) berformat YYYY-MM-DD."""
    return datetime.now(WIB).strftime("%Y-%m-%d")


def get_db_path(app: Flask) -> str:
    return app.config.get("DB_PATH") or os.environ.get("DB_PATH", "/app/data/reservations.db")


def open_connection(db_path: str) -> sqlite3.Connection:
    parent = os.path.dirname(os.path.abspath(db_path))
    if parent:
        os.makedirs(parent, exist_ok=True)
    conn = sqlite3.connect(db_path, timeout=15.0, isolation_level=None)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.execute("PRAGMA busy_timeout = 10000;")
    try:
        conn.execute("PRAGMA journal_mode = WAL;")
    except sqlite3.OperationalError:
        pass
    # Aman dari korupsi pada mode WAL, dan tidak perlu fsync di setiap COMMIT.
    conn.execute("PRAGMA synchronous = NORMAL;")
    return conn


def rollback_if_active(conn: sqlite3.Connection) -> None:
    """ROLLBACK hanya bila transaksi aktif, agar error asli (mis. database locked) tidak tertimpa."""
    if conn.in_transaction:
        conn.execute("ROLLBACK;")


def init_db(db_path: str) -> None:
    """Inisialisasi skema tabel dan seed data awal secara idempotent."""
    last_err: Exception | None = None
    for attempt in range(5):
        try:
            conn = open_connection(db_path)
            try:
                conn.execute("BEGIN IMMEDIATE;")
                conn.execute(
                    """
                    CREATE TABLE IF NOT EXISTS rooms (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        name TEXT NOT NULL UNIQUE,
                        room_type TEXT NOT NULL CHECK(room_type IN ('Ruang Rapat', 'Studio')),
                        capacity INTEGER NOT NULL CHECK(capacity > 0),
                        location TEXT NOT NULL,
                        facilities TEXT NOT NULL,
                        status TEXT NOT NULL DEFAULT 'Available' CHECK(status IN ('Available', 'Maintenance')),
                        created_at TEXT NOT NULL
                    );
                    """
                )
                conn.execute(
                    """
                    CREATE TABLE IF NOT EXISTS reservations (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        room_id INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
                        booker_name TEXT NOT NULL,
                        booker_unit TEXT NOT NULL,
                        purpose TEXT NOT NULL,
                        date TEXT NOT NULL,
                        start_time TEXT NOT NULL,
                        end_time TEXT NOT NULL,
                        status TEXT NOT NULL DEFAULT 'Pending'
                            CHECK(status IN ('Pending', 'Confirmed', 'Completed', 'Cancelled')),
                        notes TEXT NOT NULL DEFAULT '',
                        created_at TEXT NOT NULL,
                        updated_at TEXT NOT NULL
                    );
                    """
                )
                conn.execute(
                    """
                    CREATE INDEX IF NOT EXISTS idx_reservations_room_date
                    ON reservations(room_id, date, status);
                    """
                )
                now = utc_now_iso()
                for name, rtype, cap, loc, fac, status in SEED_ROOMS:
                    conn.execute(
                        """
                        INSERT OR IGNORE INTO rooms (name, room_type, capacity, location, facilities, status, created_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?);
                        """,
                        (name, rtype, cap, loc, fac, status, now),
                    )
                conn.execute("COMMIT;")
                return
            except Exception:
                rollback_if_active(conn)
                raise
            finally:
                conn.close()
        except sqlite3.OperationalError as exc:
            last_err = exc
            time.sleep(0.2 * (attempt + 1))
    if last_err:
        raise last_err


def clean_text(value: Any) -> str:
    if not isinstance(value, str):
        return ""
    return value.strip()


def parse_int(value: Any) -> int | None:
    """Menerima bilangan bulat atau string angka; bool, pecahan, dan lainnya menjadi None."""
    if isinstance(value, bool) or not isinstance(value, (int, str)):
        return None
    try:
        return int(value)
    except ValueError:
        return None


def parse_valid_date(value: Any) -> str | None:
    if not isinstance(value, str):
        return None
    text = value.strip()
    try:
        return datetime.strptime(text, "%Y-%m-%d").strftime("%Y-%m-%d")
    except ValueError:
        return None


def parse_valid_time(value: Any) -> str | None:
    if not isinstance(value, str):
        return None
    text = value.strip()
    try:
        return datetime.strptime(text, "%H:%M").strftime("%H:%M")
    except ValueError:
        return None


def find_schedule_conflict(
    conn: sqlite3.Connection,
    room_id: int,
    date_str: str,
    start_time: str,
    end_time: str,
    exclude_id: int | None = None,
) -> dict[str, Any] | None:
    """Cek apakah terdapat reservasi aktif yang bentrok waktu pada ruang & tanggal yang sama."""
    query = """
        SELECT id, booker_name, purpose, date, start_time, end_time, status
        FROM reservations
        WHERE room_id = ?
          AND date = ?
          AND status IN ('Pending', 'Confirmed')
          AND start_time < ?
          AND end_time > ?
    """
    params: list[Any] = [room_id, date_str, end_time, start_time]
    if exclude_id is not None:
        query += " AND id != ?"
        params.append(exclude_id)
    query += " ORDER BY start_time ASC LIMIT 1;"
    row = conn.execute(query, params).fetchone()
    return dict(row) if row else None


def row_to_reservation(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "room_id": row["room_id"],
        "room_name": row["room_name"],
        "room_type": row["room_type"],
        "room_location": row["room_location"],
        "room_capacity": row["room_capacity"],
        "booker_name": row["booker_name"],
        "booker_unit": row["booker_unit"],
        "purpose": row["purpose"],
        "date": row["date"],
        "start_time": row["start_time"],
        "end_time": row["end_time"],
        "status": row["status"],
        "notes": row["notes"],
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


def create_app(test_config: dict[str, Any] | None = None) -> Flask:
    app = Flask(__name__)
    if test_config:
        app.config.update(test_config)

    db_path = get_db_path(app)
    init_db(db_path)

    # Satu koneksi idle per proses. Tanpa ini, setiap request menutup koneksi terakhir ke database,
    # yang memaksa SQLite melakukan checkpoint dan menghapus berkas WAL berulang kali.
    if not app.config.get("TESTING"):
        app.extensions["sqlite_keeper"] = open_connection(db_path)

    def api_response(payload: dict[str, Any], status_code: int = 200):
        enriched = dict(payload)
        enriched["container_id"] = get_container_id()
        return jsonify(enriched), status_code

    @app.after_request
    def attach_container_header(response):
        response.headers["X-Handled-By"] = get_container_id()
        response.headers["Cache-Control"] = "no-store"
        return response

    @app.errorhandler(404)
    def handle_not_found(_err):
        return api_response({"error": "Endpoint atau resource tidak ditemukan."}, 404)

    @app.errorhandler(405)
    def handle_method_not_allowed(_err):
        return api_response({"error": "Metode HTTP tidak diizinkan pada endpoint ini."}, 405)

    @app.errorhandler(OverflowError)
    def handle_number_too_large(_err):
        # Dilempar sqlite3 ketika angka melebihi INTEGER 64-bit.
        return api_response({"error": "Nilai angka terlalu besar."}, 400)

    @app.errorhandler(500)
    def handle_internal_error(_err):
        return api_response({"error": "Terjadi kesalahan internal pada server."}, 500)

    @app.errorhandler(sqlite3.OperationalError)
    def handle_database_unavailable(err):
        app.logger.error("Database tidak tersedia: %s", err)
        return api_response({"error": "Database sedang sibuk. Silakan coba lagi."}, 503)

    @app.route("/health", methods=["GET"])
    def health_check():
        try:
            conn = open_connection(get_db_path(app))
            try:
                rooms_count = conn.execute("SELECT COUNT(*) FROM rooms;").fetchone()[0]
                res_count = conn.execute("SELECT COUNT(*) FROM reservations;").fetchone()[0]
            finally:
                conn.close()
            return api_response(
                {
                    "status": "healthy",
                    "service": "room-reservation-backend",
                    "db_connected": True,
                    "rooms_count": rooms_count,
                    "reservations_count": res_count,
                    "timestamp": utc_now_iso(),
                },
                200,
            )
        except Exception as exc:
            return api_response(
                {
                    "status": "unhealthy",
                    "service": "room-reservation-backend",
                    "db_connected": False,
                    "error": str(exc),
                },
                503,
            )

    @app.route("/rooms", methods=["GET"])
    def list_rooms():
        room_type = request.args.get("type", "").strip()
        status = request.args.get("status", "").strip()

        if room_type and room_type not in VALID_ROOM_TYPES:
            return api_response(
                {"error": f"Filter type tidak valid. Pilihan: {', '.join(VALID_ROOM_TYPES)}."},
                400,
            )
        if status and status not in VALID_ROOM_STATUSES:
            return api_response(
                {"error": f"Filter status tidak valid. Pilihan: {', '.join(VALID_ROOM_STATUSES)}."},
                400,
            )

        query = """
            SELECT r.*,
                   COUNT(CASE WHEN res.status IN ('Pending', 'Confirmed') THEN 1 END) AS active_reservations_count
            FROM rooms r
            LEFT JOIN reservations res ON res.room_id = r.id
            WHERE 1=1
        """
        params: list[Any] = []
        if room_type:
            query += " AND r.room_type = ?"
            params.append(room_type)
        if status:
            query += " AND r.status = ?"
            params.append(status)
        query += " GROUP BY r.id ORDER BY r.id ASC;"

        conn = open_connection(get_db_path(app))
        try:
            rows = conn.execute(query, params).fetchall()
            rooms = [dict(row) for row in rows]
        finally:
            conn.close()

        return api_response({"rooms": rooms, "count": len(rooms)}, 200)

    @app.route("/rooms/<int:room_id>", methods=["GET"])
    def get_room(room_id: int):
        conn = open_connection(get_db_path(app))
        try:
            room = conn.execute("SELECT * FROM rooms WHERE id = ?;", (room_id,)).fetchone()
            if not room:
                return api_response({"error": f"Ruangan dengan ID {room_id} tidak ditemukan."}, 404)
            upcoming = conn.execute(
                """
                SELECT id, booker_name, booker_unit, purpose, date, start_time, end_time, status
                FROM reservations
                WHERE room_id = ? AND status IN ('Pending', 'Confirmed')
                ORDER BY date ASC, start_time ASC;
                """,
                (room_id,),
            ).fetchall()
            room_dict = dict(room)
            room_dict["upcoming_reservations"] = [dict(item) for item in upcoming]
        finally:
            conn.close()

        return api_response({"room": room_dict}, 200)

    @app.route("/rooms", methods=["POST"])
    def create_room():
        data = request.get_json(silent=True)
        if not isinstance(data, dict):
            return api_response({"error": "Body permintaan harus berupa JSON valid."}, 400)

        name = clean_text(data.get("name"))
        room_type = clean_text(data.get("room_type"))
        location = clean_text(data.get("location"))
        facilities = clean_text(data.get("facilities"))
        status = clean_text(data.get("status")) if "status" in data and data.get("status") is not None else "Available"

        capacity = parse_int(data.get("capacity"))

        if not name or not location or not facilities:
            return api_response({"error": "Field name, location, dan facilities wajib diisi."}, 400)
        if room_type not in VALID_ROOM_TYPES:
            return api_response({"error": f"room_type harus salah satu dari: {', '.join(VALID_ROOM_TYPES)}."}, 400)
        if capacity is None or capacity <= 0:
            return api_response({"error": "capacity harus berupa bilangan bulat > 0."}, 400)
        if status not in VALID_ROOM_STATUSES:
            return api_response({"error": f"status harus salah satu dari: {', '.join(VALID_ROOM_STATUSES)}."}, 400)

        conn = open_connection(get_db_path(app))
        try:
            conn.execute("BEGIN IMMEDIATE;")
            exists = conn.execute("SELECT id FROM rooms WHERE LOWER(name) = LOWER(?);", (name,)).fetchone()
            if exists:
                conn.execute("ROLLBACK;")
                return api_response({"error": f"Ruangan '{name}' sudah terdaftar."}, 409)
            now = utc_now_iso()
            cur = conn.execute(
                """
                INSERT INTO rooms (name, room_type, capacity, location, facilities, status, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?);
                """,
                (name, room_type, capacity, location, facilities, status, now),
            )
            created = dict(conn.execute("SELECT * FROM rooms WHERE id = ?;", (cur.lastrowid,)).fetchone())
            conn.execute("COMMIT;")
        except Exception:
            rollback_if_active(conn)
            raise
        finally:
            conn.close()

        return api_response({"message": "Ruangan berhasil ditambahkan.", "room": created}, 201)

    @app.route("/reservations", methods=["GET"])
    def list_reservations():
        room_id_raw = request.args.get("room_id", "").strip()
        date_filter = request.args.get("date", "").strip()
        status_filter = request.args.get("status", "").strip()
        search_q = request.args.get("q", "").strip()

        room_id: int | None = None
        if room_id_raw:
            room_id = parse_int(room_id_raw)
            if room_id is None:
                return api_response({"error": "Parameter room_id harus berupa angka."}, 400)

        if date_filter:
            date_filter = parse_valid_date(date_filter)
            if not date_filter:
                return api_response({"error": "Parameter date harus berformat YYYY-MM-DD."}, 400)

        if status_filter and status_filter not in ALL_RESERVATION_STATUSES:
            return api_response(
                {"error": f"Parameter status tidak valid. Pilihan: {', '.join(ALL_RESERVATION_STATUSES)}."},
                400,
            )

        query = """
            SELECT res.*,
                   rm.name AS room_name,
                   rm.room_type AS room_type,
                   rm.location AS room_location,
                   rm.capacity AS room_capacity
            FROM reservations res
            JOIN rooms rm ON rm.id = res.room_id
            WHERE 1=1
        """
        params: list[Any] = []
        if room_id is not None:
            query += " AND res.room_id = ?"
            params.append(room_id)
        if date_filter:
            query += " AND res.date = ?"
            params.append(date_filter)
        if status_filter:
            query += " AND res.status = ?"
            params.append(status_filter)
        if search_q:
            like = f"%{search_q}%"
            query += " AND (res.booker_name LIKE ? OR res.booker_unit LIKE ? OR res.purpose LIKE ? OR rm.name LIKE ?)"
            params.extend([like, like, like, like])

        query += " ORDER BY res.date ASC, res.start_time ASC, res.id DESC;"

        conn = open_connection(get_db_path(app))
        try:
            rows = conn.execute(query, params).fetchall()
            items = [row_to_reservation(row) for row in rows]
        finally:
            conn.close()

        return api_response({"reservations": items, "count": len(items)}, 200)

    @app.route("/reservations/<int:res_id>", methods=["GET"])
    def get_reservation(res_id: int):
        conn = open_connection(get_db_path(app))
        try:
            row = conn.execute(
                """
                SELECT res.*,
                       rm.name AS room_name,
                       rm.room_type AS room_type,
                       rm.location AS room_location,
                       rm.capacity AS room_capacity
                FROM reservations res
                JOIN rooms rm ON rm.id = res.room_id
                WHERE res.id = ?;
                """,
                (res_id,),
            ).fetchone()
            if not row:
                return api_response({"error": f"Reservasi dengan ID {res_id} tidak ditemukan."}, 404)
            item = row_to_reservation(row)
        finally:
            conn.close()

        return api_response({"reservation": item}, 200)

    @app.route("/reservations", methods=["POST"])
    def create_reservation():
        data = request.get_json(silent=True)
        if not isinstance(data, dict):
            return api_response({"error": "Body permintaan harus berupa JSON valid."}, 400)

        room_id = parse_int(data.get("room_id"))
        if room_id is None:
            return api_response({"error": "Field room_id wajib diisi dengan angka valid."}, 400)

        booker_name = clean_text(data.get("booker_name"))
        booker_unit = clean_text(data.get("booker_unit"))
        purpose = clean_text(data.get("purpose"))
        notes = clean_text(data.get("notes"))
        date_str = parse_valid_date(data.get("date"))
        start_time = parse_valid_time(data.get("start_time"))
        end_time = parse_valid_time(data.get("end_time"))
        initial_status = (
            clean_text(data.get("status"))
            if "status" in data and data.get("status") is not None
            else "Pending"
        )

        if not booker_name or not booker_unit or not purpose:
            return api_response(
                {"error": "Field booker_name, booker_unit, dan purpose wajib diisi."},
                400,
            )
        if not date_str:
            return api_response({"error": "Format date tidak valid. Gunakan YYYY-MM-DD."}, 400)
        if date_str < today_wib():
            return api_response({"error": "Tanggal reservasi tidak boleh di masa lampau."}, 400)
        if not start_time or not end_time:
            return api_response({"error": "Format start_time dan end_time wajib HH:MM (24 jam)."}, 400)
        if start_time >= end_time:
            return api_response({"error": "Waktu selesai (end_time) harus lebih besar dari waktu mulai (start_time)."}, 400)
        if initial_status not in ACTIVE_RESERVATION_STATUSES:
            return api_response(
                {"error": "Status awal reservasi hanya dapat bernilai 'Pending' atau 'Confirmed'."},
                400,
            )

        conn = open_connection(get_db_path(app))
        try:
            conn.execute("BEGIN IMMEDIATE;")
            room = conn.execute("SELECT * FROM rooms WHERE id = ?;", (room_id,)).fetchone()
            if not room:
                conn.execute("ROLLBACK;")
                return api_response({"error": f"Ruangan dengan ID {room_id} tidak ditemukan."}, 404)
            if room["status"] != "Available":
                conn.execute("ROLLBACK;")
                return api_response(
                    {"error": f"Ruangan '{room['name']}' sedang dalam status {room['status']}."},
                    400,
                )

            conflict = find_schedule_conflict(conn, room_id, date_str, start_time, end_time)
            if conflict:
                conn.execute("ROLLBACK;")
                return api_response(
                    {
                        "error": (
                            f"Bentrok jadwal (Double Booking) pada {room['name']} tanggal {date_str}: "
                            f"sudah dipesan pukul {conflict['start_time']}–{conflict['end_time']} "
                            f"oleh {conflict['booker_name']} ({conflict['status']})."
                        ),
                        "conflict": conflict,
                    },
                    409,
                )

            now = utc_now_iso()
            cur = conn.execute(
                """
                INSERT INTO reservations (
                    room_id, booker_name, booker_unit, purpose,
                    date, start_time, end_time, status, notes, created_at, updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
                """,
                (
                    room_id,
                    booker_name,
                    booker_unit,
                    purpose,
                    date_str,
                    start_time,
                    end_time,
                    initial_status,
                    notes,
                    now,
                    now,
                ),
            )
            created_row = conn.execute(
                """
                SELECT res.*, rm.name AS room_name, rm.room_type AS room_type,
                       rm.location AS room_location, rm.capacity AS room_capacity
                FROM reservations res
                JOIN rooms rm ON rm.id = res.room_id
                WHERE res.id = ?;
                """,
                (cur.lastrowid,),
            ).fetchone()
            conn.execute("COMMIT;")
            created = row_to_reservation(created_row)
        except Exception:
            rollback_if_active(conn)
            raise
        finally:
            conn.close()

        return api_response(
            {"message": "Reservasi berhasil dibuat.", "reservation": created},
            201,
        )

    @app.route("/reservations/<int:res_id>", methods=["PUT", "PATCH"])
    def update_reservation(res_id: int):
        data = request.get_json(silent=True)
        if not isinstance(data, dict):
            return api_response({"error": "Body permintaan harus berupa JSON valid."}, 400)

        conn = open_connection(get_db_path(app))
        try:
            conn.execute("BEGIN IMMEDIATE;")
            existing = conn.execute("SELECT * FROM reservations WHERE id = ?;", (res_id,)).fetchone()
            if not existing:
                conn.execute("ROLLBACK;")
                return api_response({"error": f"Reservasi dengan ID {res_id} tidak ditemukan."}, 404)

            current_status = existing["status"]
            new_status = clean_text(data["status"]) if "status" in data else current_status
            if new_status not in ALL_RESERVATION_STATUSES:
                conn.execute("ROLLBACK;")
                return api_response(
                    {"error": f"Status tidak valid. Pilihan: {', '.join(ALL_RESERVATION_STATUSES)}."},
                    400,
                )
            if new_status not in VALID_STATUS_TRANSITIONS[current_status]:
                conn.execute("ROLLBACK;")
                return api_response(
                    {
                        "error": f"Transisi status tidak diizinkan: '{current_status}' tidak dapat diubah menjadi '{new_status}'."
                    },
                    400,
                )

            schedule_fields_touched = any(k in data for k in ("room_id", "date", "start_time", "end_time"))
            if current_status in ("Completed", "Cancelled") and schedule_fields_touched:
                conn.execute("ROLLBACK;")
                return api_response(
                    {"error": f"Reservasi berstatus '{current_status}' tidak dapat dijadwalkan ulang."},
                    400,
                )

            if "room_id" in data:
                new_room_id = parse_int(data["room_id"])
                if new_room_id is None:
                    conn.execute("ROLLBACK;")
                    return api_response({"error": "room_id harus berupa angka valid."}, 400)
            else:
                new_room_id = existing["room_id"]

            room = conn.execute("SELECT * FROM rooms WHERE id = ?;", (new_room_id,)).fetchone()
            if not room:
                conn.execute("ROLLBACK;")
                return api_response({"error": f"Ruangan dengan ID {new_room_id} tidak ditemukan."}, 404)
            if room["status"] != "Available" and new_status in ACTIVE_RESERVATION_STATUSES:
                conn.execute("ROLLBACK;")
                return api_response(
                    {"error": f"Ruangan '{room['name']}' sedang dalam status {room['status']}."},
                    400,
                )

            new_booker_name = clean_text(data["booker_name"]) if "booker_name" in data else existing["booker_name"]
            new_booker_unit = clean_text(data["booker_unit"]) if "booker_unit" in data else existing["booker_unit"]
            new_purpose = clean_text(data["purpose"]) if "purpose" in data else existing["purpose"]
            new_notes = (
                clean_text(data["notes"])
                if ("notes" in data and data["notes"] is not None)
                else ("" if ("notes" in data and data["notes"] is None) else existing["notes"])
            )

            if not new_booker_name or not new_booker_unit or not new_purpose:
                conn.execute("ROLLBACK;")
                return api_response(
                    {"error": "Field booker_name, booker_unit, dan purpose tidak boleh kosong."},
                    400,
                )

            new_date = parse_valid_date(data["date"]) if "date" in data else existing["date"]
            new_start = parse_valid_time(data["start_time"]) if "start_time" in data else existing["start_time"]
            new_end = parse_valid_time(data["end_time"]) if "end_time" in data else existing["end_time"]

            if not new_date:
                conn.execute("ROLLBACK;")
                return api_response({"error": "Format date tidak valid. Gunakan YYYY-MM-DD."}, 400)
            # Hanya saat tanggal diubah: reservasi yang sudah lewat tetap bisa ditandai selesai.
            if new_date != existing["date"] and new_date < today_wib():
                conn.execute("ROLLBACK;")
                return api_response({"error": "Tanggal reservasi tidak boleh di masa lampau."}, 400)
            if not new_start or not new_end:
                conn.execute("ROLLBACK;")
                return api_response({"error": "Format start_time dan end_time wajib HH:MM."}, 400)
            if new_start >= new_end:
                conn.execute("ROLLBACK;")
                return api_response(
                    {"error": "Waktu selesai (end_time) harus lebih besar dari waktu mulai (start_time)."},
                    400,
                )

            if new_status in ACTIVE_RESERVATION_STATUSES:
                conflict = find_schedule_conflict(
                    conn, new_room_id, new_date, new_start, new_end, exclude_id=res_id
                )
                if conflict:
                    conn.execute("ROLLBACK;")
                    return api_response(
                        {
                            "error": (
                                f"Bentrok jadwal (Double Booking) pada {room['name']} tanggal {new_date}: "
                                f"slot {conflict['start_time']}–{conflict['end_time']} sudah terpakai."
                            ),
                            "conflict": conflict,
                        },
                        409,
                    )

            now = utc_now_iso()
            conn.execute(
                """
                UPDATE reservations
                SET room_id = ?, booker_name = ?, booker_unit = ?, purpose = ?,
                    date = ?, start_time = ?, end_time = ?, status = ?, notes = ?, updated_at = ?
                WHERE id = ?;
                """,
                (
                    new_room_id,
                    new_booker_name,
                    new_booker_unit,
                    new_purpose,
                    new_date,
                    new_start,
                    new_end,
                    new_status,
                    new_notes,
                    now,
                    res_id,
                ),
            )
            updated_row = conn.execute(
                """
                SELECT res.*, rm.name AS room_name, rm.room_type AS room_type,
                       rm.location AS room_location, rm.capacity AS room_capacity
                FROM reservations res
                JOIN rooms rm ON rm.id = res.room_id
                WHERE res.id = ?;
                """,
                (res_id,),
            ).fetchone()
            conn.execute("COMMIT;")
            updated = row_to_reservation(updated_row)
        except Exception:
            rollback_if_active(conn)
            raise
        finally:
            conn.close()

        return api_response(
            {"message": "Reservasi berhasil diperbarui.", "reservation": updated},
            200,
        )

    @app.route("/reservations/<int:res_id>", methods=["DELETE"])
    def delete_reservation(res_id: int):
        conn = open_connection(get_db_path(app))
        try:
            conn.execute("BEGIN IMMEDIATE;")
            existing = conn.execute("SELECT id, booker_name, date FROM reservations WHERE id = ?;", (res_id,)).fetchone()
            if not existing:
                conn.execute("ROLLBACK;")
                return api_response({"error": f"Reservasi dengan ID {res_id} tidak ditemukan."}, 404)
            conn.execute("DELETE FROM reservations WHERE id = ?;", (res_id,))
            conn.execute("COMMIT;")
        except Exception:
            rollback_if_active(conn)
            raise
        finally:
            conn.close()

        return api_response(
            {
                "message": f"Reservasi #{res_id} berhasil dihapus.",
                "deleted_id": res_id,
            },
            200,
        )

    return app


app = create_app()

if __name__ == "__main__":
    port = int(os.environ.get("PORT", "5000"))
    app.run(host="0.0.0.0", port=port)
