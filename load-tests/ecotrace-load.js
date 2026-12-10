import http from 'k6/http';
import { check, sleep } from 'k6';

// Gradual ramp-up: 50 -> 100 -> 250 -> 500 concurrent users
export const options = {
  stages: [
    { duration: '30s', target: 50 },
    { duration: '30s', target: 100 },
    { duration: '30s', target: 250 },
    { duration: '30s', target: 500 },
    { duration: '20s', target: 0 },
  ],
  thresholds: {
    http_req_duration: ['p(95)<500'],
    http_req_failed: ['rate<0.05'],
  },
};

const BASE_URL = __ENV.BASE_URL || 'http://localhost:5000';

export default function () {
  const healthRes = http.get(`${BASE_URL}/health/live`);
  check(healthRes, { 'health 200': (r) => r.status === 200 });

  const statsRes = http.get(`${BASE_URL}/api/v1/analytics/public`);
  check(statsRes, { 'public stats 200 or 429': (r) => r.status === 200 || r.status === 429 });

  sleep(1);
}
