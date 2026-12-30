import {
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Not, Repository } from 'typeorm';
import { ADMIN_AUDIENCE } from '../auth/token.module';
import { User } from '../user/user.entity';
import { Admin } from './admin.entity';
import { AdminLoginDto } from './dto/admin-login.dto';
import { hashPassword, verifyPassword } from './password';

const MIN_PASSWORD_LENGTH = 10;
const MAX_FAILURES = 5;
const LOCK_MS = 60_000;

@Injectable()
export class AdminService implements OnModuleInit {
  private readonly logger = new Logger(AdminService.name);
  private enabled = false;
  // Shared by all callers: behind the proxy every visitor has the same address
  private failures = 0;
  private lockedUntil = 0;

  constructor(
    @InjectRepository(Admin) private readonly admins: Repository<Admin>,
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly config: ConfigService,
    private readonly jwt: JwtService,
  ) {}

  /** backend/.env decides who the admin is; the table only keeps the hash. */
  async onModuleInit() {
    const username = this.config.get<string>('ADMIN_USERNAME')?.trim();
    const password = this.config.get<string>('ADMIN_PASSWORD');

    if (!username || !password || password.length < MIN_PASSWORD_LENGTH) {
      this.logger.warn(
        `Admin login is off. Set ADMIN_USERNAME and ADMIN_PASSWORD (at least ${MIN_PASSWORD_LENGTH} characters) in backend/.env, then restart.`,
      );
      return;
    }

    await this.admins.delete({ username: Not(username) });
    const admin = await this.admins.findOne({ where: { username } });
    if (!admin || !(await verifyPassword(password, admin.passwordHash))) {
      // An upsert, because several servers can start at the same moment
      await this.admins.upsert(
        { username, passwordHash: await hashPassword(password) },
        ['username'],
      );
    }
    this.enabled = true;
  }

  async login({ username, password }: AdminLoginDto) {
    if (!this.enabled) {
      throw new ServiceUnavailableException('Admin login is not set up');
    }
    if (Date.now() < this.lockedUntil) {
      throw new HttpException(
        'Too many attempts',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    // Count the attempt before the slow check, so parallel guesses count too
    this.failures += 1;
    if (this.failures >= MAX_FAILURES) {
      this.failures = 0;
      this.lockedUntil = Date.now() + LOCK_MS;
    }

    const admin = await this.admins.findOne({
      where: { username: username.trim() },
    });
    if (!admin || !(await verifyPassword(password, admin.passwordHash))) {
      throw new UnauthorizedException('Wrong username or password');
    }

    this.failures = 0;
    this.lockedUntil = 0;
    return {
      token: await this.jwt.signAsync(
        { sub: admin.id },
        { audience: ADMIN_AUDIENCE, expiresIn: '8h' },
      ),
    };
  }

  /** Best score first; equal scores are ordered by the faster time. */
  findPlayers(): Promise<User[]> {
    return this.users.find({
      select: {
        id: true,
        name: true,
        phone: true,
        score: true,
        timeTaken: true,
        updatedAt: true,
      },
      order: { score: 'DESC', timeTaken: 'ASC', id: 'ASC' },
    });
  }

  async deletePlayer(id: number): Promise<void> {
    const { affected } = await this.users.delete({ id });
    if (!affected) throw new NotFoundException('Player not found');
  }
}
