import { createHash } from 'node:crypto';
import {
  characterLimits, characterPackagePinSchema, characterPackageSchema, characterStateSchema,
  type CharacterDiagnostic, type CharacterField, type CharacterForm, type CharacterPackage,
  type CharacterPackagePin, type CharacterState,
} from '@nri/contracts/characters';

type Path = CharacterDiagnostic['path'];
type Failure = { ok: false; diagnostics: CharacterDiagnostic[] };
type Result<T> = { ok: true; value: T } | Failure;
type Derived = Extract<CharacterField, { kind: 'derived' }>;
type Pin = Readonly<CharacterPackagePin>;
type Sheet = { pin: Pin; state: CharacterState; derived: Record<string, number> };
type CompiledForm = { definition: CharacterForm; order: Derived[] };
const diagnosticLimit = 16;

const success = <T>(value: T): Result<T> => ({ ok: true, value });
const failure = (code: CharacterDiagnostic['code'], path: Path): Failure => ({
  ok: false, diagnostics: [{ code, path }],
});

function invalidShape(issues: readonly { path: readonly PropertyKey[] }[], prefix: Path = []): Failure {
  return {
    ok: false,
    diagnostics: issues.slice(0, diagnosticLimit).map(({ path }) => ({
      code: 'INVALID_SHAPE', path: [...prefix, ...path.map((segment) => typeof segment === 'number' ? segment : String(segment))],
    })),
  };
}

function duplicateIndex(entries: readonly { id: string }[]) {
  const ids = new Set<string>();
  return entries.findIndex(({ id }) => {
    if (ids.has(id)) return true;
    ids.add(id);
    return false;
  });
}

function isNumeric(field: CharacterField) {
  return field.kind !== 'custom' || field.valueType === 'integer';
}

function compileForm(definition: CharacterForm, index: number): Result<CompiledForm> {
  const path: Path = ['forms', index];
  const duplicateField = duplicateIndex(definition.fields);
  if (duplicateField !== -1) return failure('DUPLICATE_ID', [...path, 'fields', duplicateField, 'id']);
  const duplicateSlot = duplicateIndex(definition.equipmentSlots);
  if (duplicateSlot !== -1) return failure('DUPLICATE_ID', [...path, 'equipmentSlots', duplicateSlot, 'id']);

  const fields = new Map(definition.fields.map((field, fieldIndex) => [field.id, { field, fieldIndex }]));
  const derived = new Map<string, Derived>();
  let budget = 0;
  for (const { field, fieldIndex } of fields.values()) {
    const fieldPath = [...path, 'fields', fieldIndex];
    if ('min' in field && field.min > field.max) return failure('INVALID_RANGE', [...fieldPath, 'max']);
    if ('options' in field) {
      const duplicateOption = duplicateIndex(field.options);
      if (duplicateOption !== -1) return failure('DUPLICATE_ID', [...fieldPath, 'options', duplicateOption, 'id']);
    }
    if (field.kind !== 'derived') continue;
    derived.set(field.id, field);
    budget += 1 + field.formula.args.length;
    for (const [argIndex, arg] of field.formula.args.entries()) {
      if (!('fieldId' in arg)) continue;
      const argPath = [...fieldPath, 'formula', 'args', argIndex, 'fieldId'];
      const target = fields.get(arg.fieldId);
      if (!target) return failure('UNKNOWN_REFERENCE', argPath);
      if (!isNumeric(target.field)) return failure('INVALID_REFERENCE_TYPE', argPath);
    }
  }

  const visited = new Set<string>();
  const visiting = new Set<string>();
  const order: Derived[] = [];
  function visit(field: Derived): Failure | undefined {
    if (visited.has(field.id)) return;
    if (visiting.has(field.id)) {
      const stack = [...visiting];
      const cycle = [...stack.slice(stack.indexOf(field.id)), field.id];
      return { ok: false, diagnostics: [{
        code: 'CYCLE', path: [...path, 'fields', fields.get(field.id)!.fieldIndex, 'formula'], cycle,
      }] };
    }
    visiting.add(field.id);
    for (const arg of field.formula.args) {
      const dependency = 'fieldId' in arg ? derived.get(arg.fieldId) : undefined;
      if (dependency) {
        const error = visit(dependency);
        if (error) return error;
      }
    }
    visiting.delete(field.id);
    visited.add(field.id);
    order.push(field);
  }
  for (const id of [...derived.keys()].sort()) {
    const error = visit(derived.get(id)!);
    if (error) return error;
  }
  if (budget > characterLimits.evaluationBudget) return failure('BUDGET_EXCEEDED', [...path, 'fields']);
  return success({ definition, order });
}

// Format 1 hashes parsed JSON, sorting object keys ordinally and preserving ordered arrays.
function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']';
  if (value !== null && typeof value === 'object') {
    const object = value as Record<string, unknown>;
    return '{' + Object.keys(object).sort().map((key) =>
      JSON.stringify(key) + ':' + canonicalJson(object[key])).join(',') + '}';
  }
  return JSON.stringify(value);
}

function packagePin(definition: CharacterPackage): Pin {
  const { packageId, version, formatVersion, semanticsVersion } = definition;
  const digest = createHash('sha256').update(canonicalJson(definition)).digest('hex');
  return Object.freeze({ packageId, version, formatVersion, semanticsVersion, digest });
}

