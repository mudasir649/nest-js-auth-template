import * as winston from 'winston';

export const winstonConfig = () => {
  return {
    transports: [
      new winston.transports.Console({
        format: winston.format.combine(
          winston.format.timestamp(),
          winston.format.colorize(),
          winston.format.printf(({ timestamp, level, message, context }) => {
            return `[${String(timestamp)}] ${String(level)}: ${String(message)} ${context ? JSON.stringify(context) : ''}`;
          }),
        ),
      }),
      new winston.transports.File({
        filename: 'logs/api-calls.log',
        format: winston.format.combine(
          winston.format.timestamp(),
          winston.format.json(),
        ),
      }),
      // Additional transport for errors
      new winston.transports.File({
        filename: 'logs/error.log',
        level: 'error',
        format: winston.format.combine(
          winston.format.timestamp(),
          winston.format.json(),
        ),
      }),
    ],
  };
};
