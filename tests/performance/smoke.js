import http from 'k6/http';
import { check, sleep } from 'k6';
import { API_PARAMS, url } from './config.js';

export const options = {
  vus: 1,
  duration: '30s',
  thresholds: {
    checks: ['rate==1'],
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<1500']
  }
};

export default function () {
  const response = http.get(url('/api/health'));
  check(response, { 'health endpoint returns 200': r => r.status === 200 });
  const jobs = http.get(url('/api/jobs'), API_PARAMS);
  check(jobs, { 'authenticated jobs API returns 200': r => r.status === 200 });
  sleep(1);
}
