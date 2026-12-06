import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PrismaService } from '../prisma/prisma.service';

@ApiTags('usage')
@Controller('usage')
export class UsageController {
  constructor(private readonly prisma: PrismaService) {}

  // Totals for the savings dashboard: baseline vs actual, from the ledger
  @Get('totals')
  async totals() {
    const a = await this.prisma.routeLog.aggregate({
      where: { simulated: false },
      _count: true,
      _sum: {
        energyWh: true, carbonG: true, waterMl: true,
        baselineEnergyWh: true, baselineCarbonG: true, baselineWaterMl: true,
        overheadCarbonG: true, overheadEnergyWh: true,
      },
    });
    // Savings vs the popular default (GPT-5 medium): only rows that recorded it, so both sums cover the same requests
    const d = await this.prisma.routeLog.aggregate({
      where: { simulated: false, defaultEnergyWh: { not: null } },
      _count: true,
      _sum: {
        energyWh: true, carbonG: true, waterMl: true,
        defaultEnergyWh: true, defaultCarbonG: true, defaultWaterMl: true,
        overheadCarbonG: true, overheadEnergyWh: true,
      },
    });
    // Semantic cache: a hit skips the LLM call, so the routed footprint of hit rows is saved.
    const hits = await this.prisma.routeLog.aggregate({
      where: { simulated: false, cacheHit: true },
      _count: true,
      _sum: { energyWh: true, carbonG: true, waterMl: true },
    });
    const looked = await this.prisma.routeLog.aggregate({
      where: { simulated: false, cacheOverheadEnergyWh: { not: null } },
      _count: true,
      _sum: { cacheOverheadEnergyWh: true, cacheOverheadCarbonG: true },
    });
    const cache = {
      lookups: looked._count, hits: hits._count,
      savedEnergyWh: hits._sum.energyWh ?? 0, savedCarbonG: hits._sum.carbonG ?? 0, savedWaterMl: hits._sum.waterMl ?? 0,
      overheadEnergyWh: looked._sum.cacheOverheadEnergyWh ?? 0, overheadCarbonG: looked._sum.cacheOverheadCarbonG ?? 0,
    };
    return { requests: a._count, ...a._sum, vs_default: { requests: d._count, ...d._sum }, cache };
  }
}
