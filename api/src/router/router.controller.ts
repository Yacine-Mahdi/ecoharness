import { Body, Controller, Delete, Get, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { EstimateRequestDto, PerspectiveRequestDto, RouteRequestDto } from './route.dto';
import { RouterService } from './router.service';

@ApiTags('router')
@Controller()
export class RouterController {
  constructor(private readonly svc: RouterService) {}

  @Post('route')
  // ?log=false routes without writing to the usage ledger (landing-page example),
  // so page views do not inflate the dashboard's request count.
  route(@Body() dto: RouteRequestDto, @Query('log') log?: string) {
    return this.svc.route(dto, log !== 'false');
  }

  // Semantic cache: status, threshold and offline hit-rate evaluation; DELETE empties it (demo reset)
  @Get('cache/stats')
  cacheStats() {
    return this.svc.cacheStats();
  }

  @Delete('cache')
  cacheClear() {
    return this.svc.cacheClear();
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

  // Footprint estimate for a model NOT in the dataset (trained estimator; an estimate, not a measurement)
  @Get('estimate/options')
  estimateOptions() {
    return this.svc.estimateOptions();
  }

  @Post('estimate')
  estimate(@Body() dto: EstimateRequestDto) {
    return this.svc.estimate(dto);
  }

  // Planned extension, SIMULATED hourly grid profiles. Not logged; never touches savings or the ledger.
  @Post('perspective')
  perspective(@Body() dto: PerspectiveRequestDto) {
    return this.svc.perspective(dto);
  }

  @Get('health')
  health() {
    return { status: 'ok' };
  }
}
