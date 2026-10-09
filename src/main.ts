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

  app.setGlobalPrefix('api');
  app.enableCors({
    origin: config.get<string>('NODE_ENV') === 'production'
      ? config.getOrThrow<string>('FRONTEND_URL')
      : 'http://localhost:4200',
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
      .setTitle('Tino API')
      .setDescription('API de Tino - Quinielas')
      .setVersion('1.0')
      .addCookieAuth('tino_session')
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
