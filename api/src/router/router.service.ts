import { HttpException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { EstimateRequestDto, PerspectiveRequestDto, RouteRequestDto } from './route.dto';

const ML_URL = process.env.ML_SERVICE_URL ?? 'http://localhost:8000';

@Injectable()
export class RouterService {
  constructor(private readonly prisma: PrismaService) {}

  private async ml(path: string, init?: RequestInit) {
    const res = await fetch(`${ML_URL}${path}`, init);
    if (!res.ok) throw new HttpException(await res.text(), res.status);
    return res.json();
  }

  // Monthly carbon/water spend of an org (calendar month, UTC), from the ledger.
  async orgSpend(orgId: string) {
    const now = new Date();
    const since = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const a = await this.prisma.routeLog.aggregate({
      where: { orgId, createdAt: { gte: since } },
      _count: true,
      _sum: { carbonG: true, waterMl: true },
    });
    return { requests: a._count, carbon_g: a._sum.carbonG ?? 0, water_ml: a._sum.waterMl ?? 0, since };
  }

  async route(dto: RouteRequestDto, log = true, simulated = false) {
    const { org_id, ...rest } = dto;
    const body: Omit<RouteRequestDto, 'org_id'> & { budget?: unknown } = { quality_retention: 0.9, has_tools: false, ...rest };
    // Unlogged calls (landing example) and simulations never touch the semantic cache
    if (!log || simulated) body.use_cache = false;
    let org = null as Awaited<ReturnType<PrismaService['org']['findUnique']>>;
    if (org_id) {
      org = await this.prisma.org.findUnique({ where: { id: org_id } });
      if (!org) throw new NotFoundException(`org ${org_id} not found`);
      const spend = await this.orgSpend(org.id);
      // ml-service decides; the api only hands it the org's ledger state.
      body.budget = {
        carbon_budget_g: org.carbonBudgetG, water_budget_ml: org.waterBudgetMl,
        expected_requests: org.expectedRequests, eta: org.eta,
        lambda_carbon: org.lambdaCarbon, lambda_water: org.lambdaWater,
        spent_carbon_g: spend.carbon_g, spent_water_ml: spend.water_ml,
      };
    }
    const r = await this.ml('/route', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (org && r.budget) {
      await this.prisma.org.update({
        where: { id: org.id },
        data: { lambdaCarbon: r.budget.lambda_carbon_next, lambdaWater: r.budget.lambda_water_next },
      });
    }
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
        defaultId: r.default_baseline?.route_id ?? null,
        defaultEnergyWh: r.default_baseline?.energy_wh ?? null,
        defaultCarbonG: r.default_baseline?.carbon_g ?? null,
        defaultWaterMl: r.default_baseline?.water_ml ?? null,
        // Measured router overhead (CodeCarbon on ml-service); null until measured
        overheadEnergyWh: r.overhead?.energy_wh ?? null,
        overheadCarbonG: r.overhead?.carbon_g ?? null,
        orgId: org?.id ?? null,
        lambdaCarbon: r.budget?.lambda_carbon_used ?? null,
        lambdaWater: r.budget?.lambda_water_used ?? null,
        budgetReason: r.budget?.reason ?? null,
        cacheHit: r.cache?.hit ?? false,
        cacheSimilarity: r.cache?.similarity ?? null,
        cacheOverheadEnergyWh: r.cache?.overhead?.energy_wh ?? null,
        cacheOverheadCarbonG: r.cache?.overhead?.carbon_g ?? null,
        quality: r.route.quality,
        baselineQuality: r.baseline.quality,
        simulated,
      },
    });
    return r;
  }

  cacheStats() {
    return this.ml('/cache/stats');
  }

  cacheClear() {
    return this.ml('/cache', { method: 'DELETE' });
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

  estimateOptions() {
    return this.ml('/estimate/options');
  }

  estimate(dto: EstimateRequestDto) {
    return this.ml('/estimate', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(dto),
    });
  }

  perspective(dto: PerspectiveRequestDto) {
    return this.ml('/perspective', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(dto),
    });
  }
}
