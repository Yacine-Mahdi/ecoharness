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
    return { requests: a._count, ...a._sum };
  }
}
