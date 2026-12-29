import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PLAYER_AUDIENCE } from '../auth/token.module';
import { LoginDto } from './dto/login.dto';
import { UpdateScoreDto } from './dto/update-score.dto';
import { User } from './user.entity';

@Injectable()
export class UserService {
  constructor(
    @InjectRepository(User)
    private readonly users: Repository<User>,
    private readonly jwt: JwtService,
  ) {}

  /** Finds or creates the player, and returns a token that allows saving their score. */
  async login({ name, phone }: LoginDto) {
    const user =
      (await this.users.findOne({ where: { phone } })) ??
      this.users.create({ phone, score: 0, timeTaken: 0 });
    user.name = name;
    user.client = 'Dummy Client';
    const { id } = await this.users.save(user);

    const token = await this.jwt.signAsync(
      { sub: id },
      { audience: PLAYER_AUDIENCE, expiresIn: '1h' },
    );
    return { id, token };
  }

  /** Saves the result if it beats the player's best. */
  async finish(
    id: number,
    token: string | undefined,
    { score, timeTaken }: UpdateScoreDto,
  ): Promise<void> {
    const startedAt = await this.verifyPlayer(id, token);
    // One second of slack, because the token's time is in whole seconds
    if (timeTaken > Date.now() / 1000 - startedAt + 1) {
      throw new BadRequestException('Time is longer than the game lasted');
    }

    // A single statement, so two results arriving together cannot undo each other
    await this.users
      .createQueryBuilder()
      .update()
      .set({ score, timeTaken })
      .where('id = :id', { id })
      .andWhere(
        '(score < :score OR (score = :score AND timeTaken > :timeTaken))',
        { score, timeTaken },
      )
      .execute();
  }

  private async verifyPlayer(id: number, token?: string): Promise<number> {
    if (!token) throw new UnauthorizedException();
    let payload: { sub: number; iat: number };
    try {
      payload = await this.jwt.verifyAsync(token, {
        audience: PLAYER_AUDIENCE,
      });
    } catch {
      throw new UnauthorizedException();
    }
    if (payload.sub !== id) throw new UnauthorizedException();
    return payload.iat;
  }
}
