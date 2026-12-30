# Inversiones Willians Marte

IWM administra un doble libro. El **activo** reúne clientes, préstamos y cobros. El **pasivo** registra inversionistas, inversiones, retiros parciales o totales de capital y pagos de intereses sin adelantos. **Caja** consolida los movimientos diarios y semanales. La operación incluye carteras, solicitudes, agenda de tareas, recibos, documentos, reportes y auditoría.

Consulta [AGENTS.md](AGENTS.md) para las reglas de trabajo y negocio, y el [sistema de diseño Polymet IWM](docs/design-system/IWM-DESIGN-SYSTEM.md) para la interfaz.

La [sección 0 de la guía visual](docs/design-system/IWM-DESIGN-SYSTEM.md#0-aprobación-vigente-cómo-reproducir-el-diseño-sin-reinterpretarlo) fija el verde aprobado, medidas de botones, colores por función, hover de elevación, ejemplos reutilizables y excepciones. Es la referencia común para Codex, Antigravity, Claude, Cursor, Copilot y OpenCode.

## Componentes y despliegue

- `apps/backend` contiene la API NestJS 11 con JWT. `apps/frontend` contiene la PWA en Next.js 16. Ambas se despliegan en Cloudflare Workers, con OpenNext para el frontend.
- `packages/database` contiene el esquema y las migraciones Prisma. PostgreSQL se aloja en Supabase y se conecta mediante Hyperdrive. Los documentos privados se guardan en Cloudflare R2.
- `packages/shared` contiene los contratos de TypeScript. `apps/ios` incluye el cliente SwiftUI y `apps/android` el contenedor Android.

## Configuración

Usa Node.js 22 o posterior (24 en CI), pnpm 10.8.0 y PostgreSQL. Para las pruebas de iOS necesitas Swift. Desde la raíz, en una instalación nueva, ejecuta lo siguiente.

```bash
pnpm install --frozen-lockfile
cp .env.example .env
cp apps/backend/.env.example apps/backend/.env
cp apps/frontend/.env.example apps/frontend/.env.local
```

Define `DATABASE_URL` en el entorno de la terminal para que Prisma y la API usen la misma base local. Configura un `JWT_SECRET` largo y aleatorio y `FRONTEND_URL=http://localhost:3002` en `apps/backend/.env`. En `apps/frontend/.env.local` usa `NEXT_PUBLIC_API_URL=http://localhost:3000/api/v1`. Mantén los secretos fuera de Git.

```bash
pnpm db:generate
pnpm db:migrate:deploy
pnpm --filter @inversiones/shared build
pnpm --filter @inversiones/database build
```

## Desarrollo

En el entorno multiproyecto, inicia la API en `3000` y el frontend IWM en `3002` desde la raíz, cada uno en su propia terminal.

```bash
# Terminal 1
pnpm --filter backend dev

# Terminal 2
pnpm --filter @inversiones/frontend exec next dev --port 3002
```

Abre [IWM](http://localhost:3002). La API usa `http://localhost:3000/api/v1`. El script de desarrollo de Next.js del proyecto fija `3001` por defecto. Aquí ese puerto pertenece a otro proyecto. Usa `pnpm dev` únicamente en un entorno aislado con `3001` disponible y `FRONTEND_URL` ajustado a ese origen.

## Verificación

```bash
pnpm lint
pnpm test
pnpm build
pnpm --filter backend test:e2e --runInBand
pnpm --filter backend worker:build:staging
pnpm --filter @inversiones/frontend worker:build
pnpm ios:test
pnpm android:check
pnpm audit --prod
```

## Operación

Consulta `docs/database-operations.md`, `docs/operations-troubleshooting.md`, `docs/permissions.md` y `docs/pwa-deployment.md` para migraciones, diagnóstico, permisos y despliegue.
