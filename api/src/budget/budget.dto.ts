import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsNumber, IsOptional, IsString, Max, Min, MinLength } from 'class-validator';

export class CreateOrgDto {
  @ApiProperty({ example: 'Demo org' })
  @IsString() @MinLength(1)
  name: string;

  @ApiProperty({ description: 'Monthly carbon budget, gCO2e (policy input chosen by the org)', example: 150 })
  @IsNumber() @Min(0.001)
  carbon_budget_g: number;

  @ApiProperty({ description: 'Monthly water budget, mL (site + source)', example: 2200 })
  @IsNumber() @Min(0.001)
  water_budget_ml: number;

  @ApiProperty({ description: 'Requests expected this month: sets the per-request allowance B/N', example: 100 })
  @IsInt() @Min(1)
  expected_requests: number;

  @ApiPropertyOptional({ description: 'Dual step size (how fast the shadow price reacts)', default: 0.5 })
  @IsOptional() @IsNumber() @Min(0.01) @Max(5)
  eta?: number;
}

export class SimulateDto {
  @ApiProperty({ description: 'Requests to simulate from the built-in prompt mix', example: 25 })
  @IsInt() @Min(1) @Max(200)
  n: number;

  @ApiPropertyOptional({ default: 0.9 })
  @IsOptional() @IsNumber() @Min(0.5) @Max(1)
  quality_retention?: number;
}
