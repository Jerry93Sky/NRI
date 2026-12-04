import type { RuleField, RuleResult } from '#rule-format';

export type RulePath = (string | number)[];
export class RuleFault extends Error {
  readonly code: string;
  readonly path: RulePath;
  constructor(code: string, path: RulePath, message: string) {
    super(message);
    this.code = code;
    this.path = path;
  }
}
export function fail(code: string, path: RulePath, message: string): never {
  throw new RuleFault(code, path, message);
}
export function checked<T>(body: () => T): RuleResult<T> {
  try {
    return { ok: true, value: body() };
  } catch (error) {
    if (!(error instanceof RuleFault)) throw error;
    return { ok: false, diagnostics: [{ code: error.code, path: error.path, message: error.message }] };
  }
}

export function validFieldValue(f: RuleField, v: unknown): boolean {
  if ('min' in f) {
    if (typeof v !== 'number' || !Number.isFinite(v) || v < f.min || v > f.max) return false;
    return f.kind === 'derived' ? Math.round(v * 1000) / 1000 === v : Number.isInteger(v);
  }
  if (f.valueType === 'boolean') return typeof v === 'boolean';
  if (f.valueType === 'choice') return f.options.some((o) => o.id === v);
  return typeof v === 'string' && v.length <= f.maxLength && !/[\u0000\uD800-\uDFFF]/u.test(v);
}
