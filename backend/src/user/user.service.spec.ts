import { JwtService } from '@nestjs/jwt';
import { Repository } from 'typeorm';
import { ADMIN_AUDIENCE, PLAYER_AUDIENCE } from '../auth/token.module';
import { SettingsService } from '../settings/settings.service';
import { User } from './user.entity';
import { UserService } from './user.service';

const jwt = new JwtService({ secret: 'test' });
const result = { score: 100, timeTaken: 60 };

function setup() {
  const execute = jest.fn();
  const query = { execute };
  for (const step of ['update', 'set', 'where', 'andWhere']) {
    query[step] = () => query;
  }
  const createQueryBuilder = jest.fn(() => query);
  const users = {
    createQueryBuilder,
    findOne: () => Promise.resolve({ id: 1 }),
    save: (user: User) => Promise.resolve(user),
  } as unknown as Repository<User>;
  const settings = {
    get: () => Promise.resolve({ gameSeconds: 300 }),
  } as SettingsService;
  return {
    service: new UserService(users, jwt, settings),
    createQueryBuilder,
    execute,
  };
}

const token = (
  sub: number,
  audience: string,
  ageSeconds = 90,
  gameSeconds?: number,
) =>
  jwt.sign(
    { sub, gameSeconds, iat: Math.floor(Date.now() / 1000) - ageSeconds },
    { audience, expiresIn: '1h' },
  );

describe('UserService.finish', () => {
  it.each([
    ['no token', undefined, 401],
    ['a broken token', 'nope', 401],
    ["another player's token", token(2, PLAYER_AUDIENCE), 401],
    ['an admin token', token(1, ADMIN_AUDIENCE), 401],
    ['an expired token', token(1, PLAYER_AUDIENCE, 4000), 401],
    ['a time longer than the game lasted', token(1, PLAYER_AUDIENCE, 10), 400],
    [
      'a time over the limit of that game',
      token(1, PLAYER_AUDIENCE, 90, 45),
      400,
    ],
  ])('rejects %s', async (_, value, status) => {
    const { service, createQueryBuilder } = setup();
    await expect(service.finish(1, value, result)).rejects.toMatchObject({
      status,
    });
    expect(createQueryBuilder).not.toHaveBeenCalled();
  });

  it('gives each game the time set by the admin, and accepts it', async () => {
    const { service, execute } = setup();
    const login = await service.login({ name: 'A', phone: '1' });
    expect(login.gameSeconds).toBe(300);
    expect(jwt.decode<object>(login.token)).toMatchObject({ gameSeconds: 300 });

    const long = token(1, PLAYER_AUDIENCE, 290, 300);
    await service.finish(1, long, { score: 100, timeTaken: 280 });
    expect(execute).toHaveBeenCalled();
  });
});
