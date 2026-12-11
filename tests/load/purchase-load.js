import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter } from 'k6/metrics';
import crypto from 'k6/crypto';
import { textSummary } from 'https://jslib.k6.io/k6-summary/0.1.0/index.js';

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';
const WEBHOOK_SECRET = __ENV.STRIPE_WEBHOOK_SECRET || 'whsec_local_placeholder';
const ADMIN_EMAIL = __ENV.ADMIN_EMAIL || 'admin@visto.local';
const ADMIN_PASSWORD = __ENV.ADMIN_PASSWORD || 'change-me-admin-123';
const BROWSER_VUS = Number(__ENV.BROWSER_VUS || 80);
const BUYER_VUS = Number(__ENV.BUYER_VUS || 20);
const DURATION = __ENV.DURATION || '5m';
const BUYER_PASSWORD = 'load-password-123';
const TOP_UP_STOCK = 100000;
const MAX_TOP_UP_VARIANTS = 6;
const JSON_HEADERS = { 'Content-Type': 'application/json' };

const SHAPES = ['ROUND', 'SQUARE', 'RECTANGLE', 'AVIATOR', 'CAT_EYE', 'OVAL'];
const MATERIALS = ['ACETATE', 'METAL', 'TITANIUM'];
const FRAME_SIZES = ['S', 'M', 'L'];
const SORTS = ['newest', 'price_asc', 'price_desc', 'name_asc'];

const ordersCreated = new Counter('orders_created');
const ordersPaid = new Counter('orders_paid');
const ordersConflict = new Counter('orders_conflict');
const cartConflict = new Counter('cart_conflict');

