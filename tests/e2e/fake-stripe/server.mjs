import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';

const PORT = Number(process.env.PORT ?? 12111);
const SESSIONS_PATH = '/v1/checkout/sessions';
const sessions = new Map();

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function sendJson(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json',
    'content-length': Buffer.byteLength(payload),
  });
  res.end(payload);
}

function sendError(res, status, message) {
  sendJson(res, status, { error: { type: 'invalid_request_error', message } });
}

function toResponse(session) {
  return {
    id: session.id,
    object: 'checkout.session',
    url: session.url,
    status: session.status,
    payment_status: session.paymentStatus,
    expires_at: session.expiresAt,
    client_reference_id: session.clientReferenceId,
    metadata: session.metadata,
  };
}

function createSession(form) {
  const metadata = {};
  for (const [key, value] of form) {
    const match = /^metadata\[(.+)\]$/.exec(key);
    if (match) {
      metadata[match[1]] = value;
    }
  }
  const id = `cs_test_${randomBytes(12).toString('hex')}`;
  const expiresAt = Number(form.get('expires_at')) || Math.floor(Date.now() / 1000) + 24 * 3600;
  const session = {
    id,
    url: `http://localhost:3999/pay/${id}`,
    status: 'open',
    paymentStatus: 'unpaid',
    expiresAt,
    clientReferenceId: form.get('client_reference_id'),
    metadata,
  };
  sessions.set(id, session);
  return session;
}

async function route(req, res) {
  const { pathname } = new URL(req.url, 'http://localhost');
  const parts = pathname.split('/').filter(Boolean);

  if (req.method === 'GET' && pathname === '/health') {
    return sendJson(res, 200, { ok: true, sessions: sessions.size });
  }

  if (req.method === 'POST' && pathname === SESSIONS_PATH) {
    const form = new URLSearchParams(await readBody(req));
    return sendJson(res, 200, toResponse(createSession(form)));
  }

  if (parts[0] === 'v1' && parts[1] === 'checkout' && parts[2] === 'sessions' && parts[3]) {
    const session = sessions.get(parts[3]);
    if (!session) {
      return sendError(res, 404, `No such checkout session: '${parts[3]}'`);
    }
    if (req.method === 'GET' && parts.length === 4) {
      return sendJson(res, 200, toResponse(session));
    }
    if (req.method === 'POST' && parts[4] === 'expire' && parts.length === 5) {
      if (session.status !== 'open') {
        return sendError(
          res,
          400,
          `Only Checkout Sessions with a status of open can be expired. This session is ${session.status}.`,
        );
      }
      session.status = 'expired';
      return sendJson(res, 200, toResponse(session));
    }
  }

  if (req.method === 'POST' && parts[0] === '__test' && parts[1] === 'complete' && parts[2]) {
    const session = sessions.get(parts[2]);
    if (!session) {
      return sendError(res, 404, `No such checkout session: '${parts[2]}'`);
    }
    session.status = 'complete';
    session.paymentStatus = 'paid';
    return sendJson(res, 200, toResponse(session));
  }

  return sendError(res, 404, `Unrecognized request URL (${req.method}: ${pathname}).`);
}

createServer((req, res) => {
  route(req, res).catch(() => sendError(res, 500, 'Internal error'));
}).listen(PORT, '0.0.0.0', () => {
  process.stdout.write(`fake-stripe listening on ${PORT}\n`);
});
