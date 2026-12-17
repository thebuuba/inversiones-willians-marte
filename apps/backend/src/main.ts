import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { configureNestApplication } from './bootstrap';

type SharpDocumentProcessorModule = {
  configureSharpDocumentImageProcessor: () => void;
};

async function configureDocumentImageProcessorSafely() {
  try {
    const processor =
      (await import('./modules/documents/node-sharp-document-processor.js')) as SharpDocumentProcessorModule;
    processor.configureSharpDocumentImageProcessor();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    Logger.warn(
      `Sharp document image processor unavailable, storing originals only: ${message}`,
      'Bootstrap',
    );
  }
}

async function bootstrap() {
  await configureDocumentImageProcessorSafely();

  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: false });
  configureNestApplication(app);
  app.enableShutdownHooks();

  const server = app.getHttpServer();
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;

  const host =
    process.env.HOST?.trim() || (process.env.IWM_DESKTOP === 'true' ? '127.0.0.1' : undefined);
  const port = process.env.PORT !== undefined ? Number(process.env.PORT) : 3000;
  if (host) await app.listen(port, host);
  else await app.listen(port);

  const address = server.address();
  const boundPort = typeof address === 'object' && address !== null ? address.port : port;
  const boundAddress =
    typeof address === 'object' && address !== null ? address.address : (host ?? 'localhost');
  const boundHost =
    boundAddress === '::' || boundAddress === '0.0.0.0' ? 'localhost' : boundAddress;
  Logger.log(`Server running on http://${boundHost}:${boundPort}`, 'Bootstrap');
}
void bootstrap();
