import { Body, Controller, Get, NotFoundException, Param, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PrismaService } from '../prisma/prisma.service';
import { RouterService } from '../router/router.service';
import { CreateOrgDto, SimulateDto } from './budget.dto';

// Demo prompt mix for the simulation (one per task family). Footprints still come from the route table.
const PROMPTS = [
  'Write a Python function that merges two sorted lists',
  'Explain why the sky is blue',
  'Write a short cover letter for a junior data analyst job',
  'Prove that the square root of 2 is irrational',
  'Refactor this JavaScript class to use async/await',
  'Summarise the causes of the French Revolution',
  'Compare TCP and UDP for a multiplayer game',
  'What is the derivative of x^3 * ln(x)?',
];

@ApiTags('budget')
@Controller('orgs')
export class BudgetController {
  constructor(private readonly prisma: PrismaService, private readonly router: RouterService) {}

  @Post()
  create(@Body() d: CreateOrgDto) {
    return this.prisma.org.create({
      data: {
        name: d.name, carbonBudgetG: d.carbon_budget_g, waterBudgetMl: d.water_budget_ml,
        expectedRequests: d.expected_requests, eta: d.eta ?? 0.5,
      },
    });
  }

  @Get()
  list() {
    return this.prisma.org.findMany({ orderBy: { createdAt: 'desc' }, take: 20 });
  }

  @Get(':id')
  async status(@Param('id') id: string) {
    const org = await this.prisma.org.findUnique({ where: { id } });
    if (!org) throw new NotFoundException(`org ${id} not found`);
    const spend = await this.router.orgSpend(id);
    const allowanceC = org.carbonBudgetG / org.expectedRequests;
    const allowanceW = org.waterBudgetMl / org.expectedRequests;
    return {
      org,
      month_start: spend.since,
      requests: spend.requests,
      spent_carbon_g: spend.carbon_g,
      spent_water_ml: spend.water_ml,
      // Pace: what the org may have spent after this many requests at its allowance B/N
      pace_carbon_g: Math.min(org.carbonBudgetG, allowanceC * spend.requests),
      pace_water_ml: Math.min(org.waterBudgetMl, allowanceW * spend.requests),
      allowance_carbon_g: allowanceC,
      allowance_water_ml: allowanceW,
    };
  }

  // Demo: send n requests through the normal routing path (ledger rows flagged simulated=true).
  @Post(':id/simulate')
  async simulate(@Param('id') id: string, @Body() d: SimulateDto) {
    const before = await this.router.orgSpend(id);
    const trace = [];
    for (let i = 0; i < d.n; i++) {
      const prompt = PROMPTS[(before.requests + i) % PROMPTS.length];
      const r = await this.router.route(
        { prompt, org_id: id, quality_retention: d.quality_retention ?? 0.9 }, true, true);
      trace.push({
        i: before.requests + i + 1,
        task: r.signals.task,
        route_id: r.route.route_id,
        eco_route_id: r.budget.eco_route_id,
        reason: r.budget.reason,
        quality_ratio: r.route.quality / r.baseline.quality,
        carbon_g: r.route.carbon_g,
        water_ml: r.route.water_ml,
        baseline_carbon_g: r.baseline.carbon_g,
        baseline_water_ml: r.baseline.water_ml,
        lambda_carbon: r.budget.lambda_carbon_used,
        lambda_water: r.budget.lambda_water_used,
      });
    }
    return { trace, status: await this.status(id) };
  }

  // Demo reset: drop the org's simulated ledger rows and its shadow prices.
  @Post(':id/reset')
  async reset(@Param('id') id: string) {
    await this.prisma.routeLog.deleteMany({ where: { orgId: id, simulated: true } });
    await this.prisma.org.update({ where: { id }, data: { lambdaCarbon: 0, lambdaWater: 0 } });
    return this.status(id);
  }
}
