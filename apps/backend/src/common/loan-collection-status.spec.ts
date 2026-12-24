import { DEFAULT_UPCOMING_WINDOW_DAYS, getLoanCollectionStatus } from './loan-collection-status';

const now = new Date(2026, 6, 10);
const loan = {
  balance: 1000,
  interestType: 'FIXED',
  endDate: new Date(2026, 11, 30),
  schedule: [] as Array<{ dueDate: Date; status: string }>,
};

describe('getLoanCollectionStatus', () => {
  it('uses the configured grace period for pending and late installments', () => {
    expect(
      getLoanCollectionStatus(
        { ...loan, schedule: [{ dueDate: new Date(2026, 6, 5), status: 'PENDING' }] },
        5,
        now,
      ),
    ).toBe('PENDING');
    expect(
      getLoanCollectionStatus(
        { ...loan, schedule: [{ dueDate: new Date(2026, 6, 4), status: 'PENDING' }] },
        5,
        now,
      ),
    ).toBe('LATE');
  });

  it('keeps a new installment pending while older unpaid installments make the loan late', () => {
    expect(
      getLoanCollectionStatus(
        {
          ...loan,
          schedule: [
            { dueDate: new Date(2026, 5, 30), status: 'PENDING' },
            { dueDate: new Date(2026, 6, 10), status: 'PENDING' },
          ],
        },
        5,
        now,
      ),
    ).toBe('LATE');
  });

  it('marks loans due within the 3-day early collection window as UPCOMING without marking them PENDING', () => {
    expect(DEFAULT_UPCOMING_WINDOW_DAYS).toBe(3);
    // 4 days before due date -> CURRENT (Al día)
    expect(
      getLoanCollectionStatus(
        { ...loan, schedule: [{ dueDate: new Date(2026, 6, 14), status: 'PENDING' }] },
        7,
        now,
      ),
    ).toBe('CURRENT');
    // 3 days before due date -> UPCOMING (Próximo)
    expect(
      getLoanCollectionStatus(
        { ...loan, schedule: [{ dueDate: new Date(2026, 6, 13), status: 'PENDING' }] },
        7,
        now,
      ),
    ).toBe('UPCOMING');
    // 1 day before due date -> UPCOMING (Próximo)
    expect(
      getLoanCollectionStatus(
        { ...loan, schedule: [{ dueDate: new Date(2026, 6, 11), status: 'PENDING' }] },
        7,
        now,
      ),
    ).toBe('UPCOMING');
  });

  it('enforces the 7-day (1-week) default grace period boundary', () => {
    expect(
      getLoanCollectionStatus(
        { ...loan, schedule: [{ dueDate: new Date(2026, 6, 10), status: 'PENDING' }] },
        7,
        now,
      ),
    ).toBe('PENDING');
    expect(
      getLoanCollectionStatus(
        { ...loan, schedule: [{ dueDate: new Date(2026, 6, 3), status: 'PENDING' }] },
        7,
        now,
      ),
    ).toBe('PENDING');
    expect(
      getLoanCollectionStatus(
        { ...loan, schedule: [{ dueDate: new Date(2026, 6, 2), status: 'PENDING' }] },
        7,
        now,
      ),
    ).toBe('LATE');
  });
});
