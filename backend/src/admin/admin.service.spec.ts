import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Repository } from 'typeorm';
import { User } from '../user/user.entity';
import { Admin } from './admin.entity';
import { AdminService } from './admin.service';
import { hashPassword, verifyPassword } from './password';

const PASSWORD = 'correct-horse';

async function setup(env: Record<string, string>) {
  let row: Admin | null = null;
  const admins = {
    delete: jest.fn(),
    create: (a: Admin) => a,
    save: jest.fn((a: Admin) => Promise.resolve((row = { ...a, id: 1 }))),
    findOne: ({ where }: { where: { username: string } }) =>
      Promise.resolve(row?.username === where.username ? row : null),
  };
  const service = new AdminService(
    admins as unknown as Repository<Admin>,
    {} as Repository<User>,
    new ConfigService(env),
    new JwtService({ secret: 'test' }),
  );
  await service.onModuleInit();
  return { service, admins };
}

const env = { ADMIN_USERNAME: 'boss', ADMIN_PASSWORD: PASSWORD };
const good = { username: 'boss', password: PASSWORD };
const bad = { username: 'boss', password: 'nope' };

describe('AdminService', () => {
  afterEach(() => jest.useRealTimers());

  it('hashes passwords with a salt', async () => {
    const hash = await hashPassword(PASSWORD);
    expect(hash).not.toContain(PASSWORD);
    expect(hash).not.toBe(await hashPassword(PASSWORD));
    expect(await verifyPassword(PASSWORD, hash)).toBe(true);
    expect(await verifyPassword('other', hash)).toBe(false);
    expect(await verifyPassword(PASSWORD, '')).toBe(false);
  });

  it('accepts the configured admin only', async () => {
    const { service } = await setup(env);
    expect((await service.login(good)).token).toEqual(expect.any(String));
    await expect(service.login(bad)).rejects.toMatchObject({ status: 401 });
    await expect(
      service.login({ ...good, username: 'other' }),
    ).rejects.toMatchObject({ status: 401 });
  });

  it.each([{}, { ...env, ADMIN_PASSWORD: 'short' }])(
    'stays off without a usable password (%j)',
    async (badEnv) => {
      const { service, admins } = await setup(badEnv);
      expect(admins.save).not.toHaveBeenCalled();
      await expect(service.login(good)).rejects.toMatchObject({ status: 503 });
    },
  );

  it('locks for a minute after five failures, also when sent in parallel', async () => {
    const { service } = await setup(env);
    const results = await Promise.allSettled(
      Array.from({ length: 8 }, () => service.login(bad)),
    );
    const statuses = results.map(
      (r) => ((r as PromiseRejectedResult).reason as { status: number }).status,
    );
    expect(statuses.filter((s) => s === 401)).toHaveLength(5);
    expect(statuses.filter((s) => s === 429)).toHaveLength(3);
    await expect(service.login(good)).rejects.toMatchObject({ status: 429 });

    jest.useFakeTimers({
      now: Date.now() + 61_000,
      doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'],
    });
    expect((await service.login(good)).token).toEqual(expect.any(String));
  });
});
