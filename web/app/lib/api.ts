// Single place for the API base URL and response types. The web app talks only to the NestJS API.
export const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

export type Fp = {
  route_id: string; Host: string; Hardware: string; reasoning_effort: string;
  quality: number; energy_wh: number; carbon_g: number; water_ml: number; ttft_s: number;
};
export type Savings = { energy_wh: number; carbon_g: number; water_ml: number };

export type RouteRes = {
  signals: { task: string; method?: string; output: { tokens: number; category: string } };
  route: Fp; baseline: Fp; gar: Fp;
  gross_savings: Savings;
  net_savings?: Savings;
  // Second baseline: popular default (GPT-5 medium)
  default_baseline?: Fp | null;
  gross_savings_vs_default?: Savings | null;
  net_savings_vs_default?: Savings | null;
  overhead?: Savings | null;
  pareto: Fp[];
  // EcoHarness vs always using one popular model, for this request (same floor and TTFT limit)
  popular_models?: (Fp & { meets_floor: boolean })[];
  fallback_to_baseline: boolean;
  router_latency_ms: number;
  cache?: null | {
    enabled: boolean; hit: boolean; reason?: string | null; similarity?: number | null; threshold?: number | null;
    entries?: number | null; matched_prompt?: string | null; answer?: string | null;
    saved: Savings; overhead: Savings | null; overhead_measured: boolean;
    net_savings_after_cache: Savings; net_savings_after_cache_vs_default?: Savings | null;
  };
  context_gate: null | {
    decision: string; chunks_total: number; chunks_kept: number;
    input_tokens_before: number; input_tokens_saved: number; saved_pct: number;
  };
};

export type BaselineRow = {
  policy: string; energy_wh: string; carbon_g: string; water_ml: string; quality_retention: string;
  energy_wh_reduction_pct: string; carbon_g_reduction_pct: string; water_ml_reduction_pct: string;
  energy_wh_reduction_vs_default_pct?: string; carbon_g_reduction_vs_default_pct?: string;
  water_ml_reduction_vs_default_pct?: string; quality_vs_default?: string;
};
export type PgrPoint = { floor: string; x_energy_share: string; pgr: string };
export type ApgrRow = { policy: string; apgr: string };
// EcoHarness vs always sending every request to one popular model (model_baselines.csv); savings can be negative.
export type ModelBaselineRow = Record<string, string> & { model: string; host: string };
export type Evaluation = { baselines: BaselineRow[]; pgr_curve: PgrPoint[]; apgr: ApgrRow[]; model_baselines?: ModelBaselineRow[] };

export async function getJson<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(`${API}${path}`, init);
  if (!r.ok) throw new Error(`${r.status} ${await r.text()}`);
  return r.json() as Promise<T>;
}

export function describeError(e: unknown): string {
  const raw = String(e);
  if (/Failed to fetch|NetworkError|Load failed/.test(raw)) {
    return `Can't reach the EcoHarness API at ${API}. Is docker compose up running?`;
  }
  const http = raw.match(/^Error: (\d{3})\s+([\s\S]*)$/);
  if (!http) return raw;
  let detail = http[2];
  try {
    const body = JSON.parse(detail);
    detail = body.message ?? body.detail ?? detail;
    if (Array.isArray(detail)) detail = detail.join(', ');
  } catch { /* Keep non-JSON response bodies as received. */ }
  return `EcoHarness API returned ${http[1]}: ${detail}`;
}

export const fmt = (v: number | string | null | undefined, d = 1) =>
  v == null || Number.isNaN(Number(v)) ? '–' : Number(v).toFixed(d);
