import { IsInt, Max, Min } from 'class-validator';

export const MAX_SCORE = 100;
export const GAME_SECONDS = 120;

export class UpdateScoreDto {
  @IsInt()
  @Min(0)
  @Max(MAX_SCORE)
  score: number;

  @IsInt()
  @Min(0)
  @Max(GAME_SECONDS)
  timeTaken: number;
}
