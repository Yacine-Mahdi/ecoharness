// Plain-language explanations for every technical term shown in the UI.
// One place, so the playground, dashboard, budget and evaluation pages explain a term the same way.
export const GLOSSARY = {
  wh: 'Watt-hours: the electricity used to answer one request. 1 Wh keeps a 10 W LED bulb on for 6 minutes.',
  gco2e: 'Grams of CO₂-equivalent: the greenhouse gas released to produce that electricity, from the data centre’s local power grid.',
  ml: 'Millilitres of water used to cool the data centre and to generate its electricity.',
  baseline: 'What you would use without EcoHarness: GPT-5 at high reasoning effort, the most capable model in the dataset. Every saving is measured against it.',
  popularDefault: 'A second, fairer comparison: GPT-5 at medium reasoning effort, which is what an app gets when it calls GPT-5 without changing any setting (OpenAI’s default effort is medium). Savings against it are smaller than against GPT-5 (high), and can be negative when the minimum quality forces a stronger model.',
  qualityFloor: 'Minimum answer quality, as a share of the baseline’s score on a benchmark for this kind of task. 90% means “at least 90% as good as GPT-5 (high)”.',
  ttft: 'Time before the answer starts: how long until the model sends its first word. A limit rules out slow models.',
  route: 'One way to answer a request: a model, at a reasoning effort, on a host (the cloud that runs it).',
  effort: 'How long the model “thinks” before answering. More thinking can mean better answers but far more energy.',
  host: 'The cloud provider that runs the model (Azure, AWS, Google…). Hosts differ in hardware and power grid, so the same model can have a different footprint.',
  hardware: 'The chips the host runs the model on (for example Nvidia H100 or Google TPU).',
  task: 'The kind of request, detected from the prompt by a small text classifier (no AI model call): coding, maths, reasoning, writing, long documents, tool use or general.',
  output: 'How long the answer is likely to be. Longer answers use more energy.',
  pareto: 'Best trade-off options: routes where no other route is both better quality and lower footprint. Anything not listed is worse on both.',
  overhead: 'The footprint of EcoHarness itself deciding the route, measured with CodeCarbon (an estimate of CPU and memory power, not a hardware meter). It has no water figure.',
  net: 'Saving after subtracting the router’s own footprint: baseline minus chosen route minus router overhead.',
  uncertainty: 'Footprints vary between measurements (typically 20 to 30% of the average). The router ranks routes on the average plus one standard deviation, so it only picks a route that stays green in a bad case.',
  graph: 'The map the router searches: task → benchmark that measures quality for that task → model and effort → host → hardware. The green line is the path it chose.',
  ledger: 'A record of every request routed through the API, with its footprint and the baseline’s.',
  pgr: 'Quality gap recovered: 0 means the quality of the cheapest model, 1 means the quality of the baseline. The curve shows how much of that gap EcoHarness recovers for a given share of the baseline’s energy. APGR is the area under it (1 is perfect, 0.5 is a random mix of cheap and strong model). Metric adapted from RouteLLM.',
  gar: 'GAR: a published router that minimises carbon only. We reimplemented it as a comparison. On this data it picks the same routes, because energy, carbon and water move together.',
  oracle: 'A router that knows the exact average footprint and ignores uncertainty: the best the decision step could do.',
  shadowPrice: 'Budget pressure: 0 when the organisation is on track. It rises when spending runs ahead of the monthly pace, and pushes requests towards greener routes. Quality never drops below the minimum.',
  pace: 'Where spending should be by now if the budget is spread evenly over the expected requests.',
  allowance: 'The budget divided by the expected number of requests: what one request can spend while staying on track.',
  budgetGuard: 'The budget is spent, so every request takes the greenest route that still meets the minimum quality.',
  errorUnseen: 'How far off the estimator was, on average, for models it had never seen in training (mean absolute percentage error, checked by leaving whole models out). R² shows how much of the variation it explains (1 is perfect).',
  cifPue: 'Carbon intensity of the host’s grid (kg CO₂e per kWh) and its data-centre efficiency (PUE: total power divided by chip power). Both come from the dataset.',
} as const;

export type TermKey = keyof typeof GLOSSARY;
