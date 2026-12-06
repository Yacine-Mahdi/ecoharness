// Single place for the API base URL and response types. The web app talks only to the NestJS API.
export const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

export type Fp = {
  route_id: string; Host: string; Hardware: string; reasoning_effort: string;
  quality: number; energy_wh: number; carbon_g: number; water_ml: number; ttft_s: number;
};
export type Savings = { energy_wh: number; carbon_g: number; water_ml: number };

export type BaselineRow = {
  policy: string; energy_wh: string; carbon_g: string; water_ml: string; quality_retention: string;
  energy_wh_reduction_pct: string; carbon_g_reduction_pct: string; water_ml_reduction_pct: string;
};
export type PgrPoint = { floor: string; x_energy_share: string; pgr: string };
export type ApgrRow = { policy: string; apgr: string };
export type Evaluation = { baselines: BaselineRow[]; pgr_curve: PgrPoint[]; apgr: ApgrRow[] };

export async function getJson<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(`${API}${path}`, init);
  if (!r.ok) throw new Error(`${r.status} ${await r.text()}`);
  return r.json() as Promise<T>;
}

export const fmt = (v: number | string | null | undefined, d = 1) =>
  v == null || Number.isNaN(Number(v)) ? '–' : Number(v).toFixed(d);
