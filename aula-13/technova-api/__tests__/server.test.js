const request = require('supertest');
const app = require('../server');

const okFetch = () => Promise.resolve({ ok: true, status: 201, json: async () => ({}) });

afterEach(() => {
  jest.restoreAllMocks();
});

describe('Health Check', () => {
  it('GET /health deve retornar 200, status ok, versão e commit', async () => {
    const res = await request(app).get('/health');
    expect(res.statusCode).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.service).toBe('technova-api');
    expect(res.body.version).toBe(require('../package.json').version);
    expect(res.body.commit).toBeDefined();
    expect(res.body.timestamp).toBeDefined();
  });
});

describe('Orders API', () => {
  it('GET /api/orders e GET /orders retornam a mesma lista', async () => {
    const a = await request(app).get('/api/orders');
    const b = await request(app).get('/orders');
    expect(a.statusCode).toBe(200);
    expect(Array.isArray(a.body)).toBe(true);
    expect(b.body).toEqual(a.body);
  });

  it('GET /orders/:id retorna o pedido ou 404', async () => {
    expect((await request(app).get('/orders/order-1')).body.product).toBe('Notebook TechNova Pro');
    expect((await request(app).get('/orders/nao-existe')).statusCode).toBe(404);
  });

  it('POST /orders sem product/quantity retorna 400 e não notifica', async () => {
    const spy = jest.spyOn(global, 'fetch').mockImplementation(okFetch);
    const res = await request(app).post('/orders').send({ product: 'X' });
    expect(res.statusCode).toBe(400);
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('Integração com technova-notifications', () => {
  it('POST /orders cria o pedido e envia a notificação', async () => {
    const spy = jest.spyOn(global, 'fetch').mockImplementation(okFetch);
    const res = await request(app)
      .post('/orders')
      .send({ product: 'Notebook', quantity: 1, customerEmail: 'teste@email.com' });

    expect(res.statusCode).toBe(201);
    expect(res.body.notificationSent).toBe(true);
    expect(spy).toHaveBeenCalledTimes(1);
    const [url, opts] = spy.mock.calls[0];
    expect(url).toMatch(/\/notifications\/send$/);
    const body = JSON.parse(opts.body);
    expect(body).toMatchObject({ orderId: res.body.id, customerEmail: 'teste@email.com', type: 'order_created' });
  });

  it('usa e-mail padrão quando o cliente não informa', async () => {
    const spy = jest.spyOn(global, 'fetch').mockImplementation(okFetch);
    await request(app).post('/api/orders').send({ product: 'Mouse', quantity: 3 });
    expect(JSON.parse(spy.mock.calls[0][1].body).customerEmail).toBe('cliente@technova.com');
  });

  it('degradação graciosa: notifications fora do ar → pedido criado com notificationSent=false', async () => {
    jest.spyOn(global, 'fetch').mockRejectedValue(new Error('ECONNREFUSED'));
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const res = await request(app).post('/orders').send({ product: 'Monitor', quantity: 2 });
    expect(res.statusCode).toBe(201);
    expect(res.body.notificationSent).toBe(false);
  });

  it('notifications respondendo erro HTTP → notificationSent=false', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue({ ok: false, status: 500 });
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const res = await request(app).post('/orders').send({ product: 'Cabo', quantity: 1 });
    expect(res.statusCode).toBe(201);
    expect(res.body.notificationSent).toBe(false);
  });
});
