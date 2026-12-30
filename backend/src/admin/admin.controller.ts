import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { UpdateSettingsDto } from '../settings/dto/update-settings.dto';
import { SettingsService } from '../settings/settings.service';
import { AdminGuard } from './admin.guard';
import { AdminService } from './admin.service';
import { AdminLoginDto } from './dto/admin-login.dto';

@Controller('admin')
export class AdminController {
  constructor(
    private readonly adminService: AdminService,
    private readonly settingsService: SettingsService,
  ) {}

  @Post('login')
  @HttpCode(200)
  login(@Body() dto: AdminLoginDto) {
    return this.adminService.login(dto);
  }

  @Get('players')
  @UseGuards(AdminGuard)
  @Header('Cache-Control', 'no-store')
  players() {
    return this.adminService.findPlayers();
  }

  @Get('settings')
  @UseGuards(AdminGuard)
  @Header('Cache-Control', 'no-store')
  settings() {
    return this.settingsService.get();
  }

  @Put('settings')
  @UseGuards(AdminGuard)
  updateSettings(@Body() dto: UpdateSettingsDto) {
    return this.settingsService.update(dto);
  }
}
