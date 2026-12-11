const express = require('express');
const cors = require('cors');
const { version } = require('./package.json');

const app = express();

app.use(cors());
app.use(express.json());

const NOTIFICATIONS_URL = process.env.NOTIFICATIONS_URL || 'http://localhost:3001';
const NOTIFICATIONS_TIMEOUT_MS = Number(process.env.NOTIFICATIONS_TIMEOUT_MS || 2000);

// Health check
app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    service: 'technova-api',
    timestamp: new Date().toISOString(),
    version,
    commit: process.env.APP_COMMIT || 'local'
  });
});

const orders = [
  { id: 'order-1', product: 'Notebook TechNova Pro', quantity: 2, status: 'pending' },
  { id: 'order-2', product: 'Monitor UltraWide 34"', quantity: 1, status: 'shipped' },
  { id: 'order-3', product: 'Teclado Mecânico RGB', quantity: 5, status: 'delivered' }
];

// Envia a notificação ao technova-notifications. Nunca lança: o pedido não pode
// falhar porque o serviço de notificações está fora (degradação graciosa).
async function notificar(order) {
  try {
    const res = await fetch(`${NOTIFICATIONS_URL}/notifications/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderId: order.id,
        customerEmail: order.customerEmail,
        type: 'order_created',
        message: `Pedido ${order.id} criado: ${order.quantity}x ${order.product}`
      }),
      signal: AbortSignal.timeout(NOTIFICATIONS_TIMEOUT_MS)
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    console.log(`[ORDER] Notificação enviada para o pedido ${order.id}`);
    return true;
  } catch (error) {
    console.error(`[ORDER] Falha ao enviar notificação do pedido ${order.id}: ${error.message}`);
    return false;
  }
}

const router = express.Router();

router.get('/', (req, res) => {
  res.json(orders);
});

router.get('/:id', (req, res) => {
  const order = orders.find((o) => o.id === req.params.id);
  if (!order) {
    return res.status(404).json({ error: 'Order not found' });
  }
  res.json(order);
});

router.post('/', async (req, res) => {
  const { product, quantity, customerEmail } = req.body || {};
  if (!product || !quantity) {
    return res.status(400).json({ error: 'Product and quantity are required' });
  }
  const order = {
    id: `order-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    product,
    quantity,
    customerEmail: customerEmail || 'cliente@technova.com',
    status: 'created',
    createdAt: new Date().toISOString()
  };
  orders.push(order);
  order.notificationSent = await notificar(order);
  res.status(201).json(order);
});

// /api/orders (contrato das aulas anteriores) e /orders (contrato da aula 13)
app.use('/api/orders', router);
app.use('/orders', router);

// Só inicia o servidor se não estiver em modo de teste
if (process.env.NODE_ENV !== 'test') {
  const PORT = process.env.PORT || 3000;
  app.listen(PORT, () => {
    console.log(`TechNova API rodando na porta ${PORT} (notificações: ${NOTIFICATIONS_URL})`);
  });
}

module.exports = app;
