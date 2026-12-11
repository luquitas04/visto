import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import Stripe from 'stripe';

const API_URL = process.env.API_URL ?? 'http://localhost:3000';
const FAKE_STRIPE_URL = process.env.FAKE_STRIPE_URL ?? 'http://localhost:12111';
const WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET ?? 'whsec_local_placeholder';
const ADMIN_EMAIL = process.env.ADMIN_EMAIL ?? 'admin@visto.local';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? 'change-me-admin-123';
const PRODUCT_SLUG = process.env.E2E_PRODUCT_SLUG ?? 'tinta';
const PASSWORD = 'e2e-password-123';
const QUANTITY = 2;
const POLL_INTERVAL_MS = 500;
const POLL_TIMEOUT_MS = 10_000;
const EXPIRATION_TIMEOUT_MS = 90_000;
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

const stripe = new Stripe('sk_test_e2e_signing');
const results = [];

function sleep(ms) {
  return new Promise((done) => setTimeout(done, ms));
}

function record(step, expected, actual) {
  const isOk = expected === actual;
  results.push({ step, expected, actual, result: isOk ? 'PASS' : 'FAIL' });
  return isOk;
}

async function request(method, path, { token, body, headers = {}, rawBody } = {}) {
  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers: {
      ...(body !== undefined && { 'content-type': 'application/json' }),
      ...(token && { authorization: `Bearer ${token}` }),
      ...headers,
    },
    body: rawBody ?? (body !== undefined ? JSON.stringify(body) : undefined),
  });
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { status: response.status, data };
}

async function expectStatus(step, expected, promise) {
  const response = await promise;
  record(step, expected, response.status);
  return response;
}

async function pollUntil(fetchValue, isDone, timeoutMs = POLL_TIMEOUT_MS) {
  const deadline = Date.now() + timeoutMs;
  let value = await fetchValue();
  while (!isDone(value) && Date.now() < deadline) {
    await sleep(POLL_INTERVAL_MS);
    value = await fetchValue();
  }
  return value;
}

async function registerCustomer(label) {
  const email = `e2e-${label}-${randomUUID().slice(0, 8)}@example.com`;
  const response = await expectStatus(
    `register ${label}`,
    201,
    request('POST', '/auth/register', {
      body: { email, password: PASSWORD, firstName: 'E2E', lastName: label },
    }),
  );
  return response.data.tokens.accessToken;
}

async function login(email, password) {
  const response = await expectStatus(
    'admin login',
    200,
    request('POST', '/auth/login', { body: { email, password } }),
  );
  return response.data.tokens.accessToken;
}

async function findVariant(adminToken) {
  const publicProduct = await request('GET', `/products/${PRODUCT_SLUG}`);
  const admin = await request('GET', `/admin/products/${publicProduct.data.id}`, { token: adminToken });
  const variant = admin.data.variants
    .filter((candidate) => candidate.isActive && candidate.stock >= QUANTITY * 10)
    .sort((a, b) => b.stock - a.stock)[0];
  if (!variant) {
    throw new Error(`No variant with enough stock in product ${PRODUCT_SLUG}`);
  }
  return { productId: publicProduct.data.id, variantId: variant.id };
}

async function readStock(adminToken, { productId, variantId }) {
  const admin = await request('GET', `/admin/products/${productId}`, { token: adminToken });
  return admin.data.variants.find((variant) => variant.id === variantId).stock;
}

async function addToCart(step, token, variantId) {
  return expectStatus(
    step,
    201,
    request('POST', '/cart/items', { token, body: { variantId, quantity: QUANTITY } }),
  );
}

async function createOrder(step, token, variantId) {
  await addToCart(`${step}: add to cart`, token, variantId);
  const response = await expectStatus(`${step}: POST /orders`, 201, request('POST', '/orders', { token }));
  const sessionId = new URL(response.data.checkoutUrl).pathname.split('/').pop();
  return { ...response.data, sessionId };
}

