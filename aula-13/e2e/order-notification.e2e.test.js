// E2E: os dois serviços reais rodando (docker compose), sem mocks.
const API_URL = process.env.API_URL || 'http://localhost:3000';
const NOTIFICATIONS_URL = process.env.NOTIFICATIONS_URL || 'http://localhost:3001';

async function http(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: res.status, data: await res.json() };
}

describe('E2E: Fluxo Pedido → Notificação', () => {
  it('deve disparar notificação ao criar pedido', async () => {
    const order = await http('POST', `${API_URL}/orders`, {
      product: 'Monitor 4K',
      quantity: 2,
      customerEmail: 'e2e-test@technova.com'
    });

    expect(order.status).toBe(201);
    expect(order.data.notificationSent).toBe(true);

    const notif = await http('GET', `${NOTIFICATIONS_URL}/notifications/${order.data.id}`);
    expect(notif.status).toBe(200);
    expect(notif.data.total).toBe(1);
    expect(notif.data.notifications[0]).toMatchObject({
      orderId: order.data.id,
      type: 'order_created',
      customerEmail: 'e2e-test@technova.com',
      status: 'sent'
    });
  });

  it('deve registrar uma notificação para cada pedido diferente', async () => {
    const orders = [];
    for (let i = 0; i < 3; i++) {
      const res = await http('POST', `${API_URL}/orders`, {
        product: `Produto E2E ${i}`,
        quantity: i + 1,
        customerEmail: `e2e-${i}@technova.com`
      });
      orders.push(res.data);
    }

    const all = await http('GET', `${NOTIFICATIONS_URL}/notifications`);
    expect(all.data.total).toBeGreaterThanOrEqual(3);

    for (const order of orders) {
      const notif = await http('GET', `${NOTIFICATIONS_URL}/notifications/${order.id}`);
      expect(notif.data.total).toBe(1);
    }
  });

  it('health checks de ambos os serviços devem responder', async () => {
    const api = await http('GET', `${API_URL}/health`);
    const notif = await http('GET', `${NOTIFICATIONS_URL}/health`);
    expect(api.status).toBe(200);
    expect(notif.status).toBe(200);
    expect(notif.data.service).toBe('technova-notifications');
  });
});
