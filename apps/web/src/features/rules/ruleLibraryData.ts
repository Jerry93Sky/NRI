import { rulesetListSchema, rulesetDetailSchema, rulesetExportSchema } from '@nri/contracts/rule-http';
import { api } from '../../services/api';

export type RulesetCard = ReturnType<typeof rulesetListSchema.parse>['items'][number];
export type RulesetDetails = ReturnType<typeof rulesetDetailSchema.parse>['ruleset'];

export async function writeRules<T>(path: string, method: 'POST' | 'PATCH', body: unknown) {
  return api<T>(path, { method, body: JSON.stringify(body), recoverable: true });
}
export function unpackDetails(response: { ruleset: RulesetDetails }) {
  return rulesetDetailSchema.parse({ ruleset: response.ruleset }).ruleset;
}

export async function exportVersion(id: string, version: string) {
  const result = rulesetExportSchema.parse(
    await api<unknown>(
      '/api/rulesets/' + encodeURIComponent(id) + '/versions/' + encodeURIComponent(version) + '/export'
    )
  );
  const data = new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(data);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'everdoor-' + id + '-' + version + '.json';
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function coverFor(value: string) {
  const palette = [
    '/everdoor/ember-journal.webp',
    '/everdoor/tide-journal.webp',
    '/everdoor/cartographer-table.webp',
  ];
  if (value.includes('ember')) return palette[0]!;
  if (value.includes('tide')) return palette[1]!;
  if (value === 'everdoor.glass-chorus') return '/everdoor/doors/gothic.webp';
  let index = 0;
  for (const char of value) index = (index * 31 + char.charCodeAt(0)) >>> 0;
  return palette[index % palette.length]!;
}