async function getOrder(token, orderId) {
  return request('GET', `/orders/${orderId}`, { token });
}

async function waitForOrder(token, orderId, isDone, timeoutMs) {
  const response = await pollUntil(() => getOrder(token, orderId), (value) => isDone(value.data), timeoutMs);
  return response.data;
}

function buildEvent(type, order, paymentStatus) {
  return JSON.stringify({
    id: `evt_e2e_${randomUUID().replaceAll('-', '')}`,
    object: 'event',
    type,
    data: {
      object: {
        id: order.sessionId,
        object: 'checkout.session',
        payment_status: paymentStatus,
        client_reference_id: order.orderId,
        metadata: { orderId: order.orderId },
      },
    },
  });
}

function sendWebhook(payload, signature) {
  return request('POST', '/payments/webhook', {
    rawBody: payload,
    headers: {
      'content-type': 'application/json',
      ...(signature && { 'stripe-signature': signature }),
    },
  });
}

function signedWebhook(payload) {
  return sendWebhook(payload, stripe.webhooks.generateTestHeaderString({ payload, secret: WEBHOOK_SECRET }));
}

async function readFakeSession(sessionId) {
  const response = await fetch(`${FAKE_STRIPE_URL}/v1/checkout/sessions/${sessionId}`);
  return response.json();
}

async function completeFakeSession(sessionId) {
  const response = await fetch(`${FAKE_STRIPE_URL}/__test/complete/${sessionId}`, { method: 'POST' });
  record('fake-stripe: complete session', 200, response.status);
}

function expireOrderInDatabase(orderId) {
  execFileSync(
    'docker',
    [
      'compose',
      'exec',
      '-T',
      'postgres',
      'psql',
      '-U',
      'visto',
      '-d',
      'order_db',
      '-c',
      `UPDATE orders SET expires_at = now() - interval '1 minute' WHERE id = '${orderId}'`,
    ],
    { cwd: REPO_ROOT, stdio: 'pipe' },
  );
}

