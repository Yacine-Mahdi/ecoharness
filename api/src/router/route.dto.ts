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

  @ApiPropertyOptional({ default: true, description: 'Use the semantic cache (Redis). Ignored with a file or an org.' })
  @IsOptional() @IsBoolean()
  use_cache?: boolean;
}

export class EstimateRequestDto {
  @ApiPropertyOptional({ example: 'Unlisted model', description: 'Label only' })
  @IsOptional() @IsString()
  model_name?: string;

  @ApiProperty({ example: 'Azure', description: 'A host from the dataset (CIF/PUE come from the dataset)' })
  @IsString()
  host: string;

  @ApiProperty({ example: 'DGX H200/H100' })
  @IsString()
  hardware: string;

  @ApiPropertyOptional({ example: 'Medium', description: 'Nano, Micro, Small, Medium, Large' })
  @IsOptional() @IsString()
  size?: string;

  @ApiProperty({ example: 100, description: 'Measured output speed, tokens/s' })
  @IsNumber() @Min(0.001)
  tokens_per_s: number;

  @ApiProperty({ example: 2, description: 'Measured time to first token, s' })
  @IsNumber() @Min(0)
  ttft_s: number;

  @ApiPropertyOptional({ example: 1000, description: 'Output tokens to estimate for' })
  @IsOptional() @IsNumber() @Min(1)
  output_tokens?: number;
}

// Perspective demo: renewable-aware routing on SIMULATED grid profiles (planned extension, not measured data)
export class PerspectiveRequestDto {
  @ApiProperty({ example: 'Write a Python function that reverses a linked list' })
  @IsString()
  @MinLength(1)
  prompt: string;

  @ApiPropertyOptional({ default: 0.9 })
  @IsOptional() @IsNumber() @Min(0.5) @Max(1)
  quality_retention?: number;

  @ApiPropertyOptional({ description: 'Max time to first token (s)' })
  @IsOptional() @IsNumber()
  max_ttft_s?: number;

  @ApiPropertyOptional({ default: false })
  @IsOptional() @IsBoolean()
  has_tools?: boolean;

  @ApiPropertyOptional({ default: 12, description: 'Hour the request arrives, 0-23' })
  @IsOptional() @IsNumber() @Min(0) @Max(23)
  start_hour?: number;

  @ApiPropertyOptional({ default: 6, description: 'How many hours the request may wait, 0-23' })
  @IsOptional() @IsNumber() @Min(0) @Max(23)
  max_delay_h?: number;
}
