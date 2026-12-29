import { JwtService } from '@nestjs/jwt';
import { Repository } from 'typeorm';
import { ADMIN_AUDIENCE, PLAYER_AUDIENCE } from '../auth/token.module';
import { User } from './user.entity';
import { UserService } from './user.service';

const jwt = new JwtService({ secret: 'test' });
const result = { score: 100, timeTaken: 60 };

function setup() {
  const createQueryBuilder = jest.fn();
  const users = { createQueryBuilder } as unknown as Repository<User>;
  return { service: new UserService(users, jwt), createQueryBuilder };
}

const token = (sub: number, audience: string, ageSeconds = 90) =>
  jwt.sign(
    { sub, iat: Math.floor(Date.now() / 1000) - ageSeconds },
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
  ])('rejects %s', async (_, value, status) => {
    const { service, createQueryBuilder } = setup();
    await expect(service.finish(1, value, result)).rejects.toMatchObject({
      status,
    });
    expect(createQueryBuilder).not.toHaveBeenCalled();
  });
});
