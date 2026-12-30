import { IsInt, Max, Min } from 'class-validator';
import { MAX_GAME_SECONDS } from '../../settings/dto/update-settings.dto';

export const MAX_SCORE = 100;

export class UpdateScoreDto {
  @IsInt()
  @Min(0)
  @Max(MAX_SCORE)
  score: number;

  @IsInt()
  @Min(0)
  @Max(MAX_GAME_SECONDS)
  timeTaken: number;
}
