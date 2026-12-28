import {
  Injectable,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import {
  hasPgPool,
  Prisma,
  RequestStatus,
  prisma,
  runPgTransaction,
  type PgTransactionClient,
} from '@inversiones/database';
import { CreateRequestDto } from './dto/create-request.dto';
import { UpdateRequestDto } from './dto/update-request.dto';
import { formatPersonName } from '../../common/text/name-case';
import { normalizePagination } from '../../common/pagination';
import { FileStorageService } from '../../common/storage/file-storage.service';
import { randomUUID } from 'node:crypto';
import {
  assertClientAccess,
  clientScopeSql,
  clientWhereVisible,
  type PortfolioScope,
} from '../../common/portfolio-scope';
import { cachedRead, invalidateReadCaches, scopeCacheKey } from '../../common/read-cache';

const requestInclude = {
  createdBy: { select: { name: true } },
  client: { select: { id: true, firstName: true, lastName: true } },
  photos: { select: { id: true, createdAt: true } },
} as const;

type LoanRequestDetail = Prisma.LoanRequestGetPayload<{ include: typeof requestInclude }>;

type LoanRequestSqlRow = Prisma.LoanRequestGetPayload<Record<string, never>> & {
  createdByName: string;
  clientRowId: number | null;
  clientFirstName: string | null;
  clientLastName: string | null;
};

@Injectable()
export class RequestsService {
  constructor(private readonly storage: FileStorageService) {}

  async create(
    scope: PortfolioScope,
    dto: CreateRequestDto,
    userId: string,
  ): Promise<LoanRequestDetail> {
    if (dto.clientId) await assertClientAccess(scope, dto.clientId);
    return await this.createWithRetry(dto, userId, 1);
  }

  private requestScopeSql(scope: PortfolioScope): Prisma.Sql {
    if (scope.isAdmin) return Prisma.empty;
    const parts: Prisma.Sql[] = [Prisma.sql`r.created_by = ${scope.userId}`];
    if (clientWhereVisible(scope)) {
      parts.push(
        Prisma.sql`(r.client_id IS NOT NULL AND EXISTS (
          SELECT 1 FROM clients c
          WHERE c.id = r.client_id AND ${clientScopeSql(scope, 'c')}
        ))`,
      );
    }
    return Prisma.sql`(${Prisma.join(parts, ' OR ')})`;
  }

  private async hydrateRequestRows(
    rows: LoanRequestSqlRow[],
    executor: Pick<PgTransactionClient, '$queryRaw'> = prisma,
  ): Promise<LoanRequestDetail[]> {
    if (!rows.length) return [];
    const photoRows = await executor.$queryRaw<
      Array<{ id: string; requestId: string; createdAt: Date }>
    >(
      Prisma.sql`
        SELECT p.id, p.request_id AS "requestId", p.created_at AS "createdAt"
        FROM loan_request_photos p
        WHERE p.request_id IN (${Prisma.join(rows.map((row) => row.id))})
      `,
    );
    const photosByRequest = new Map<string, Array<{ id: string; createdAt: Date }>>();
    for (const photo of photoRows) {
      const entry = { id: photo.id, createdAt: photo.createdAt };
      const list = photosByRequest.get(photo.requestId);
      if (list) list.push(entry);
      else photosByRequest.set(photo.requestId, [entry]);
    }
    return rows.map(
      ({ createdByName, clientRowId, clientFirstName, clientLastName, ...request }) => ({
        ...request,
        createdBy: { name: createdByName },
        client:
          clientRowId === null
            ? null
            : {
                id: clientRowId,
                firstName: clientFirstName,
                lastName: clientLastName,
              },
        photos: photosByRequest.get(request.id) ?? [],
      }),
    ) as unknown as LoanRequestDetail[];
  }

  async findAll(scope: PortfolioScope, take = 100, skip = 0) {
    const pagination = normalizePagination(take, skip, 100);
    return cachedRead(
      `requests:list:${scopeCacheKey(scope)}:${pagination.take}:${pagination.skip}`,
      30_000,
      async () => {
        if (typeof hasPgPool === 'function' && hasPgPool()) {
          const whereClause = scope.isAdmin
            ? Prisma.empty
            : Prisma.sql`WHERE ${this.requestScopeSql(scope)}`;
          const rows = await prisma.$queryRaw<LoanRequestSqlRow[]>(
            Prisma.sql`
              SELECT
                r.id, r.code, r.first_name AS "firstName", r.last_name AS "lastName",
                r.identification, r.phone, r.amount, r.description, r.reference,
                r.status::text AS status, r.created_by AS "createdById",
                r.client_id AS "clientId", r.created_at AS "createdAt",
                r.updated_at AS "updatedAt",
                u.name AS "createdByName",
                c.id AS "clientRowId",
                c.first_name AS "clientFirstName",
                c.last_name AS "clientLastName"
              FROM loan_requests r
              JOIN users u ON u.id = r.created_by
              LEFT JOIN clients c ON c.id = r.client_id
              ${whereClause}
              ORDER BY r.created_at DESC
              LIMIT ${pagination.take} OFFSET ${pagination.skip}
            `,
          );
          return this.hydrateRequestRows(rows);
        }
        const clientScope = clientWhereVisible(scope);
        const where = scope.isAdmin
          ? {}
          : {
              OR: [
                { createdById: scope.userId },
                ...(clientScope ? [{ client: { is: clientScope } }] : []),
              ],
            };
        return prisma.loanRequest.findMany({
          where,
          include: requestInclude,
          orderBy: { createdAt: 'desc' },
          take: pagination.take,
          skip: pagination.skip,
        });
      },
    );
  }

  async findOne(scope: PortfolioScope, id: string) {
    await this.assertRequestAccess(scope, id);
    return cachedRead(`requests:one:${scopeCacheKey(scope)}:${id}`, 30_000, async () => {
      if (typeof hasPgPool === 'function' && hasPgPool()) {
        const rows = await prisma.$queryRaw<LoanRequestSqlRow[]>(
          Prisma.sql`
            SELECT
              r.id, r.code, r.first_name AS "firstName", r.last_name AS "lastName",
              r.identification, r.phone, r.amount, r.description, r.reference,
              r.status::text AS status, r.created_by AS "createdById",
              r.client_id AS "clientId", r.created_at AS "createdAt",
              r.updated_at AS "updatedAt",
              u.name AS "createdByName",
              c.id AS "clientRowId",
              c.first_name AS "clientFirstName",
              c.last_name AS "clientLastName"
            FROM loan_requests r
            JOIN users u ON u.id = r.created_by
            LEFT JOIN clients c ON c.id = r.client_id
            WHERE r.id = ${id}
          `,
        );
        if (!rows.length) throw new NotFoundException('Request not found');
        const [request] = await this.hydrateRequestRows(rows);
        return request;
      }
      const request = await prisma.loanRequest.findUnique({
        where: { id },
        include: requestInclude,
      });
      if (!request) throw new NotFoundException('Request not found');
      return request;
    });
  }

  async update(scope: PortfolioScope, id: string, dto: UpdateRequestDto, userId: string) {
    await this.assertRequestAccess(scope, id);
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const result = await runPgTransaction(async (tx) => {
        const currentRows = await tx.$queryRaw<LoanRequestSqlRow[]>(Prisma.sql`
          SELECT
            r.id, r.code, r.first_name AS "firstName", r.last_name AS "lastName",
            r.identification, r.phone, r.amount, r.description, r.reference,
            r.status::text AS status, r.created_by AS "createdById",
            r.client_id AS "clientId", r.created_at AS "createdAt",
            r.updated_at AS "updatedAt",
            u.name AS "createdByName",
            c.id AS "clientRowId",
            c.first_name AS "clientFirstName",
            c.last_name AS "clientLastName"
          FROM loan_requests r
          JOIN users u ON u.id = r.created_by
          LEFT JOIN clients c ON c.id = r.client_id
          WHERE r.id = ${id}
          LIMIT 1
        `);
        const current = currentRows[0];
        if (!current) throw new NotFoundException('Request not found');

        const data: Omit<CreateRequestDto, 'clientId'> = {};
        if (dto.firstName !== undefined)
          data.firstName = dto.firstName?.trim() ? formatPersonName(dto.firstName.trim()) : null;
        if (dto.lastName !== undefined)
          data.lastName = dto.lastName?.trim() ? formatPersonName(dto.lastName.trim()) : null;
        if (dto.identification !== undefined)
          data.identification = dto.identification?.trim() || null;
        if (dto.phone !== undefined) data.phone = dto.phone?.trim() || null;
        if (dto.amount !== undefined) data.amount = dto.amount;
        if (dto.description !== undefined) data.description = dto.description?.trim() || null;
        if (dto.reference !== undefined) data.reference = dto.reference?.trim() || null;
        if (Object.keys(data).length === 0) throw new BadRequestException('No fields to update');

        const fields = [
          'firstName',
          'lastName',
          'identification',
          'phone',
          'amount',
          'description',
          'reference',
        ] as const;
        if (
          fields.every(
            (field) =>
              data[field] === undefined || current[field]?.toString() === data[field]?.toString(),
          )
        ) {
          const [hydrated] = await this.hydrateRequestRows([current], tx);
          return hydrated;
        }

        const sets: Prisma.Sql[] = [Prisma.sql`updated_at = NOW()`];
        if (data.firstName !== undefined) sets.push(Prisma.sql`first_name = ${data.firstName}`);
        if (data.lastName !== undefined) sets.push(Prisma.sql`last_name = ${data.lastName}`);
        if (data.identification !== undefined)
          sets.push(Prisma.sql`identification = ${data.identification}`);
        if (data.phone !== undefined) sets.push(Prisma.sql`phone = ${data.phone}`);
        if (data.amount !== undefined) sets.push(Prisma.sql`amount = ${data.amount}`);
        if (data.description !== undefined)
          sets.push(Prisma.sql`description = ${data.description}`);
        if (data.reference !== undefined) sets.push(Prisma.sql`reference = ${data.reference}`);

        await tx.$executeRaw(Prisma.sql`
          UPDATE loan_requests SET ${Prisma.join(sets, ', ')} WHERE id = ${id}
        `);
        const updatedRows = await tx.$queryRaw<LoanRequestSqlRow[]>(Prisma.sql`
          SELECT
            r.id, r.code, r.first_name AS "firstName", r.last_name AS "lastName",
            r.identification, r.phone, r.amount, r.description, r.reference,
            r.status::text AS status, r.created_by AS "createdById",
            r.client_id AS "clientId", r.created_at AS "createdAt",
            r.updated_at AS "updatedAt",
            u.name AS "createdByName",
            c.id AS "clientRowId",
            c.first_name AS "clientFirstName",
            c.last_name AS "clientLastName"
          FROM loan_requests r
          JOIN users u ON u.id = r.created_by
          LEFT JOIN clients c ON c.id = r.client_id
          WHERE r.id = ${id}
          LIMIT 1
        `);
        const updated = updatedRows[0];
        const oldValues = Object.fromEntries(
          fields.map((field) => [field, current[field]?.toString() ?? null]),
        );
        const newValues = Object.fromEntries(
          fields.map((field) => [field, updated[field]?.toString() ?? null]),
        );
        await tx.$executeRaw(Prisma.sql`
          INSERT INTO audit_logs (
            id, user_id, action, entity_type, entity_id, client_id,
            old_values, new_values, created_at
          ) VALUES (
            ${randomUUID()},
            ${userId},
            'LOAN_REQUEST_UPDATED',
            'LoanRequest',
            ${id},
            ${updated.clientId},
            ${JSON.stringify(oldValues)}::jsonb,
            ${JSON.stringify(newValues)}::jsonb,
            NOW()
          )
        `);
        const [hydrated] = await this.hydrateRequestRows([updated], tx);
        return hydrated;
      });
      invalidateReadCaches();
      return result;
    }
    const result = await prisma.$transaction(async (tx) => {
      const current = await tx.loanRequest.findUnique({ where: { id } });
      if (!current) throw new NotFoundException('Request not found');

      const data: Omit<CreateRequestDto, 'clientId'> = {};
      if (dto.firstName !== undefined)
        data.firstName = dto.firstName?.trim() ? formatPersonName(dto.firstName.trim()) : null;
      if (dto.lastName !== undefined)
        data.lastName = dto.lastName?.trim() ? formatPersonName(dto.lastName.trim()) : null;
      if (dto.identification !== undefined)
        data.identification = dto.identification?.trim() || null;
      if (dto.phone !== undefined) data.phone = dto.phone?.trim() || null;
      if (dto.amount !== undefined) data.amount = dto.amount;
      if (dto.description !== undefined) data.description = dto.description?.trim() || null;
      if (dto.reference !== undefined) data.reference = dto.reference?.trim() || null;
      if (Object.keys(data).length === 0) throw new BadRequestException('No fields to update');
      const fields = [
        'firstName',
        'lastName',
        'identification',
        'phone',
        'amount',
        'description',
        'reference',
      ] as const;
      if (
        fields.every(
          (field) =>
            data[field] === undefined || current[field]?.toString() === data[field]?.toString(),
        )
      ) {
        return tx.loanRequest.findUniqueOrThrow({ where: { id }, include: requestInclude });
      }

      const updated = await tx.loanRequest.update({ where: { id }, data, include: requestInclude });
      const oldValues = Object.fromEntries(
        fields.map((field) => [field, current[field]?.toString() ?? null]),
      );
      const newValues = Object.fromEntries(
        fields.map((field) => [field, updated[field]?.toString() ?? null]),
      );
      await tx.auditLog.create({
        data: {
          userId,
          action: 'LOAN_REQUEST_UPDATED',
          entityType: 'LoanRequest',
          entityId: id,
          clientId: updated.clientId,
          oldValues,
          newValues,
        },
      });
      return updated;
    });
    invalidateReadCaches();
    return result;
  }

  async count(scope: PortfolioScope, status?: string) {
    return cachedRead(
      `requests:count:${scopeCacheKey(scope)}:${status ?? 'all'}`,
      30_000,
      async () => {
        if (typeof hasPgPool === 'function' && hasPgPool()) {
          const conditions: Prisma.Sql[] = [];
          if (isRequestStatus(status)) conditions.push(Prisma.sql`r.status::text = ${status}`);
          if (!scope.isAdmin) conditions.push(this.requestScopeSql(scope));
          const whereClause = conditions.length
            ? Prisma.sql`WHERE ${Prisma.join(conditions, ' AND ')}`
            : Prisma.empty;
          const rows = await prisma.$queryRaw<Array<{ count: number }>>(
            Prisma.sql`SELECT COUNT(*)::int AS count FROM loan_requests r ${whereClause}`,
          );
          return Number(rows[0]?.count ?? 0);
        }
        const where: Prisma.LoanRequestWhereInput = {};
        if (isRequestStatus(status)) where.status = status;
        if (!scope.isAdmin) {
          const clientScope = clientWhereVisible(scope);
          where.OR = [
            { createdById: scope.userId },
            ...(clientScope ? [{ client: { is: clientScope } }] : []),
          ];
        }
        return prisma.loanRequest.count({ where });
      },
    );
  }

  async approve(scope: PortfolioScope, id: string, userId: string) {
    await this.assertRequestAccess(scope, id);
    return this.changePendingStatus(id, 'APPROVED', userId);
  }

  async reject(scope: PortfolioScope, id: string, userId: string) {
    await this.assertRequestAccess(scope, id);
    return this.changePendingStatus(id, 'REJECTED', userId);
  }

  async addPhoto(scope: PortfolioScope, id: string, file: { buffer: Buffer; mimetype: string }) {
    await this.findOne(scope, id);
    const extension =
      file.mimetype === 'image/jpeg' ? 'jpg' : file.mimetype === 'image/png' ? 'png' : 'webp';
    const fileKey = `requests/photos/${randomUUID()}.${extension}`;
    await this.storage.put(fileKey, file.buffer, file.mimetype);
    try {
      if (typeof hasPgPool === 'function' && hasPgPool()) {
        const photoId = randomUUID();
        const rows = await prisma.$queryRaw<Array<{ id: string; createdAt: Date }>>(Prisma.sql`
          INSERT INTO loan_request_photos (id, request_id, file_key, mime_type, created_at)
          VALUES (${photoId}, ${id}, ${fileKey}, ${file.mimetype}, NOW())
          RETURNING id, created_at AS "createdAt"
        `);
        invalidateReadCaches();
        return rows[0];
      }
      const photo = await prisma.loanRequestPhoto.create({
        data: { requestId: id, fileKey, mimeType: file.mimetype },
        select: { id: true, createdAt: true },
      });
      invalidateReadCaches();
      return photo;
    } catch (error) {
      await this.storage.delete(fileKey);
      throw error;
    }
  }

  async getPhoto(scope: PortfolioScope, id: string, photoId: string) {
    await this.assertRequestAccess(scope, id);
    let photo: { fileKey: string; mimeType: string } | null;
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const rows = await prisma.$queryRaw<Array<{ fileKey: string; mimeType: string }>>(
        Prisma.sql`
          SELECT p.file_key AS "fileKey", p.mime_type AS "mimeType"
          FROM loan_request_photos p
          WHERE p.id = ${photoId} AND p.request_id = ${id}
          LIMIT 1
        `,
      );
      photo = rows[0] ?? null;
    } else {
      photo = await prisma.loanRequestPhoto.findFirst({
        where: { id: photoId, requestId: id },
      });
    }
    if (!photo) throw new NotFoundException('Photo not found');
    const contents = await this.storage.get(photo.fileKey);
    if (!contents) throw new NotFoundException('Photo file not found');
    return { contents, mimeType: photo.mimeType };
  }

  private async assertRequestAccess(scope: PortfolioScope, id: string) {
    if (scope.isAdmin) return;
    let request: { id: string; createdById: string; clientId: number | null } | null;
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const rows = await prisma.$queryRaw<
        Array<{ id: string; createdById: string; clientId: number | null }>
      >(
        Prisma.sql`
          SELECT r.id, r.created_by AS "createdById", r.client_id AS "clientId"
          FROM loan_requests r
          WHERE r.id = ${id}
        `,
      );
      request = rows[0] ?? null;
    } else {
      request = await prisma.loanRequest.findUnique({
        where: { id },
        select: { id: true, createdById: true, clientId: true },
      });
    }
    if (!request) throw new NotFoundException('Request not found');
    if (request.createdById === scope.userId) return;
    if (request.clientId !== null) {
      if (typeof hasPgPool === 'function' && hasPgPool()) {
        await this.assertClientAccessSql(scope, request.clientId);
      } else {
        await assertClientAccess(scope, request.clientId);
      }
      return;
    }
    throw new ForbiddenException('You cannot access this request');
  }

  private async assertClientAccessSql(scope: PortfolioScope, clientId: number) {
    if (scope.isAdmin) return;
    const visibleLoanSql =
      scope.portfolioIds.length > 0
        ? Prisma.sql`EXISTS (
            SELECT 1 FROM loans l
            WHERE l.client_id = c.id
              AND l.portfolio_id IN (${Prisma.join(scope.portfolioIds)})
          )`
        : Prisma.sql`FALSE`;
    const rows = await prisma.$queryRaw<Array<{ createdById: string; hasVisibleLoan: boolean }>>(
      Prisma.sql`
        SELECT c.created_by AS "createdById", ${visibleLoanSql} AS "hasVisibleLoan"
        FROM clients c
        WHERE c.id = ${clientId}
      `,
    );
    const client = rows[0];
    if (!client) throw new NotFoundException('Client not found');
    if (client.createdById === scope.userId) return;
    if (client.hasVisibleLoan) return;
    throw new ForbiddenException('You cannot access this client');
  }

  private async createWithRetry(
    dto: CreateRequestDto,
    userId: string,
    attempt: number,
  ): Promise<LoanRequestDetail> {
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      try {
        const created = await runPgTransaction(
          async (tx) => {
            const countRows = await tx.$queryRaw<Array<{ count: number }>>(Prisma.sql`
              SELECT COUNT(*)::int AS count FROM loan_requests
            `);
            const count = Number(countRows[0]?.count ?? 0);
            const code = `SOL-${String(count + 1).padStart(4, '0')}`;
            const requestId = randomUUID();
            const firstName = dto.firstName?.trim() ? formatPersonName(dto.firstName.trim()) : null;
            const lastName = dto.lastName?.trim() ? formatPersonName(dto.lastName.trim()) : null;
            await tx.$executeRaw(Prisma.sql`
              INSERT INTO loan_requests (
                id, code, first_name, last_name, identification, phone, amount,
                description, reference, status, created_by, client_id, created_at, updated_at
              ) VALUES (
                ${requestId},
                ${code},
                ${firstName},
                ${lastName},
                ${dto.identification ?? null},
                ${dto.phone ?? null},
                ${dto.amount ?? null},
                ${dto.description ?? null},
                ${dto.reference ?? null},
                'PENDING'::"RequestStatus",
                ${userId},
                ${dto.clientId ?? null},
                NOW(),
                NOW()
              )
            `);
            const rows = await tx.$queryRaw<LoanRequestSqlRow[]>(Prisma.sql`
              SELECT
                r.id, r.code, r.first_name AS "firstName", r.last_name AS "lastName",
                r.identification, r.phone, r.amount, r.description, r.reference,
                r.status::text AS status, r.created_by AS "createdById",
                r.client_id AS "clientId", r.created_at AS "createdAt",
                r.updated_at AS "updatedAt",
                u.name AS "createdByName",
                c.id AS "clientRowId",
                c.first_name AS "clientFirstName",
                c.last_name AS "clientLastName"
              FROM loan_requests r
              JOIN users u ON u.id = r.created_by
              LEFT JOIN clients c ON c.id = r.client_id
              WHERE r.id = ${requestId}
              LIMIT 1
            `);
            const request = rows[0];
            await tx.$executeRaw(Prisma.sql`
              INSERT INTO audit_logs (
                id, user_id, action, entity_type, entity_id, client_id, new_values, created_at
              ) VALUES (
                ${randomUUID()},
                ${userId},
                'LOAN_REQUEST_CREATED',
                'LoanRequest',
                ${request.id},
                ${request.clientId},
                ${JSON.stringify({ code, amount: dto.amount ?? null, status: request.status })}::jsonb,
                NOW()
              )
            `);
            const [hydrated] = await this.hydrateRequestRows([request], tx);
            return hydrated;
          },
          { isolationLevel: 'Serializable' },
        );
        invalidateReadCaches();
        return created;
      } catch (error: unknown) {
        const pgCode =
          typeof error === 'object' && error !== null && 'code' in error
            ? (error as { code?: unknown }).code
            : undefined;
        if ((pgCode === '23505' || pgCode === '40001') && attempt < 3) {
          return await this.createWithRetry(dto, userId, attempt + 1);
        }
        if (pgCode === '23505') {
          throw new ConflictException('No se pudo reservar un código de solicitud único');
        }
        throw error;
      }
    }
    try {
      const created = await prisma.$transaction(
        async (tx) => {
          const count = await tx.loanRequest.count();
          const code = `SOL-${String(count + 1).padStart(4, '0')}`;
          const request = await tx.loanRequest.create({
            data: {
              ...dto,
              firstName: dto.firstName?.trim() ? formatPersonName(dto.firstName.trim()) : null,
              lastName: dto.lastName?.trim() ? formatPersonName(dto.lastName.trim()) : null,
              amount: dto.amount ?? null,
              code,
              createdById: userId,
              clientId: dto.clientId ?? null,
            },
            include: requestInclude,
          });
          await tx.auditLog.create({
            data: {
              userId,
              action: 'LOAN_REQUEST_CREATED',
              entityType: 'LoanRequest',
              entityId: request.id,
              clientId: request.clientId,
              newValues: { code, amount: dto.amount ?? null, status: request.status },
            },
          });
          return request;
        },
        { isolationLevel: 'Serializable' },
      );
      invalidateReadCaches();
      return created;
    } catch (error: unknown) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if ((error.code === 'P2002' || error.code === 'P2034') && attempt < 3) {
          return await this.createWithRetry(dto, userId, attempt + 1);
        }
        if (error.code === 'P2002') {
          throw new ConflictException('No se pudo reservar un código de solicitud único');
        }
      }
      throw error;
    }
  }

  private async changePendingStatus(
    id: string,
    status: 'APPROVED' | 'REJECTED',
    userId: string,
  ): Promise<LoanRequestDetail> {
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const request = await runPgTransaction(async (tx) => {
        const changed = await tx.$executeRaw(Prisma.sql`
          UPDATE loan_requests
          SET status = ${status}::"RequestStatus", updated_at = NOW()
          WHERE id = ${id} AND status = 'PENDING'::"RequestStatus"
        `);
        if (changed === 0) {
          const existing = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
            SELECT id FROM loan_requests WHERE id = ${id} LIMIT 1
          `);
          if (!existing[0]) throw new NotFoundException('Request not found');
          throw new BadRequestException('Only pending requests can change status');
        }
        const rows = await tx.$queryRaw<LoanRequestSqlRow[]>(Prisma.sql`
          SELECT
            r.id, r.code, r.first_name AS "firstName", r.last_name AS "lastName",
            r.identification, r.phone, r.amount, r.description, r.reference,
            r.status::text AS status, r.created_by AS "createdById",
            r.client_id AS "clientId", r.created_at AS "createdAt",
            r.updated_at AS "updatedAt",
            u.name AS "createdByName",
            c.id AS "clientRowId",
            c.first_name AS "clientFirstName",
            c.last_name AS "clientLastName"
          FROM loan_requests r
          JOIN users u ON u.id = r.created_by
          LEFT JOIN clients c ON c.id = r.client_id
          WHERE r.id = ${id}
          LIMIT 1
        `);
        const row = rows[0];
        await tx.$executeRaw(Prisma.sql`
          INSERT INTO audit_logs (
            id, user_id, action, entity_type, entity_id, client_id,
            old_values, new_values, created_at
          ) VALUES (
            ${randomUUID()},
            ${userId},
            ${status === 'APPROVED' ? 'LOAN_REQUEST_APPROVED' : 'LOAN_REQUEST_REJECTED'},
            'LoanRequest',
            ${id},
            ${row.clientId},
            ${JSON.stringify({ status: 'PENDING' })}::jsonb,
            ${JSON.stringify({ status })}::jsonb,
            NOW()
          )
        `);
        const [hydrated] = await this.hydrateRequestRows([row], tx);
        return hydrated;
      });
      invalidateReadCaches();
      return request;
    }
    const request = await prisma.$transaction(async (tx) => {
      const changed = await tx.loanRequest.updateMany({
        where: { id, status: 'PENDING' },
        data: { status },
      });
      if (changed.count === 0) {
        const existing = await tx.loanRequest.findUnique({ where: { id }, select: { id: true } });
        if (!existing) throw new NotFoundException('Request not found');
        throw new BadRequestException('Only pending requests can change status');
      }

      const request = await tx.loanRequest.findUniqueOrThrow({
        where: { id },
        include: requestInclude,
      });
      await tx.auditLog.create({
        data: {
          userId,
          action: status === 'APPROVED' ? 'LOAN_REQUEST_APPROVED' : 'LOAN_REQUEST_REJECTED',
          entityType: 'LoanRequest',
          entityId: id,
          clientId: request.clientId,
          oldValues: { status: 'PENDING' },
          newValues: { status },
        },
      });
      return request;
    });
    invalidateReadCaches();
    return request;
  }
}

function isRequestStatus(value: string | undefined): value is RequestStatus {
  return (
    value === 'PENDING' || value === 'UNDER_REVIEW' || value === 'APPROVED' || value === 'REJECTED'
  );
}
