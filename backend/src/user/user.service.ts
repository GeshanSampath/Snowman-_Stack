import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PLAYER_AUDIENCE } from '../auth/token.module';
import { DEFAULT_GAME_SECONDS } from '../settings/dto/update-settings.dto';
import { SettingsService } from '../settings/settings.service';
import { LoginDto } from './dto/login.dto';
import { UpdateScoreDto } from './dto/update-score.dto';
import { User } from './user.entity';

@Injectable()
export class UserService {
  constructor(
    @InjectRepository(User)
    private readonly users: Repository<User>,
    private readonly jwt: JwtService,
    private readonly settings: SettingsService,
  ) {}

  /** Finds or creates the player, and returns a token that allows saving their score. */
  async login({ name, phone }: LoginDto) {
    const user =
      (await this.users.findOne({ where: { phone } })) ??
      this.users.create({ phone, score: 0, timeTaken: 0 });
    user.name = name;
    user.client = 'Dummy Client';
    const { id } = await this.users.save(user);

    // Kept in the token, so a change by the admin doesn't affect a running game
    const { gameSeconds } = await this.settings.get();
    const token = await this.jwt.signAsync(
      { sub: id, gameSeconds },
      { audience: PLAYER_AUDIENCE, expiresIn: '1h' },
    );
    return { id, token, gameSeconds };
  }

  /** Saves the result if it beats the player's best. */
  async finish(
    id: number,
    token: string | undefined,
    { score, timeTaken }: UpdateScoreDto,
  ): Promise<void> {
    const { startedAt, gameSeconds } = await this.verifyPlayer(id, token);
    // One second of slack, because the token's time is in whole seconds
    const elapsed = Date.now() / 1000 - startedAt + 1;
    if (timeTaken > Math.min(elapsed, gameSeconds)) {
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

  private async verifyPlayer(id: number, token?: string) {
    if (!token) throw new UnauthorizedException();
    let payload: { sub: number; iat: number; gameSeconds?: number };
    try {
      payload = await this.jwt.verifyAsync(token, {
        audience: PLAYER_AUDIENCE,
      });
    } catch {
      throw new UnauthorizedException();
    }
    if (payload.sub !== id) throw new UnauthorizedException();
    return {
      startedAt: payload.iat,
      gameSeconds: payload.gameSeconds ?? DEFAULT_GAME_SECONDS,
    };
  }
}
