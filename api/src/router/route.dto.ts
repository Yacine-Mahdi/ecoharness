import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsNumber, IsOptional, IsString, Max, Min, MinLength } from 'class-validator';

export class RouteRequestDto {
  @ApiProperty({ example: 'Write a Python function that reverses a linked list' })
  @IsString()
  @MinLength(1)
  prompt: string;

  @ApiPropertyOptional({ default: 0.9, description: 'Minimum share of baseline quality on the task benchmark' })
  @IsOptional() @IsNumber() @Min(0.5) @Max(1)
  quality_retention?: number;

  @ApiPropertyOptional({ description: 'Max time to first token (s)' })
  @IsOptional() @IsNumber()
  max_ttft_s?: number;

  @ApiPropertyOptional({ default: false })
  @IsOptional() @IsBoolean()
  has_tools?: boolean;

  @ApiPropertyOptional({ description: 'Attached file text. Off-topic parts are dropped before any LLM call.' })
  @IsOptional() @IsString()
  context?: string;

  @ApiPropertyOptional({ description: 'Organisation id: route under its monthly carbon/water budget (shadow price)' })
  @IsOptional() @IsString()
  org_id?: string;
}
