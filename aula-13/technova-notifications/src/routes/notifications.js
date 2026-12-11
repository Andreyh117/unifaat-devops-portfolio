const express = require('express');
const router = express.Router();
const notificationService = require('../services/notificationService');

const CAMPOS = ['orderId', 'customerEmail', 'type', 'message'];

// POST /notifications/send — Recebe e registra notificação
router.post('/send', (req, res) => {
  const body = req.body || {};
  const faltando = CAMPOS.filter((c) => !body[c]);

  // Validação
  if (faltando.length > 0) {
    return res.status(400).json({
      error: `Campos obrigatórios: ${CAMPOS.join(', ')}`,
      faltando
    });
  }

  const { orderId, customerEmail, type, message } = body;
  const notification = notificationService.create({
    orderId: String(orderId), customerEmail, type, message
  });

  console.log(`[NOTIFICATION] Enviada: ${type} (pedido: ${orderId})`);

  res.status(201).json({
    success: true,
    notification
  });
});

// GET /notifications — Lista todas as notificações
router.get('/', (req, res) => {
  const notifications = notificationService.getAll();
  res.json({
    total: notifications.length,
    notifications
  });
});

// GET /notifications/:orderId — Notificações de um pedido específico
router.get('/:orderId', (req, res) => {
  const notifications = notificationService.getByOrderId(req.params.orderId);
  res.json({
    orderId: req.params.orderId,
    total: notifications.length,
    notifications
  });
});

module.exports = router;
