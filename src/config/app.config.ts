export default () => ({
  mongodb: {
    uri: process.env.MONGODB_URI,
    username: process.env.MONGODB_USERNAME,
    password: process.env.MONGODB_PASS,
  },
  jwt: {
    secret: process.env.JWT_SECRET,
    expiration: process.env.JWT_EXPIRATION,
  },
  throttle: {
    ttl: parseInt(process.env.THROTTLE_TTL ?? '60', 10),
    limit: parseInt(process.env.THROTTLE_LIMIT ?? '10', 10),
  },
  app: {
    port: parseInt(process.env.PORT ?? '3000', 10),
    env: process.env.NODE_ENV,
    prefix: process.env.APP_PREFIX,
  },
});
