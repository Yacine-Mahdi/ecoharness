import { HttpException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { RouteRequestDto } from './route.dto';

const ML_URL = process.env.ML_SERVICE_URL ?? 'http://localhost:8000';

@Injectable()
export class RouterService {
  constructor(private readonly prisma: PrismaService) {}

  private async ml(path: string, init?: RequestInit) {
    const res = await fetch(`${ML_URL}${path}`, init);
    if (!res.ok) throw new HttpException(await res.text(), res.status);
    return res.json();
  }

  async route(dto: RouteRequestDto, log = true) {
    const body = { quality_retention: 0.9, has_tools: false, ...dto };
    const r = await this.ml('/route', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!log) return r;
    // Usage ledger: one row per request, baseline vs routed footprint
    await this.prisma.routeLog.create({
      data: {
        task: r.signals.task,
        lengthCategory: r.signals.output.category,
        // dto fields omitted by the client arrive as undefined (class-transformer); keep the default
        qualityRetention: body.quality_retention ?? 0.9,
        maxTtftS: body.max_ttft_s ?? null,
        routeId: r.route.route_id,
        baselineId: r.baseline.route_id,
        energyWh: r.route.energy_wh,
        carbonG: r.route.carbon_g,
        waterMl: r.route.water_ml,
        baselineEnergyWh: r.baseline.energy_wh,
        baselineCarbonG: r.baseline.carbon_g,
        baselineWaterMl: r.baseline.water_ml,
        // Measured router overhead (CodeCarbon on ml-service); null until measured
        overheadEnergyWh: r.overhead?.energy_wh ?? null,
        overheadCarbonG: r.overhead?.carbon_g ?? null,
      },
    });
    return r;
  }

  graph() {
    return this.ml('/graph');
  }

  summary() {
    return this.ml('/summary');
  }

  evaluation() {
    return this.ml('/evaluation');
  }
}
