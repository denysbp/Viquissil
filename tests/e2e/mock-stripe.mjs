// Local mock of the Stripe Checkout Sessions API used only by the E2E test (never in production).
import http from 'node:http';
const sessions = [];
export function startMockStripe(port = 4242) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        if (req.method === 'GET' && req.url === '/__last') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify(sessions.at(-1) || null));
        }
        if (req.method === 'POST' && req.url === '/v1/checkout/sessions') {
          const p = new URLSearchParams(body);
          const auth = req.headers.authorization;
          const amount = [...p]
            .filter(([k]) => /unit_amount\]$/.test(k))
            .reduce((s, [, v]) => s + Number(v), 0);
          const id = 'cs_test_mock' + Date.now().toString(36) + (sessions.length + 1);
          const s = {
            id,
            object: 'checkout.session',
            url: 'https://checkout.stripe.com/c/pay/' + id,
            amount_total: amount,
            currency: 'eur',
            metadata: { booking_id: p.get('metadata[booking_id]') },
            success_url: p.get('success_url'),
            cancel_url: p.get('cancel_url'),
            auth,
            params: Object.fromEntries(p),
          };
          sessions.push(s);
          res.writeHead(200, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify(s));
        }
        res.writeHead(404);
        res.end('{}');
      });
    });
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}
