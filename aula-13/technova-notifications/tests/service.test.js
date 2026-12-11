const notificationService = require('../src/services/notificationService');

describe('notificationService', () => {
  beforeEach(() => notificationService.clear());

  it('create gera id único, status sent e data ISO', () => {
    const a = notificationService.create({ orderId: '1', customerEmail: 'a@b.com', type: 't', message: 'm' });
    const b = notificationService.create({ orderId: '1', customerEmail: 'a@b.com', type: 't', message: 'm' });
    expect(a.id).not.toBe(b.id);
    expect(a.status).toBe('sent');
    expect(new Date(a.createdAt).toISOString()).toBe(a.createdAt);
  });

  it('getAll devolve uma cópia (o estado interno não é alterado por fora)', () => {
    notificationService.create({ orderId: '1', customerEmail: 'a@b.com', type: 't', message: 'm' });
    const lista = notificationService.getAll();
    lista.pop();
    expect(notificationService.getAll()).toHaveLength(1);
  });

  it('getByOrderId compara como string', () => {
    notificationService.create({ orderId: '7', customerEmail: 'a@b.com', type: 't', message: 'm' });
    expect(notificationService.getByOrderId(7)).toHaveLength(1);
    expect(notificationService.getByOrderId('8')).toHaveLength(0);
  });

  it('clear remove tudo', () => {
    notificationService.create({ orderId: '1', customerEmail: 'a@b.com', type: 't', message: 'm' });
    notificationService.clear();
    expect(notificationService.getAll()).toEqual([]);
  });
});
