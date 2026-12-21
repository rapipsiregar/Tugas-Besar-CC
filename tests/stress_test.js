import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter } from 'k6/metrics';

const BASE_URL = __ENV.BASE_URL || 'http://host.docker.internal:8080';
const handledRequests = new Counter('handled_requests_total');

export const options = {
  stages: [
    { duration: '10s', target: 20 }, // Ramp-up ke 20 Virtual Users
    { duration: '20s', target: 50 }, // Ramp-up ke 50 Virtual Users
    { duration: '20s', target: 50 }, // Tahan beban puncak 50 VUs
    { duration: '10s', target: 0 },  // Ramp-down
  ],
  thresholds: {
    http_req_duration: ['p(95)<300'], // Target UAS: p(95) latency < 300ms
    http_req_failed: ['rate<0.01'],   // Target UAS: error rate < 1%
    checks: ['rate>0.99'],
  },
};

function pad2(n) {
  return String(n).padStart(2, '0');
}

function uniqueSlot(vu, iter) {
  // Setiap kombinasi (vu, floor(iter/20)) mendapat hari eksklusif bebas tabrakan
  const dayOffset = (vu - 1) + Math.floor(iter / 20) * 200;
  const baseDate = new Date(Date.UTC(2050, 0, 1 + dayOffset));
  const dateStr = baseDate.toISOString().slice(0, 10);

  const slotIndex = iter % 20; // 20 slot x 30 menit (08:00 - 17:30)
  const startMinutes = 8 * 60 + slotIndex * 30;
  const endMinutes = startMinutes + 25;

  const startTime = `${pad2(Math.floor(startMinutes / 60))}:${pad2(startMinutes % 60)}`;
  const endTime = `${pad2(Math.floor(endMinutes / 60))}:${pad2(endMinutes % 60)}`;
  const roomId = (vu % 6) + 1;

  return { roomId, dateStr, startTime, endTime };
}

export default function () {
  // 1. Cek endpoint /health dan header X-Handled-By
  const healthRes = http.get(`${BASE_URL}/health`);
  check(healthRes, {
    'health status 200': (r) => r.status === 200,
    'header X-Handled-By ada': (r) => Boolean(r.headers['X-Handled-By'] || r.headers['x-handled-by']),
  });
  handledRequests.add(1);

  // 2. Ambil daftar ruang & daftar reservasi
  const roomsRes = http.get(`${BASE_URL}/rooms`);
  check(roomsRes, {
    'GET /rooms 200': (r) => r.status === 200,
  });

  const listRes = http.get(`${BASE_URL}/reservations`);
  check(listRes, {
    'GET /reservations 200': (r) => r.status === 200,
  });

  // 3. Simulasi siklus tulis (POST -> PUT -> DELETE) pada tiap iterasi ke-10 (~90% read / 10% write)
  if (__ITER % 10 === 0) {
    const { roomId, dateStr, startTime, endTime } = uniqueSlot(__VU, __ITER);
    const headers = { 'Content-Type': 'application/json' };
    const payload = JSON.stringify({
      room_id: roomId,
      booker_name: `k6-user-${__VU}`,
      booker_unit: 'LoadTest',
      purpose: 'Uji Beban k6',
      date: dateStr,
      start_time: startTime,
      end_time: endTime,
    });

    const createRes = http.post(`${BASE_URL}/reservations`, payload, { headers });
    const createdOk = check(createRes, {
      'POST /reservations 201': (r) => r.status === 201,
    });

    if (createdOk) {
      const createdId = createRes.json('reservation.id');
      const putRes = http.put(
        `${BASE_URL}/reservations/${createdId}`,
        JSON.stringify({ status: 'Confirmed' }),
        { headers }
      );
      check(putRes, {
        'PUT /reservations/{id} 200': (r) => r.status === 200,
      });

      const delRes = http.del(`${BASE_URL}/reservations/${createdId}`);
      check(delRes, {
        'DELETE /reservations/{id} 200': (r) => r.status === 200,
      });
    }
  }

  sleep(0.05);
}

export function handleSummary(data) {
  const reqs = data.metrics.http_reqs ? data.metrics.http_reqs.values : {};
  const dur = data.metrics.http_req_duration ? data.metrics.http_req_duration.values : {};
  const fail = data.metrics.http_req_failed ? data.metrics.http_req_failed.values : {};
  const chk = data.metrics.checks ? data.metrics.checks.values : {};

  const metricsObj = {
    base_url: BASE_URL,
    total_requests: reqs.count ?? 0,
    rps: Number((reqs.rate ?? 0).toFixed(2)),
    avg_ms: Number((dur.avg ?? 0).toFixed(2)),
    med_ms: Number((dur.med ?? 0).toFixed(2)),
    p90_ms: Number((dur['p(90)'] ?? 0).toFixed(2)),
    p95_ms: Number((dur['p(95)'] ?? 0).toFixed(2)),
    max_ms: Number((dur.max ?? 0).toFixed(2)),
    error_rate: Number((fail.rate ?? 0).toFixed(6)),
    checks_rate: Number((chk.rate ?? 0).toFixed(6)),
  };

  const summary = [
    '',
    '====================================================',
    '  RINGKASAN BENCHMARK GRAFANA k6',
    '====================================================',
    `  Target URL        : ${BASE_URL}`,
    `  Total Requests    : ${metricsObj.total_requests}`,
    `  Throughput (RPS)  : ${metricsObj.rps.toFixed(2)} req/s`,
    `  Avg Latency       : ${metricsObj.avg_ms.toFixed(2)} ms`,
    `  p(95) Latency     : ${metricsObj.p95_ms.toFixed(2)} ms (Target < 300 ms)`,
    `  Error Rate        : ${(metricsObj.error_rate * 100).toFixed(3)}% (Target < 1.000%)`,
    '====================================================',
    '',
  ].join('\n');

  const outputs = { stdout: summary };
  if (__ENV.SUMMARY_JSON) {
    outputs[__ENV.SUMMARY_JSON] = JSON.stringify(metricsObj, null, 2);
  }
  return outputs;
}
