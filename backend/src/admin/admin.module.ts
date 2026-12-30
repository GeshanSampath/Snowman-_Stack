import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TokenModule } from '../auth/token.module';
import { SettingsModule } from '../settings/settings.module';
import { User } from '../user/user.entity';
import { AdminController } from './admin.controller';
import { Admin } from './admin.entity';
import { AdminGuard } from './admin.guard';
import { AdminService } from './admin.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Admin, User]),
    TokenModule,
    SettingsModule,
  ],
  controllers: [AdminController],
  providers: [AdminService, AdminGuard],
})
export class AdminModule {}
