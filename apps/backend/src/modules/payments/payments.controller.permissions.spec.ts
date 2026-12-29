import { ForbiddenException } from '@nestjs/common';
import { PaymentsController } from './payments.controller';

const payments = { create: jest.fn().mockResolvedValue({ id: 'payment' }), voidPayment: jest.fn() };
const controller = new PaymentsController(payments as never);
const user = { id: 'office', role: 'SECRETARIA' as const, portfolioIds: [] };
const dto = {
  loanId: 'loan',
  clientId: 1,
  amount: 100,
  paymentMethod: 'CASH' as const,
  paymentDate: '2026-12-28',
};

beforeEach(() => jest.clearAllMocks());

test.each([{ lateFeeOverride: 0 }, { lateFeeOverride: 10 }, { discountAmount: 1 }])(
  'requires payments.waiveLateFees for %j',
  async (override) => {
    await expect(controller.create({ ...dto, ...override }, user)).rejects.toThrow(
      ForbiddenException,
    );
    expect(payments.create).not.toHaveBeenCalled();
  },
);

test('accepts explicit waiver grants without granting admin scope', async () => {
  await controller.create(
    { ...dto, lateFeeOverride: 0 },
    { ...user, permissions: { 'payments.waiveLateFees': true } },
  );
  expect(payments.create).toHaveBeenCalledWith(
    expect.objectContaining({ isAdmin: false, unrestricted: true }),
    expect.objectContaining({ lateFeeOverride: 0 }),
    user.id,
  );
});

test('accepts a normal payment without waiver privileges', async () => {
  await controller.create({ ...dto, discountAmount: 0 }, user);
  expect(payments.create).toHaveBeenCalledTimes(1);
});

test('requires payments.void independently of all-portfolio access', async () => {
  await expect(controller.voidPayment('payment', {}, user)).rejects.toThrow(ForbiddenException);
  await controller.voidPayment('payment', {}, { ...user, permissions: { 'payments.void': true } });
  expect(payments.voidPayment).toHaveBeenCalledTimes(1);
});