export const options = {
  scenarios: {
    browsers: {
      executor: 'constant-vus',
      exec: 'browse',
      vus: BROWSER_VUS,
      duration: DURATION,
    },
    buyers: {
      executor: 'constant-vus',
      exec: 'buy',
      vus: BUYER_VUS,
      duration: DURATION,
    },
  },
  summaryTrendStats: ['avg', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
  thresholds: {
    'http_req_duration{type:read}': ['p(95)<300'],
    'http_req_duration{type:create_order}': ['p(95)<800'],
    http_req_failed: ['rate<0.01'],
    'http_req_duration{name:list_products}': ['max>=0'],
    'http_req_duration{name:product_detail}': ['max>=0'],
    'http_req_duration{name:add_cart_item}': ['max>=0'],
    'http_req_duration{name:create_order}': ['max>=0'],
    'http_req_duration{name:webhook}': ['max>=0'],
    'http_req_duration{name:get_order}': ['max>=0'],
    'http_req_duration{name:login}': ['max>=0'],
    'http_req_duration{name:register}': ['max>=0'],
    checks: ['rate>0.99'],
  },
};

function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function think() {
  sleep(1 + Math.random() * 2);
}

function tags(type, name) {
  return { type, name };
}

function authHeaders(token) {
  return { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
}

function login(email, password) {
  const response = http.post(`${BASE_URL}/auth/login`, JSON.stringify({ email, password }), {
    headers: JSON_HEADERS,
    tags: tags('write', 'login'),
  });
  if (response.status !== 200) {
    throw new Error(`Login failed for ${email}: ${response.status} ${response.body}`);
  }
  return response.json('tokens.accessToken');
}

function randomListQuery() {
  const params = [
    `page=${1 + Math.floor(Math.random() * 2)}`,
    'pageSize=20',
    `sort=${pick(SORTS)}`,
  ];
  const roll = Math.random();
  if (roll < 0.3) params.push(`shape=${pick(SHAPES)}`);
  else if (roll < 0.6) params.push(`material=${pick(MATERIALS)}`);
  else if (roll < 0.8) params.push(`frameSize=${pick(FRAME_SIZES)}`);
  return params.join('&');
}

export function setup() {
  const runId = `${Date.now()}`;

  const list = http.get(`${BASE_URL}/products?page=1&pageSize=50`);
  if (list.status !== 200) {
    throw new Error(`Cannot list products: ${list.status}`);
  }
  const products = list.json('data');
  const slugs = products.map((product) => product.slug);

  const adminToken = login(ADMIN_EMAIL, ADMIN_PASSWORD);
  const variants = [];
  for (const summary of products) {
    if (variants.length >= MAX_TOP_UP_VARIANTS) break;
    if (!summary.isPurchasable) continue;
    const detail = http.get(`${BASE_URL}/products/${summary.slug}`).json();
    for (const variant of detail.variants) {
      if (variants.length >= MAX_TOP_UP_VARIANTS) break;
      if (!variant.isPurchasable) continue;
      const topUp = http.patch(
        `${BASE_URL}/admin/products/${detail.id}/variants/${variant.id}`,
        JSON.stringify({ stock: TOP_UP_STOCK }),
        { headers: authHeaders(adminToken) },
      );
      if (topUp.status === 200) variants.push(variant.id);
    }
  }
  if (variants.length === 0) {
    throw new Error('No purchasable variant could be topped up');
  }

  const buyers = [];
  for (let index = 0; index < BUYER_VUS; index += 1) {
    const email = `load-${runId}-${index}@example.com`;
    const register = http.post(
      `${BASE_URL}/auth/register`,
      JSON.stringify({
        email,
        password: BUYER_PASSWORD,
        firstName: 'Load',
        lastName: `Buyer${index}`,
      }),
      { headers: JSON_HEADERS, tags: tags('write', 'register') },
    );
    if (register.status !== 201) {
      throw new Error(`Register failed: ${register.status} ${register.body}`);
    }
    buyers.push({ email, token: login(email, BUYER_PASSWORD) });
  }

  return { slugs, variants, buyers };
}

export function browse(data) {
  const list = http.get(`${BASE_URL}/products?${randomListQuery()}`, {
    tags: tags('read', 'list_products'),
  });
  check(list, {
    'list products 200': (response) => response.status === 200,
    'list products has meta': (response) =>
      response.status === 200 && response.json('meta.total') !== undefined,
  });
  think();

  const detail = http.get(`${BASE_URL}/products/${pick(data.slugs)}`, {
    tags: tags('read', 'product_detail'),
  });
  check(detail, { 'product detail 200': (response) => response.status === 200 });
  think();
}

function signWebhook(payload) {
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = crypto.hmac('sha256', WEBHOOK_SECRET, `${timestamp}.${payload}`, 'hex');
  return `t=${timestamp},v1=${signature}`;
}

function buildCompletedEvent(orderId, sessionId) {
  return JSON.stringify({
    id: `evt_load_${__VU}_${__ITER}_${Date.now()}`,
    object: 'event',
    type: 'checkout.session.completed',
    data: {
      object: {
        id: sessionId,
        object: 'checkout.session',
        payment_status: 'paid',
        client_reference_id: orderId,
        metadata: { orderId },
      },
    },
  });
}

export function buy(data) {
  const buyer = data.buyers[__VU % data.buyers.length];
  const headers = authHeaders(buyer.token);
  const conflictOk = { responseCallback: http.expectedStatuses(201, 409) };

  const add = http.post(
    `${BASE_URL}/cart/items`,
    JSON.stringify({ variantId: pick(data.variants), quantity: 1 }),
    { headers, tags: tags('write', 'add_cart_item'), ...conflictOk },
  );
  if (add.status === 409) {
    cartConflict.add(1);
    think();
    return;
  }
  check(add, { 'add to cart 201': (response) => response.status === 201 });
  think();

  const create = http.post(`${BASE_URL}/orders`, null, {
    headers,
    tags: tags('create_order', 'create_order'),
    ...conflictOk,
  });
  if (create.status === 409) {
    ordersConflict.add(1);
    think();
    return;
  }
  const isCreated = check(create, {
    'create order 201': (response) => response.status === 201,
    'create order has checkoutUrl': (response) =>
      response.status === 201 && typeof response.json('checkoutUrl') === 'string',
  });
  if (!isCreated) {
    think();
    return;
  }
  ordersCreated.add(1);
  const orderId = create.json('orderId');
  const sessionId = create.json('checkoutUrl').split('?')[0].split('/').pop();
  think();

  const payload = buildCompletedEvent(orderId, sessionId);
  const webhook = http.post(`${BASE_URL}/payments/webhook`, payload, {
    headers: { 'Content-Type': 'application/json', 'stripe-signature': signWebhook(payload) },
    tags: tags('write', 'webhook'),
  });
  check(webhook, { 'webhook 200': (response) => response.status === 200 });
  sleep(1);

  const order = http.get(`${BASE_URL}/orders/${orderId}`, {
    headers,
    tags: tags('read', 'get_order'),
  });
  check(order, { 'get order 200': (response) => response.status === 200 });
  if (order.status === 200 && order.json('status') === 'PAID') {
    ordersPaid.add(1);
  }
  think();
}

export function handleSummary(data) {
  return {
    '/scripts/results/summary.json': JSON.stringify(data, null, 2),
    stdout: textSummary(data, { indent: ' ', enableColors: false }),
  };
}
