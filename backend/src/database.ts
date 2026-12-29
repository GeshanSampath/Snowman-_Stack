import { Logger } from '@nestjs/common';
import type { TypeOrmModuleAsyncOptions } from '@nestjs/typeorm';
import { attachDatabasePool } from '@vercel/functions';
import type { Pool } from 'mysql2';
import { DataSource, DataSourceOptions } from 'typeorm';
import { Admin } from './admin/admin.entity';
import { User } from './user/user.entity';

const ENTITIES = [User, Admin];

export function databaseOptions(env: NodeJS.ProcessEnv): DataSourceOptions {
  // Hosted databases such as TiDB Cloud only accept encrypted connections
  const hosted = env.DATABASE_SSL === 'true';
  return {
    type: 'mysql',
    host: env.DATABASE_HOST || 'localhost',
    port: parseInt(env.DATABASE_PORT || '3306', 10),
    username: env.DATABASE_USER || 'root',
    password: env.DATABASE_PASSWORD || '',
    database: env.DATABASE_NAME || 'snowman',
    ssl: hosted
      ? { minVersion: 'TLSv1.2', rejectUnauthorized: true }
      : undefined,
    // Close idle connections before a hosted database drops them
    extra: { connectionLimit: 5, maxIdle: 1, idleTimeout: 5_000 },
    entities: ENTITIES,
    // Locally, tables follow the code. A hosted database is only given tables
    // that are missing (see below), so a restart can never alter saved players.
    synchronize: !hosted,
  };
}

async function hasAllTables(dataSource: DataSource): Promise<boolean> {
  const runner = dataSource.createQueryRunner();
  try {
    for (const { tablePath } of dataSource.entityMetadatas) {
      if (!(await runner.hasTable(tablePath))) return false;
    }
    return true;
  } finally {
    await runner.release();
  }
}

async function connect(options?: DataSourceOptions): Promise<DataSource> {
  if (!options) throw new Error('Database options are missing');
  const dataSource = await new DataSource(options).initialize();
  try {
    // On Vercel, lets idle connections close before the server is suspended
    if (process.env.VERCEL) {
      attachDatabasePool((dataSource.driver as unknown as { pool: Pool }).pool);
    }
    if (!options.synchronize && !(await hasAllTables(dataSource))) {
      new Logger('Database').log('Creating missing tables');
      await dataSource.synchronize();
    }
    return dataSource;
  } catch (error) {
    // Nest tries again with a new connection
    await dataSource.destroy();
    throw error;
  }
}

export const databaseModuleOptions: TypeOrmModuleAsyncOptions = {
  useFactory: () => databaseOptions(process.env),
  dataSourceFactory: connect,
};
