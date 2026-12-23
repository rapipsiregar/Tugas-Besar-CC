import os
import sqlite3
import sys
import tempfile
import unittest
from datetime import datetime, timedelta
from unittest import mock

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app import WIB, create_app, open_connection, today_wib


def future_date(days):
    """Tanggal relatif terhadap hari ini agar test tidak kedaluwarsa."""
    return (datetime.now(WIB) + timedelta(days=days)).strftime("%Y-%m-%d")


class ReservationAPITestCase(unittest.TestCase):
    def setUp(self):
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.db_path = os.path.join(self.tmp_dir.name, "test_reservations.db")
        self.app = create_app({"TESTING": True, "DB_PATH": self.db_path})
        self.client = self.app.test_client()

    def tearDown(self):
        self.tmp_dir.cleanup()

    def test_health_and_container_headers(self):
        resp = self.client.get("/health")
        self.assertEqual(resp.status_code, 200)
        data = resp.get_json()
        self.assertEqual(data["status"], "healthy")
        self.assertTrue(data["db_connected"])
        self.assertEqual(data["rooms_count"], 6)
        self.assertIn("container_id", data)
        self.assertIn("X-Handled-By", resp.headers)

    def test_rooms_listing_and_404(self):
        resp = self.client.get("/rooms")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.get_json()["count"], 6)

        studio_resp = self.client.get("/rooms?type=Studio")
        self.assertEqual(studio_resp.status_code, 200)
        self.assertEqual(studio_resp.get_json()["count"], 2)

        missing = self.client.get("/rooms/9999")
        self.assertEqual(missing.status_code, 404)

    def test_create_reservation_and_double_booking_guard(self):
        payload = {
            "room_id": 1,
            "booker_name": "Rafif Siregar",
            "booker_unit": "Lab Cloud",
            "purpose": "Rapat Arsitektur Docker",
            "date": future_date(1),
            "start_time": "09:00",
            "end_time": "11:00",
        }
        create_resp = self.client.post("/reservations", json=payload)
        self.assertEqual(create_resp.status_code, 201)
        created = create_resp.get_json()["reservation"]
        self.assertEqual(created["status"], "Pending")
        self.assertEqual(created["room_name"], "Ruang Rapat Utama Garuda")

        # Overlapping booking (10:00 - 12:00) must return 409 Conflict
        overlap_payload = dict(payload, booker_name="Budi", start_time="10:00", end_time="12:00")
        conflict_resp = self.client.post("/reservations", json=overlap_payload)
        self.assertEqual(conflict_resp.status_code, 409)

        # Adjacent booking (11:00 - 12:30) must succeed (201)
        adjacent_payload = dict(payload, booker_name="Siti", start_time="11:00", end_time="12:30")
        ok_resp = self.client.post("/reservations", json=adjacent_payload)
        self.assertEqual(ok_resp.status_code, 201)

    def test_validation_and_missing_room_errors(self):
        bad_time = self.client.post(
            "/reservations",
            json={
                "room_id": 1,
                "booker_name": "A",
                "booker_unit": "B",
                "purpose": "C",
                "date": future_date(1),
                "start_time": "14:00",
                "end_time": "13:00",
            },
        )
        self.assertEqual(bad_time.status_code, 400)

        missing_room = self.client.post(
            "/reservations",
            json={
                "room_id": 999,
                "booker_name": "A",
                "booker_unit": "B",
                "purpose": "C",
                "date": future_date(1),
                "start_time": "13:00",
                "end_time": "14:00",
            },
        )
        self.assertEqual(missing_room.status_code, 404)

    def test_workflow_transitions_reschedule_and_cancel_frees_slot(self):
        r1 = self.client.post(
            "/reservations",
            json={
                "room_id": 4,
                "booker_name": "Andi",
                "booker_unit": "UKM Media",
                "purpose": "Rekaman Podcast",
                "date": future_date(2),
                "start_time": "13:00",
                "end_time": "15:00",
            },
        ).get_json()["reservation"]

        # Pending -> Confirmed
        confirm = self.client.put(f"/reservations/{r1['id']}", json={"status": "Confirmed"})
        self.assertEqual(confirm.status_code, 200)
        self.assertEqual(confirm.get_json()["reservation"]["status"], "Confirmed")

        # Confirmed -> Cancelled frees the slot
        cancel = self.client.put(f"/reservations/{r1['id']}", json={"status": "Cancelled"})
        self.assertEqual(cancel.status_code, 200)
        self.assertEqual(cancel.get_json()["reservation"]["status"], "Cancelled")

        # Cancelled -> Confirmed must fail (400)
        invalid_reopen = self.client.put(f"/reservations/{r1['id']}", json={"status": "Confirmed"})
        self.assertEqual(invalid_reopen.status_code, 400)

        # Booking the same slot again must now succeed (201)
        rebook = self.client.post(
            "/reservations",
            json={
                "room_id": 4,
                "booker_name": "Dewi",
                "booker_unit": "Himpunan",
                "purpose": "Podcast Episode 2",
                "date": future_date(2),
                "start_time": "13:00",
                "end_time": "15:00",
            },
        )
        self.assertEqual(rebook.status_code, 201)

    def test_delete_reservation_and_data_persistence_across_app_restart(self):
        created = self.client.post(
            "/reservations",
            json={
                "room_id": 2,
                "booker_name": "Nadia",
                "booker_unit": "Tim Riset",
                "purpose": "Sprint Review",
                "date": future_date(3),
                "start_time": "08:00",
                "end_time": "09:30",
            },
        ).get_json()["reservation"]

        # Simulate container recreation with the same SQLite DB path (Named Volume)
        restarted_app = create_app({"TESTING": True, "DB_PATH": self.db_path})
        restarted_client = restarted_app.test_client()
        fetched = restarted_client.get(f"/reservations/{created['id']}")
        self.assertEqual(fetched.status_code, 200)
        self.assertEqual(fetched.get_json()["reservation"]["booker_name"], "Nadia")

        deleted = restarted_client.delete(f"/reservations/{created['id']}")
        self.assertEqual(deleted.status_code, 200)
        deleted_again = restarted_client.delete(f"/reservations/{created['id']}")
        self.assertEqual(deleted_again.status_code, 404)

    def test_null_fields_and_single_digit_time_normalization(self):
        # Null JSON values must not be coerced to literal string "None"
        null_name_resp = self.client.post(
            "/reservations",
            json={
                "room_id": 1,
                "booker_name": None,
                "booker_unit": "Lab Cloud",
                "purpose": "Uji Null",
                "date": future_date(4),
                "start_time": "09:00",
                "end_time": "10:00",
            },
        )
        self.assertEqual(null_name_resp.status_code, 400)
        self.assertIn("X-Handled-By", null_name_resp.headers)
        self.assertIn("container_id", null_name_resp.get_json())

        # Single-digit hour "9:00" vs "10:30" must normalize to "09:00" and succeed
        norm_resp = self.client.post(
            "/reservations",
            json={
                "room_id": 3,
                "booker_name": "Clara Novita",
                "booker_unit": "Tim QA",
                "purpose": "Normalisasi Jam",
                "date": future_date(4),
                "start_time": "9:00",
                "end_time": "10:30",
                "notes": None,
            },
        )
        self.assertEqual(norm_resp.status_code, 201)
        res_obj = norm_resp.get_json()["reservation"]
        self.assertEqual(res_obj["start_time"], "09:00")
        self.assertEqual(res_obj["notes"], "")

        # Overlap check against normalized "09:00"-"10:30" must catch "09:30"-"11:00"
        overlap_resp = self.client.post(
            "/reservations",
            json={
                "room_id": 3,
                "booker_name": "Zahra",
                "booker_unit": "Frontend",
                "purpose": "Cek Bentrok Normalisasi",
                "date": future_date(4),
                "start_time": "09:30",
                "end_time": "11:00",
            },
        )
        self.assertEqual(overlap_resp.status_code, 409)

    def test_maintenance_room_filters_and_reschedule_conflict(self):
        # Create a room in Maintenance status
        maint_room = self.client.post(
            "/rooms",
            json={
                "name": "Studio Rekaman Maintenance",
                "room_type": "Studio",
                "capacity": 6,
                "location": "Gedung D Lt. 1",
                "facilities": "Mixer, Mic",
                "status": "Maintenance",
            },
        )
        self.assertEqual(maint_room.status_code, 201)
        maint_id = maint_room.get_json()["room"]["id"]

        # Duplicate room name -> 409
        dup_room = self.client.post(
            "/rooms",
            json={
                "name": "Studio Rekaman Maintenance",
                "room_type": "Studio",
                "capacity": 6,
                "location": "Gedung D Lt. 1",
                "facilities": "Mixer, Mic",
            },
        )
        self.assertEqual(dup_room.status_code, 409)

        # Booking a Maintenance room -> 400
        blocked = self.client.post(
            "/reservations",
            json={
                "room_id": maint_id,
                "booker_name": "Rafhan",
                "booker_unit": "Backend",
                "purpose": "Uji Maintenance",
                "date": future_date(5),
                "start_time": "08:00",
                "end_time": "09:00",
            },
        )
        self.assertEqual(blocked.status_code, 400)

        # Create two non-overlapping reservations on room 1, then try PUT reschedule r2 onto r1
        r1 = self.client.post(
            "/reservations",
            json={
                "room_id": 1,
                "booker_name": "Pemesan Satu",
                "booker_unit": "Unit A",
                "purpose": "Sesi Pagi",
                "date": future_date(5),
                "start_time": "08:00",
                "end_time": "10:00",
            },
        ).get_json()["reservation"]
        r2 = self.client.post(
            "/reservations",
            json={
                "room_id": 1,
                "booker_name": "Pemesan Dua",
                "booker_unit": "Unit B",
                "purpose": "Sesi Siang",
                "date": future_date(5),
                "start_time": "10:00",
                "end_time": "12:00",
            },
        ).get_json()["reservation"]

        resched_conflict = self.client.put(
            f"/reservations/{r2['id']}",
            json={"start_time": "09:30", "end_time": "11:30"},
        )
        self.assertEqual(resched_conflict.status_code, 409)

        # Filters: q, room_id, date, status, plus invalid filter -> 400
        filtered = self.client.get(f"/reservations?room_id=1&date={future_date(5)}&q=Siang")
        self.assertEqual(filtered.status_code, 200)
        self.assertEqual(filtered.get_json()["count"], 1)
        self.assertEqual(filtered.get_json()["reservations"][0]["id"], r2["id"])

        bad_filter = self.client.get("/reservations?status=InvalidStatus")
        self.assertEqual(bad_filter.status_code, 400)
        self.assertEqual(r1["room_id"], 1)

    def _payload(self, **overrides):
        payload = {
            "room_id": 1,
            "booker_name": "Rafhan",
            "booker_unit": "Backend",
            "purpose": "Uji Validasi",
            "date": future_date(10),
            "start_time": "09:00",
            "end_time": "10:00",
        }
        payload.update(overrides)
        return payload

    def test_past_date_rejected_but_today_allowed(self):
        past = self.client.post("/reservations", json=self._payload(date=future_date(-1)))
        self.assertEqual(past.status_code, 400)

        today = self.client.post("/reservations", json=self._payload(date=today_wib()))
        self.assertEqual(today.status_code, 201)

        res_id = today.get_json()["reservation"]["id"]
        moved = self.client.put(f"/reservations/{res_id}", json={"date": future_date(-1)})
        self.assertEqual(moved.status_code, 400)

    def test_past_reservation_can_still_be_completed(self):
        created = self.client.post("/reservations", json=self._payload(status="Confirmed"))
        res_id = created.get_json()["reservation"]["id"]
        old_date = future_date(-3)
        conn = open_connection(self.db_path)
        conn.execute("UPDATE reservations SET date = ? WHERE id = ?;", (old_date, res_id))
        conn.close()

        done = self.client.put(f"/reservations/{res_id}", json={"date": old_date, "status": "Completed"})
        self.assertEqual(done.status_code, 200)

    def test_invalid_numbers_never_cause_500(self):
        for bad in (10**30, True, 1.5, "abc", None, float("inf")):
            with self.subTest(room_id=bad):
                resp = self.client.post("/reservations", json=self._payload(room_id=bad))
                self.assertEqual(resp.status_code, 400)

        room = {"name": "X", "room_type": "Studio", "location": "L", "facilities": "F"}
        for bad in (10**30, True, 2.9, 0, -1, None):
            with self.subTest(capacity=bad):
                resp = self.client.post("/rooms", json=dict(room, capacity=bad))
                self.assertEqual(resp.status_code, 400)

        huge = "9" * 30
        self.assertEqual(self.client.get(f"/rooms/{huge}").status_code, 400)
        self.assertEqual(self.client.delete(f"/reservations/{huge}").status_code, 400)
        self.assertEqual(self.client.get(f"/reservations?room_id={huge}").status_code, 400)
        # String angka tetap diterima
        self.assertEqual(self.client.post("/reservations", json=self._payload(room_id="1")).status_code, 201)

    def test_date_filter_is_normalized(self):
        year = datetime.now(WIB).year + 1
        self.client.post("/reservations", json=self._payload(date=f"{year}-01-05"))
        resp = self.client.get(f"/reservations?date={year}-1-5")
        self.assertEqual(resp.get_json()["count"], 1)

    def test_locked_database_returns_503_json(self):
        real_open = open_connection

        def impatient_open(db_path):
            conn = real_open(db_path)
            conn.execute("PRAGMA busy_timeout = 0;")
            return conn

        locker = sqlite3.connect(self.db_path, isolation_level=None)
        locker.execute("BEGIN IMMEDIATE;")
        try:
            with mock.patch("app.open_connection", impatient_open):
                resp = self.client.post("/reservations", json=self._payload())
        finally:
            locker.execute("ROLLBACK;")
            locker.close()
        self.assertEqual(resp.status_code, 503)
        self.assertIn("container_id", resp.get_json())
        self.assertIn("X-Handled-By", resp.headers)


if __name__ == "__main__":
    unittest.main()
