import type { TypeOrmModuleOptions } from '@nestjs/typeorm';
import { Admin } from './admin/admin.entity';
import { User } from './user/user.entity';

export function databaseOptions(env: NodeJS.ProcessEnv): TypeOrmModuleOptions {
  return {
    type: 'mysql',
    host: env.DATABASE_HOST || 'localhost',
    port: parseInt(env.DATABASE_PORT || '3306', 10),
    username: env.DATABASE_USER || 'root',
    password: env.DATABASE_PASSWORD || '',
    database: env.DATABASE_NAME || 'snowman',
    // Hosted databases such as TiDB Cloud only accept encrypted connections
    ssl:
      env.DATABASE_SSL === 'true'
        ? { minVersion: 'TLSv1.2', rejectUnauthorized: true }
        : undefined,
    // Close idle connections before a hosted database drops them
    extra: { connectionLimit: 5, maxIdle: 1, idleTimeout: 60_000 },
    entities: [User, Admin],
    synchronize: true,
  };
}
