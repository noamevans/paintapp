import http from 'k6/http';
import { check, sleep } from 'k6';
import { API_PARAMS, url } from './config.js';

export const options = {
  stages: [
    { duration: '1m', target: 5 },
    { duration: '3m', target: 20 },
    { duration: '1m', target: 0 }
  ],
  thresholds: {
    checks: ['rate==1'],
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<1500']
  }
};

export default function () {
  check(http.get(url('/')), { 'public site returns 200': r => r.status === 200 });
  check(http.get(url('/api/health')), { 'health endpoint returns 200': r => r.status === 200 });
  check(http.get(url('/api/jobs'), API_PARAMS), { 'authenticated jobs API returns 200': r => r.status === 200 });
  sleep(1);
}
