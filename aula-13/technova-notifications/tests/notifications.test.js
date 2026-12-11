const request = require('supertest');
const app = require('../src/server');
const notificationService = require('../src/services/notificationService');

const payload = (over = {}) => ({
  orderId: 'order-001',
  customerEmail: 'teste@email.com',
  type: 'order_created',
  message: 'Seu pedido foi criado',
  ...over
});

describe('API de Notificações', () => {
  beforeEach(() => {
    notificationService.clear();
  });

  describe('GET /health', () => {
    it('deve retornar status healthy', async () => {
      const res = await request(app).get('/health');
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('healthy');
      expect(res.body.service).toBe('technova-notifications');
      expect(typeof res.body.uptime).toBe('number');
    });
  });

  describe('POST /notifications/send', () => {
    it('deve criar notificação com dados válidos', async () => {
      const res = await request(app).post('/notifications/send').send(payload());

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.notification.orderId).toBe('order-001');
      expect(res.body.notification.status).toBe('sent');
      expect(res.body.notification.id).toMatch(/^notif-/);
    });

    it('deve retornar 400 sem campos obrigatórios', async () => {
      const res = await request(app).post('/notifications/send').send({ orderId: 'order-001' });

      expect(res.status).toBe(400);
      expect(res.body.error).toContain('Campos obrigatórios');
      expect(res.body.faltando).toEqual(['customerEmail', 'type', 'message']);
    });

    it('deve retornar 400 com corpo vazio', async () => {
      const res = await request(app).post('/notifications/send');
      expect(res.status).toBe(400);
      expect(res.body.faltando).toHaveLength(4);
    });

    it('deve aceitar orderId numérico (normaliza para string)', async () => {
      const res = await request(app).post('/notifications/send').send(payload({ orderId: 42 }));
      expect(res.status).toBe(201);
      expect(res.body.notification.orderId).toBe('42');
    });
  });

  describe('GET /notifications', () => {
    it('deve listar notificações enviadas', async () => {
      await request(app).post('/notifications/send').send(payload({ orderId: 'order-002' }));

      const res = await request(app).get('/notifications');
      expect(res.status).toBe(200);
      expect(res.body.total).toBe(1);
      expect(res.body.notifications[0].orderId).toBe('order-002');
    });

    it('deve retornar lista vazia quando não há notificações', async () => {
      const res = await request(app).get('/notifications');
      expect(res.body).toEqual({ total: 0, notifications: [] });
    });
  });

  describe('GET /notifications/:orderId', () => {
    it('deve filtrar notificações pelo pedido', async () => {
      await request(app).post('/notifications/send').send(payload({ orderId: 'A' }));
      await request(app).post('/notifications/send').send(payload({ orderId: 'B' }));
      await request(app).post('/notifications/send').send(payload({ orderId: 'A', type: 'order_shipped' }));

      const res = await request(app).get('/notifications/A');
      expect(res.status).toBe(200);
      expect(res.body.orderId).toBe('A');
      expect(res.body.total).toBe(2);
      expect(res.body.notifications.map((n) => n.type)).toEqual(['order_created', 'order_shipped']);
    });

    it('deve retornar total 0 para pedido sem notificações', async () => {
      const res = await request(app).get('/notifications/inexistente');
      expect(res.body.total).toBe(0);
    });
  });
});
