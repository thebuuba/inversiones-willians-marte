import { Test, TestingModule } from '@nestjs/testing';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { prisma } from '@inversiones/database';
import { ClientsService } from './clients.service';
import { ImportClientsDto } from './dto/import-clients.dto';
import { AuditService } from '../audit/audit.service';

jest.mock('@inversiones/database', () => ({
  prisma: {
    client: {
      create: jest.fn(),
      createMany: jest.fn(),
      findMany: jest.fn(),
    },
  },
  Prisma: {
    empty: '',
    sql: (strings: TemplateStringsArray, ...values: unknown[]) => ({ strings, values }),
    join: (values: unknown[]) => ({ values }),
  },
}));

describe('ClientsService.importClients (legacy 1,047+ upgrade)', () => {
  let service: ClientsService;
  const audit = { log: jest.fn() };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [ClientsService, { provide: AuditService, useValue: audit }],
    }).compile();

    service = module.get<ClientsService>(ClientsService);
  });

  it('accepts up to 2,000 rows and extra fields in ImportClientsDto validation', async () => {
    const rows = Array.from({ length: 1050 }, (_, idx) => ({
      firstName: `Cliente${idx}`,
      lastName: 'Marte',
      birthDate: '1990-05-14',
      gender: 'M',
      nationality: 'Dominicana',
      workplace: 'Zona Franca',
      referenceName: 'Pedro Rosario',
      tags: ['Legacy', 'VIP'],
    }));

    const dto = plainToInstance(ImportClientsDto, { clients: rows });
    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
  });

  it('batches 1,050 rows in chunks of 250 using createMany and returns imported + created shape', async () => {
    jest.mocked(prisma.client.findMany).mockResolvedValue([]);
    (prisma.client.createMany as jest.Mock).mockImplementation(({ data }: { data: unknown }) =>
      Promise.resolve({ count: Array.isArray(data) ? data.length : 0 }),
    );

    const rows = Array.from({ length: 1050 }, (_, idx) => ({
      firstName: `Nombre${idx}`,
      lastName: `Apellido${idx}`,
      phone: `809555${String(idx).padStart(4, '0')}`,
    }));

    const result = await service.importClients(rows, 'admin-1');

    expect(prisma.client.createMany).toHaveBeenCalledTimes(5);
    expect(
      jest.mocked(prisma.client.createMany).mock.calls.map((call) => {
        const d = call[0]?.data;
        return Array.isArray(d) ? d.length : 0;
      }),
    ).toEqual([250, 250, 250, 250, 50]);
    expect(result).toEqual({
      total: 1050,
      imported: 1050,
      created: 1050,
      skipped: 0,
      errors: [],
    });
  });

  it('cleans zero phones/cédulas, promotes altPhone, strips NINGUNO occupation, and normalizes extra fields', async () => {
    jest.mocked(prisma.client.findMany).mockResolvedValue([]);
    jest.mocked(prisma.client.createMany).mockResolvedValue({ count: 2 });

    const result = await service.importClients(
      [
        {
          firstName: 'MARÍA',
          lastName: 'DE LOS SANTOS',
          identification: '000-0000000-0',
          phone: '000-000-0000',
          altPhone: '1 (829) 444-1234',
          occupation: 'NINGUNO',
          birthDate: '1988-11-23',
          gender: 'Femenino',
          nationality: 'Dominicana',
          workplace: 'Hospital Municipal',
          referenceName: 'Rosa Santos',
          tags: ['  Puntual ', 'VIP', 'VIP', ''],
        },
        {
          firstName: 'José',
          lastName: 'Almonte',
          identification: '03101234567',
          phone: '809-222-3333',
          altPhone: '18092223333',
          occupation: 'N/A',
          birthDate: '0000-00-00',
        },
      ],
      'admin-1',
    );

    expect(result.imported).toBe(2);
    expect(result.created).toBe(2);
    const createdBatch = jest.mocked(prisma.client.createMany).mock.calls[0][0]!.data as Array<
      Record<string, unknown>
    >;

    expect(createdBatch[0]).toMatchObject({
      firstName: 'María',
      lastName: 'De Los Santos',
      identification: null,
      phone: '829-444-1234',
      altPhone: null,
      occupation: null,
      birthDate: new Date('1988-11-23T00:00:00.000Z'),
      gender: 'Femenino',
      nationality: 'Dominicana',
      workplace: 'Hospital Municipal',
      referenceName: 'Rosa Santos',
      tags: ['Puntual', 'VIP'],
    });

    expect(createdBatch[1]).toMatchObject({
      firstName: 'José',
      lastName: 'Almonte',
      identification: '031-0123456-7',
      phone: '809-222-3333',
      altPhone: null,
      occupation: null,
      birthDate: null,
    });
  });

  it('deduplicates clients with empty phone and no cédula by normalized full name and formats row errors', async () => {
    jest.mocked(prisma.client.findMany).mockResolvedValue([
      {
        firstName: 'Ramón',
        lastName: 'Valdez',
        phone: null,
        identification: null,
      },
    ] as any);
    jest.mocked(prisma.client.createMany).mockResolvedValue({ count: 0 });

    const result = await service.importClients(
      [
        {
          firstName: 'ramon',
          lastName: 'VALDEZ',
          phone: '0000000000',
          identification: '000-0000000-0',
        },
        {
          firstName: '',
          lastName: 'SinNombre',
          identification: '402-9999999-1',
        },
      ],
      'admin-1',
    );

    expect(result).toEqual({
      total: 2,
      imported: 0,
      created: 0,
      skipped: 1,
      errors: [
        {
          row: 2,
          message: 'Nombre y apellido son obligatorios',
          reason: 'Nombre y apellido son obligatorios',
          identification: '402-9999999-1',
        },
      ],
    });
    expect(prisma.client.createMany).not.toHaveBeenCalled();
  });
});
