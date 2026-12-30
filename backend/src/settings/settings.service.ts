import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  DEFAULT_GAME_SECONDS,
  UpdateSettingsDto,
} from './dto/update-settings.dto';
import { Settings } from './settings.entity';

const ROW_ID = 1;

@Injectable()
export class SettingsService {
  constructor(
    @InjectRepository(Settings)
    private readonly settings: Repository<Settings>,
  ) {}

  /** Read from the database each time, because several servers can be running. */
  async get(): Promise<UpdateSettingsDto> {
    const row = await this.settings.findOneBy({ id: ROW_ID });
    return { gameSeconds: row?.gameSeconds ?? DEFAULT_GAME_SECONDS };
  }

  async update({ gameSeconds }: UpdateSettingsDto): Promise<UpdateSettingsDto> {
    await this.settings.upsert({ id: ROW_ID, gameSeconds }, ['id']);
    return { gameSeconds };
  }
}