async function run() {
  const adminToken = await login(ADMIN_EMAIL, ADMIN_PASSWORD);
  const target = await findVariant(adminToken);
  const { variantId } = target;
  const customer = await registerCustomer('buyer');
  const stranger = await registerCustomer('stranger');
  const initialStock = await readStock(adminToken, target);

  console.log('Scenario b: create order and reserve stock');
  const paidOrder = await createOrder('b', customer, variantId);
  record('b: checkoutUrl present', true, typeof paidOrder.checkoutUrl === 'string' && paidOrder.checkoutUrl.length > 0);
  record('b: expiresAt present', true, !Number.isNaN(Date.parse(paidOrder.expiresAt)));
  const pending = await expectStatus('b: GET /orders/:id', 200, getOrder(customer, paidOrder.orderId));
  record('b: status PENDING_PAYMENT', 'PENDING_PAYMENT', pending.data.status);
  record('b: stock reserved', initialStock - QUANTITY, await readStock(adminToken, target));

  console.log('Scenario c: payment completed webhook');
  await completeFakeSession(paidOrder.sessionId);
  const completed = buildEvent('checkout.session.completed', paidOrder, 'paid');
  await expectStatus('c: signed completed webhook', 200, signedWebhook(completed));
  const paid = await waitForOrder(customer, paidOrder.orderId, (order) => order.status === 'PAID');
  record('c: order PAID', 'PAID', paid.status);
  const cart = await expectStatus('c: GET /cart', 200, request('GET', '/cart', { token: customer }));
  record('c: cart empty', 0, cart.data.itemCount);
  await expectStatus('c: replayed webhook', 200, signedWebhook(completed));
  await sleep(1500);
  const replayed = await getOrder(customer, paidOrder.orderId);
  record('c: still PAID after replay', 'PAID', replayed.data.status);
  record('c: stock stays consumed', initialStock - QUANTITY, await readStock(adminToken, target));

  console.log('Scenario d: checkout session expired webhook');
  const failedOrder = await createOrder('d', customer, variantId);
  record('d: stock reserved', initialStock - 2 * QUANTITY, await readStock(adminToken, target));
  await expectStatus(
    'd: signed expired webhook',
    200,
    signedWebhook(buildEvent('checkout.session.expired', failedOrder, 'unpaid')),
  );
  const failed = await waitForOrder(customer, failedOrder.orderId, (order) => order.status === 'CANCELLED');
  record('d: order CANCELLED', 'CANCELLED', failed.status);
  record('d: cancelReason PAYMENT_FAILED', 'PAYMENT_FAILED', failed.cancelReason);
  record('d: stock released', initialStock - QUANTITY, await readStock(adminToken, target));

  console.log('Scenario e: replaced pending order');
  const thirdOrder = await createOrder('e', customer, variantId);
  const fourthOrder = await createOrder('e (replacement)', customer, variantId);
  const replaced = await waitForOrder(customer, thirdOrder.orderId, (order) => order.status === 'CANCELLED');
  record('e: third order CANCELLED', 'CANCELLED', replaced.status);
  record('e: cancelReason REPLACED', 'REPLACED', replaced.cancelReason);
  const fourth = await getOrder(customer, fourthOrder.orderId);
  record('e: fourth order PENDING_PAYMENT', 'PENDING_PAYMENT', fourth.data.status);

  console.log('Scenario f: admin transitions and access control');
  const shipped = await expectStatus(
    'f: admin PATCH paid -> SHIPPED',
    200,
    request('PATCH', `/admin/orders/${paidOrder.orderId}`, { token: adminToken, body: { status: 'SHIPPED' } }),
  );
  record('f: order SHIPPED', 'SHIPPED', shipped.data.status);
  await expectStatus(
    'f: admin PATCH cancelled -> SHIPPED',
    409,
    request('PATCH', `/admin/orders/${failedOrder.orderId}`, { token: adminToken, body: { status: 'SHIPPED' } }),
  );
  await expectStatus('f: other customer GET order', 404, getOrder(stranger, paidOrder.orderId));
  const unsignedPayload = buildEvent('checkout.session.completed', fourthOrder, 'paid');
  await expectStatus('f: webhook without signature', 400, sendWebhook(unsignedPayload));
  await expectStatus(
    'f: webhook with bad signature',
    400,
    sendWebhook(
      unsignedPayload,
      stripe.webhooks.generateTestHeaderString({ payload: unsignedPayload, secret: 'whsec_wrong_secret' }),
    ),
  );
  const stillPending = await getOrder(customer, fourthOrder.orderId);
  record('f: fourth order untouched by rejected webhooks', 'PENDING_PAYMENT', stillPending.data.status);

  console.log('Scenario g: expiration job (up to 90 s)');
  expireOrderInDatabase(fourthOrder.orderId);
  const expired = await waitForOrder(
    customer,
    fourthOrder.orderId,
    (order) => order.status === 'CANCELLED',
    EXPIRATION_TIMEOUT_MS,
  );
  record('g: order CANCELLED', 'CANCELLED', expired.status);
  record('g: cancelReason EXPIRED', 'EXPIRED', expired.cancelReason);
  const fakeSession = await readFakeSession(fourthOrder.sessionId);
  record('g: fake-stripe session expired', 'expired', fakeSession.status);
  record('g: stock fully released', initialStock - QUANTITY, await readStock(adminToken, target));
}

try {
  await run();
} catch (error) {
  record('unexpected error', 'none', error instanceof Error ? error.message : String(error));
}

console.table(results);
const failures = results.filter((row) => row.result === 'FAIL');
console.log(`${results.length - failures.length}/${results.length} checks passed`);
process.exit(failures.length > 0 ? 1 : 0);
