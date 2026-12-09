#!/usr/bin/env node
// Prints what Unleash knows about a release that the MCP server does not return:
// the release plan's safeguards and the current value of the impact metrics you name.
//
//   node scripts/release-metrics.mjs <flag> [environment] [impact-metric ...]
//
// Reads UNLEASH_BASE_URL, UNLEASH_PAT and UNLEASH_PROJECT from the environment. Read-only.
// Exits 1 when it has no data at all, so a caller can tell "no data" from "healthy".

const [flag, environment = 'production', ...metricNames] = process.argv.slice(2);
const base = (process.env.UNLEASH_BASE_URL ?? '').replace(/\/$/, '');
const token = process.env.UNLEASH_PAT;
const project = process.env.UNLEASH_PROJECT || 'default';

if (!flag || !base || !token) {
  console.error('usage: release-metrics.mjs <flag> [environment] [impact-metric ...]   (needs UNLEASH_BASE_URL and UNLEASH_PAT)');
  process.exit(2);
}

async function get(path) {
  const res = await fetch(`${base}${path}`, { headers: { Authorization: token } });
  if (!res.ok) throw new Error(`${res.status} from ${path}`);
  return res.json();
}

/** The latest value of an impact metric in the environment over the last hour, or null when there is none. */
async function impactValue(metricName, aggregationMode = 'count') {
  const params = new URLSearchParams({
    metricName,
    range: 'hour',
    aggregationMode,
    source: 'internal',
    labels: JSON.stringify({ environment: [environment] }),
  });
  try {
    const body = await get(`/api/admin/impact-metrics?${params}`);
    const points = (body.series ?? []).flatMap((s) => s.data).filter(([, v]) => v !== null && v !== '');
    const last = points.sort((a, b) => a[0] - b[0]).at(-1);
    return last ? Number(last[1]) : null;
  } catch {
    return null;
  }
}

const featurePath = `/api/admin/projects/${encodeURIComponent(project)}/features/${encodeURIComponent(flag)}`;
const plans = await get(`${featurePath}/environments/${encodeURIComponent(environment)}/release-plans`).catch(() => []);
const plan = plans[0];

const milestones = [...(plan?.milestones ?? [])]
  .sort((a, b) => a.sortOrder - b.sortOrder)
  .map((m) => ({ name: m.name, active: m.id === plan.activeMilestoneId, startedAt: m.startedAt, pausedAt: m.pausedAt }));

const safeguards = [];
for (const s of plan?.safeguards ?? []) {
  const metric = s.impactMetric?.metricName;
  const aggregation = s.impactMetric?.aggregationMode;
  safeguards.push({
    metric,
    aggregation,
    condition: `${s.triggerCondition?.operator} ${s.triggerCondition?.threshold}`,
    current: metric ? await impactValue(metric, aggregation) : null,
  });
}

const impactMetrics = [];
for (const name of metricNames) impactMetrics.push({ metric: name, window: 'last hour', value: await impactValue(name) });

console.log(JSON.stringify({ source: 'Unleash', flag, environment, releasePlan: plan?.name ?? null, milestones, safeguards, impactMetrics }, null, 2));

const hasData = Boolean(plan) || impactMetrics.some((m) => m.value !== null);
process.exit(hasData ? 0 : 1);
