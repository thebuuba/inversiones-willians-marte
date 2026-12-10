import 'reflect-metadata';
import { plainToInstance, type ClassConstructor } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateClientDto } from '../../modules/clients/dto/create-client.dto';
import { CreateInvestorPaymentDto } from '../../modules/investor-payments/dto/create-investor-payment.dto';
import { AddLoanCapitalDto } from '../../modules/loans/dto/add-loan-capital.dto';
import { CreateLoanDto } from '../../modules/loans/dto/create-loan.dto';
import { CreatePaymentDto } from '../../modules/payments/dto/create-payment.dto';
import { CreateUserDto } from '../../modules/users/dto/create-user.dto';

describe('financial input validation', () => {
  it('accepts user creation with a username and no email', async () => {
    const dto = plainToInstance(CreateUserDto, {
      name: 'Ana Diaz',
      username: 'ana.diaz',
      password: 'SafePassword123',
      role: 'COLLECTOR',
    });
    await expect(validate(dto, { whitelist: true, forbidNonWhitelisted: true })).resolves.toEqual(
      [],
    );
  });

  it.each([{ email: 'ana@example.com' }, { username: 'ab' }, { username: 'ana@example.com' }])(
    'rejects user input without a valid backend username: %j',
    async (input) => {
      const dto = plainToInstance(CreateUserDto, {
        name: 'Ana Diaz',
        password: 'SafePassword123',
        role: 'COLLECTOR',
        ...input,
      });
      const errors = await validate(dto, { whitelist: true, forbidNonWhitelisted: true });
      expect(errors).toEqual(
        expect.arrayContaining([expect.objectContaining({ property: 'username' })]),
      );
    },
  );

  it('rejects monetary values with more than two decimal places', async () => {
    const dto = plainToInstance(CreatePaymentDto, {
      loanId: 'loan-1',
      clientId: 1,
      amount: 10.999,
      paymentDate: '2026-07-13',
    });

    const errors = await validate(dto);

    expect(errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ property: 'amount' })]),
    );
  });

  it('accepts a supported compressed client profile photograph', async () => {
    const dto = plainToInstance(CreateClientDto, {
      firstName: 'Ana',
      lastName: 'Diaz',
      photo: 'data:image/webp;base64,UklGRg==',
    });

    await expect(validate(dto)).resolves.toEqual([]);
  });

  it('accepts an empty client profile photograph so updates can remove it', async () => {
    const dto = plainToInstance(CreateClientDto, {
      firstName: 'Ana',
      lastName: 'Diaz',
      photo: '',
    });

    await expect(validate(dto)).resolves.toEqual([]);
  });

  it('rejects arbitrary client profile strings', async () => {
    const dto = plainToInstance(CreateClientDto, {
      firstName: 'Ana',
      lastName: 'Diaz',
      photo: 'https://untrusted.example/photo.svg',
    });

    const errors = await validate(dto);
    expect(errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ property: 'photo' })]),
    );
  });

  it('rejects fractional loan terms', async () => {
    const dto = plainToInstance(CreateLoanDto, {
      clientId: 1,
      productId: 'product-1',
      principal: 1000,
      term: 1.5,
      startDate: '2026-07-13',
    });

    const errors = await validate(dto);

    expect(errors).toEqual(expect.arrayContaining([expect.objectContaining({ property: 'term' })]));
  });

  it.each([
    [
      'loan start date',
      CreateLoanDto,
      {
        clientId: 1,
        productId: 'product-1',
        principal: 1000,
        term: 1,
        startDate: 'not-a-date',
      },
      'startDate',
    ],
    [
      'payment date',
      CreatePaymentDto,
      {
        loanId: 'loan-1',
        clientId: 1,
        amount: 100,
        paymentDate: 'not-a-date',
      },
      'paymentDate',
    ],
    [
      'investor payment date',
      CreateInvestorPaymentDto,
      {
        investmentId: 'investment-1',
        amount: 100,
        periodMonth: 7,
        periodYear: 2026,
        paymentDate: 'not-a-date',
      },
      'paymentDate',
    ],
    [
      'capital effective date',
      AddLoanCapitalDto,
      { amount: 100, effectiveDate: 'not-a-date' },
      'effectiveDate',
    ],
    [
      'client birth date',
      CreateClientDto,
      { firstName: 'Ana', lastName: 'Diaz', birthDate: 'not-a-date' },
      'birthDate',
    ],
  ])('rejects an invalid %s', async (_label, Dto, value, property) => {
    const dto = plainToInstance(Dto as ClassConstructor<object>, value);

    const errors = await validate(dto);

    expect(errors).toEqual(expect.arrayContaining([expect.objectContaining({ property })]));
  });
});
