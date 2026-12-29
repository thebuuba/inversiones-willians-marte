# Permissions / Permisos

## Official Roles

| Code | Label | Template |
| --- | --- | --- |
| `ADMIN` | Administrador | Full template: all 51 permission keys and `scope.allPortfolios: true`. Manages users, roles, permissions, portfolio scope, and system configuration. |
| `SECRETARIA` | Secretaria | Operational office template: day-to-day clients, loans, payments, cash, requests, documents, and tasks, without destructive or administrative keys by default. |
| `SECRETARIO` | Secretario | Operational office template with the same baseline as `SECRETARIA`; the two codes exist for business designation and display label. Per-user overrides cover any difference. |
| `COLLECTOR` | Cobrador | Field collection template: clients, loans, payments, requests, documents, and tasks, without destructive or administrative keys by default. Scope is normally limited to assigned portfolios. |

Role codes are stored uppercase in the database and API. Unknown role codes receive no permissions by default.

## Hybrid RBAC Model

Effective access is the combination of three layers:

1. **Role templates** — each role defines a default set of permission keys and a default portfolio scope.
2. **Per-user granular overrides** — `users.permissions` stores explicit boolean overrides keyed by permission key (for example `{ "payments.void": true, "reports.export": false }`). Overrides are merged over the role template to produce the effective permission set. `ADMIN` always resolves to all keys and cannot be downgraded by overrides.
3. **Portfolio scope** — orthogonal to action permissions. `scope.allPortfolios: true` grants access to every portfolio; otherwise access is limited to the user's assignments in `user_portfolios`. Permissions decide *what* an action can do; scope decides *which portfolios* it can act on.

## Permission Matrix (15 Modules, 51 Keys)

Action columns use the official categories: **Ver** (view), **Crear** (create), **Modificar** (edit), **Eliminar** (delete), and **Especiales** (special workflow actions).

| # | Module | Ver | Crear | Modificar | Eliminar | Especiales | Total |
| --- | --- | --- | --- | --- | --- | --- | ---: |
| 1 | Dashboard (Inicio) | `dashboard.view` | — | — | — | — | 1 |
| 2 | Clients (Clientes) | `clients.view` | `clients.create` | `clients.edit` | `clients.delete` | — | 4 |
| 3 | Loans (Préstamos) | `loans.view` | `loans.create` | `loans.edit` | `loans.delete` | `loans.approve` | 5 |
| 4 | Payments (Pagos) | `payments.view` | `payments.create` | — | — | `payments.void` | 3 |
| 5 | Cash (Caja) | `cash.view` | `cash.create` | `cash.edit` | — | `cash.close` | 4 |
| 6 | Payroll (Nómina) | `payroll.view` | `payroll.create` | — | — | `payroll.void` | 3 |
| 7 | Requests (Solicitudes) | `requests.view` | `requests.create` | `requests.edit` | — | `requests.decide` | 4 |
| 8 | Investors (Inversionistas) | `investors.view` | `investors.create` | `investors.edit` | — | — | 3 |
| 9 | Investments (Inversiones) | `investments.view` | `investments.create` | `investments.edit` | `investments.delete` | `investments.capitalMovements` | 5 |
| 10 | Investor payments (Pagos a inversionistas) | `investorPayments.view` | `investorPayments.create` | — | — | `investorPayments.void` | 3 |
| 11 | Documents (Documentos) | `documents.view` | `documents.create` | — | `documents.delete` | — | 3 |
| 12 | Tasks & collections (Tareas y cobranza) | `tasks.view` | `tasks.create` | `tasks.edit` | — | — | 3 |
| 13 | Portfolios (Carteras) | `portfolios.view` | `portfolios.create` | `portfolios.edit` | `portfolios.delete` | — | 4 |
| 14 | Reports (Reportes) | `reports.view` | — | — | — | `reports.export` | 2 |
| 15 | Administration (Administración) | `admin.view` | `admin.create` | `admin.edit` | — | `admin.manageAccess` | 4 |
| | **Total** | **15** | **13** | **9** | **5** | **9** | **51** |

`admin.manageAccess` covers user role/permission/scope changes, full audit access, and backup/restore operations.

## Backend Implementation Rule

Protected controllers must use the permissions guard and explicit permission decorators:

```ts
@Controller('clients')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class ClientsController {
  @Get()
  @RequirePermissions('clients.view')
  findAll() {}

  @Post()
  @RequirePermissions('clients.create')
  create() {}

  @Post(':id/approve')
  @RequireAnyPermission('loans.approve', 'requests.decide')
  approve() {}
}
```

- `@RequirePermissions(...keys)` requires **all** listed keys.
- `@RequireAnyPermission(...keys)` requires **at least one** listed key.
- `PermissionsGuard` evaluates the resolved effective permissions from the authenticated JWT context; `ADMIN` satisfies every key.
- Do not gate business routes with raw role-string checks. Roles resolve to templates; new routes declare permission keys.

### Anti-Lockout

The system must always retain at least one active `ADMIN`:

- Deactivating, deleting, or changing the role of the last active `ADMIN` must be rejected (for example with `409 Conflict`).
- Role, permission, and active-state changes are audited.
- Bootstrap/setup flows must also preserve this invariant.

### JWT Cache Invalidation

The JWT strategy caches each resolved user identity (role, effective permissions, scope, and portfolio IDs) in memory for five minutes. To make role, permission, and scope changes effective immediately:

- Call `invalidateJwtUserCache(userId)` after any user create/update, role or permission change, portfolio scope change, active-state toggle, logout, or token refresh/revocation.
- Bump the cache generation counter during invalidation so in-flight reads started before the change cannot repopulate stale permissions.
- Revoked or deactivated users must fail authentication on their next request, without waiting for token expiry.

## Public Routes

- `POST /api/v1/auth/login`
- `GET /api/v1/documents/capture-sessions/:token`
- `POST /api/v1/documents/capture-sessions/:token/upload`

All other routes require a valid JWT and the permission decorators described above.