function checkPin(actual: Pin, expected: Pin): Failure | undefined {
  for (const key of ['packageId', 'version', 'formatVersion', 'semanticsVersion'] as const) {
    if (actual[key] !== expected[key]) return failure('INVALID_VALUE', ['pin', key]);
  }
  if (actual.digest !== expected.digest) return failure('DIGEST_MISMATCH', ['pin', 'digest']);
}

function inRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;
}

type InputField = Exclude<CharacterField, Derived>;
function validInput(field: InputField, value: unknown): boolean {
  if ('min' in field) return inRange(value, field.min, field.max);
  switch (field.valueType) {
    case 'boolean': return typeof value === 'boolean';
    case 'text': return typeof value === 'string' && value.length <= field.maxLength;
    case 'choice': return field.options.some(({ id }) => id === value);
  }
}

function calculate(op: Derived['formula']['op'], values: readonly number[]): number {
  switch (op) {
    case 'sum': return values.reduce((total, value) => total + value, 0);
    case 'min': return Math.min(...values);
    case 'max': return Math.max(...values);
    case 'subtract': return values[0]! - values[1]!;
  }
}

function evaluate(forms: ReadonlyMap<string, CompiledForm>, pin: Pin, input: unknown): Result<Sheet> {
  const parsed = characterStateSchema.safeParse(input);
  if (!parsed.success) return invalidShape(parsed.error.issues);
  const state = parsed.data;
  const form = forms.get(state.formId);
  if (!form) return failure('UNKNOWN_REFERENCE', ['formId']);

  const inputFields = form.definition.fields.filter((field) => field.kind !== 'derived');
  const inputIds = new Set(inputFields.map(({ id }) => id));
  for (const id of Object.keys(state.values)) {
    if (!inputIds.has(id)) return failure('UNKNOWN_FIELD', ['values', id]);
  }
  const numbers = new Map<string, number>();
  for (const field of inputFields) {
    if (!Object.hasOwn(state.values, field.id)) return failure('MISSING_VALUE', ['values', field.id]);
    const value = state.values[field.id];
    if (!validInput(field, value)) return failure('INVALID_VALUE', ['values', field.id]);
    if (typeof value === 'number') numbers.set(field.id, value);
  }

  const derived: [string, number][] = [];
  for (const { id, min, max, formula } of form.order) {
    const operands = formula.args.map((arg) => 'literal' in arg ? arg.literal : numbers.get(arg.fieldId)!);
    const value = calculate(formula.op, operands);
    if (!inRange(value, min, max)) return failure('DERIVED_OUT_OF_RANGE', ['derived', id]);
    numbers.set(id, value);
    derived.push([id, value]);
  }
  return success({ pin, state, derived: Object.fromEntries(derived) });
}

export function compileCharacterPackage(input: unknown, expectedPin?: unknown) {
  const parsed = characterPackageSchema.safeParse(input);
  if (!parsed.success) return invalidShape(parsed.error.issues);
  const duplicateForm = duplicateIndex(parsed.data.forms);
  if (duplicateForm !== -1) return failure('DUPLICATE_ID', ['forms', duplicateForm, 'id']);
  const forms = new Map<string, CompiledForm>();
  for (const [index, definition] of parsed.data.forms.entries()) {
    const result = compileForm(definition, index);
    if (!result.ok) return result;
    forms.set(definition.id, result.value);
  }

  const pin = packagePin(parsed.data);
  if (expectedPin !== undefined) {
    const expected = characterPackagePinSchema.safeParse(expectedPin);
    if (!expected.success) return invalidShape(expected.error.issues, ['pin']);
    const error = checkPin(pin, expected.data);
    if (error) return error;
  }
  return success(Object.freeze({
    pin,
    evaluate: (state: unknown) => evaluate(forms, pin, state),
    getDefinition: () => structuredClone(parsed.data),
    getForm: (formId: string) => {
      const form = forms.get(formId);
      return form ? structuredClone(form.definition) : undefined;
    },
  }));
}

export function compileCharacterCatalog(entries: readonly { definition: unknown; pin: unknown }[]) {
  const catalog = new Map<string, Extract<ReturnType<typeof compileCharacterPackage>, { ok: true }>['value']>();
  for (const [index, { definition, pin }] of entries.entries()) {
    const parsedPin = characterPackagePinSchema.safeParse(pin);
    if (!parsedPin.success) return invalidShape(parsedPin.error.issues, [index, 'pin']);
    const result = compileCharacterPackage(definition, parsedPin.data);
    if (!result.ok) {
      return { ok: false, diagnostics: result.diagnostics.map((item) => ({
        ...item, path: [index, ...item.path],
      })) } satisfies Failure;
    }
    const key = result.value.pin.packageId + '@' + result.value.pin.version;
    const previous = catalog.get(key);
    if (previous) return failure(previous.pin.digest === result.value.pin.digest ? 'DUPLICATE_ID' : 'VERSION_COLLISION', [index, 'pin']);
    catalog.set(key, result.value);
  }
  const get = (packageId: string, version: string) => catalog.get(packageId + '@' + version);
  return success(Object.freeze({
    get,
    resolvePin: (pin: unknown) => {
      const parsed = characterPackagePinSchema.safeParse(pin);
      if (!parsed.success) return invalidShape(parsed.error.issues, ['pin']);
      const entry = get(parsed.data.packageId, parsed.data.version);
      if (!entry) return failure('UNKNOWN_REFERENCE', ['pin']);
      return checkPin(entry.pin, parsed.data) ?? success(entry);
    },
  }));
}
