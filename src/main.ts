import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ConfigService } from '@nestjs/config';
import { WinstonModule } from 'nest-winston';
import * as morgan from 'morgan';
import { ValidationPipe } from '@nestjs/common';
import { winstonConfig } from './config/winston.config';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const configService = app.get(ConfigService);

  // Create logger using winston config
  const logger = WinstonModule.createLogger(winstonConfig());

  app.useLogger(logger);

  const stream = {
    write: (message: string) => {
      logger.log('info', message.trim());
    },
  };

  app.setGlobalPrefix(configService.getOrThrow('app.prefix') ?? 'api/v1');
  app.use(morgan(':method :url :status - :response-time ms', { stream }));
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  await app.listen(configService.getOrThrow('app.port') || 3000);
}
bootstrap()
  .then(() => {
    console.log('application is running successfully');
  })
  .catch((error) => {
    console.log('Error:', error);
    process.exit(1);
  });
