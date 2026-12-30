import { IsInt, Max, Min } from 'class-validator';

export const DEFAULT_GAME_SECONDS = 120;
export const MIN_GAME_SECONDS = 30;
export const MAX_GAME_SECONDS = 600;

export class UpdateSettingsDto {
  @IsInt()
  @Min(MIN_GAME_SECONDS)
  @Max(MAX_GAME_SECONDS)
  gameSeconds: number;
}
