import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RouteRequestDto } from './route.dto';
import { RouterService } from './router.service';

@ApiTags('router')
@Controller()
export class RouterController {
  constructor(private readonly svc: RouterService) {}

  @Post('route')
  route(@Body() dto: RouteRequestDto) {
    return this.svc.route(dto);
  }

  @Get('graph')
  graph() {
    return this.svc.graph();
  }

  @Get('summary')
  summary() {
    return this.svc.summary();
  }

  @Get('evaluation')
  evaluation() {
    return this.svc.evaluation();
  }

  @Get('health')
  health() {
    return { status: 'ok' };
  }
}
