import {
  Body,
  Controller,
  Headers,
  Param,
  ParseIntPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { bearerToken } from '../auth/bearer-token';
import { LoginDto } from './dto/login.dto';
import { UpdateScoreDto } from './dto/update-score.dto';
import { UserService } from './user.service';

@Controller('user')
export class UserController {
  constructor(private readonly userService: UserService) {}

  @Post('login')
  login(@Body() dto: LoginDto) {
    return this.userService.login(dto);
  }

  @Patch(':id/finish')
  finishGame(
    @Param('id', ParseIntPipe) id: number,
    @Headers('authorization') authorization: string | undefined,
    @Body() dto: UpdateScoreDto,
  ) {
    return this.userService.finish(id, bearerToken(authorization), dto);
  }
}
