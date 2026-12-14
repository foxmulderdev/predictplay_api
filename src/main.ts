import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import type { Request, Response, Express } from 'express';
import { fileURLToPath } from 'node:url';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);
  const corsOrigins = [...new Set(
    config.getOrThrow<string>('CORS_ORIGINS')
      .split(',')
      .map((origin) => origin.trim().replace(/\/+$/, ''))
      .filter(Boolean)
      .map((origin) => {
        const url = new URL(origin);
        if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
            url.pathname !== '/' || url.search || url.hash || url.hostname.includes('*')) {
          throw new Error('CORS_ORIGINS debe contener únicamente orígenes HTTP/HTTPS válidos');
        }
        return url.origin;
      }),
  )];
  if (!corsOrigins.length) {
    throw new Error('CORS_ORIGINS debe contener al menos un origen válido');
  }

  app.setGlobalPrefix('api');
  app.enableCors({
    origin: corsOrigins,
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization'],
  });

  app.use(cookieParser());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );

  if (config.get<string>('SWAGGER_ENABLED') === 'true') {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('PredictPlay API')
      .setDescription('API de PredictPlay - Quinielas')
      .setVersion('1.0')
      .addCookieAuth('predictplay_session')
      .build();
    SwaggerModule.setup('api/docs', app, () => SwaggerModule.createDocument(app, swaggerConfig), {
      customSwaggerUiPath: fileURLToPath(new URL('../node_modules/swagger-ui-dist/', import.meta.url)),
      swaggerOptions: { withCredentials: true },
    });
  }

  await app.init();
  return app;
}

let appPromise: ReturnType<typeof bootstrap> | undefined;

export default async function handler(request: Request, response: Response) {
  appPromise ??= bootstrap().catch((error: unknown) => {
    appPromise = undefined;
    throw error;
  });
  const app = await appPromise;
  const server: Express = app.getHttpAdapter().getInstance();
  server(request, response);
}

if (process.env.VERCEL !== '1') {
  const app = await bootstrap();
  const port = Number(app.get(ConfigService).get<string>('PORT') ?? 3000);
  await app.listen(port, '0.0.0.0');
}
