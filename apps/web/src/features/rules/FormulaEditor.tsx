import type { RuleExpr, RuleField, RuleOp, RulesetDefinition } from '@nri/contracts/rules';
import { FieldLabel, OrderButtons, reorder, type T } from './rulesUi';

const names = {
  literal: ['Number', 'Число'],
  boolean: ['Boolean', 'Логическое значение'],
  field: ['Sheet field', 'Поле листа'],
  dice: ['Roll dice', 'Бросок кубиков'],
  state: ['Has state', 'Наличие состояния'],
  difficulty: ['Difficulty', 'Сложность'],
  target: ['Target parameter', 'Параметр цели'],
  score: ['Check result', 'Результат проверки'],
  add: ['Add', 'Сложение'],
  sub: ['Subtract', 'Вычитание'],
  mul: ['Multiply', 'Умножение'],
  div: ['Divide', 'Деление'],
  min: ['Minimum', 'Минимум'],
  max: ['Maximum', 'Максимум'],
  clamp: ['Clamp', 'Ограничение диапазона'],
  round: ['Round', 'Округление'],
  abs: ['Absolute value', 'Модуль'],
  eq: ['Equal', 'Равно'],
  ne: ['Not equal', 'Не равно'],
  gt: ['Greater than', 'Больше'],
  lt: ['Less than', 'Меньше'],
  gte: ['At least', 'Не меньше'],
  lte: ['At most', 'Не больше'],
  and: ['All true', 'Все условия'],
  or: ['Any true', 'Любое условие'],
  not: ['Negate', 'Отрицание'],
  if: ['If / then / else', 'Если / то / иначе'],
} satisfies Record<RuleExpr['op'] | 'boolean', [string, string]>;
type Kind = keyof typeof names;
export function operationLabel(op: string, t: T) {
  return Object.hasOwn(names, op) ? t(...names[op as Kind]) : op;
}
const arithmetic: Partial<Record<RuleOp, string>> = {
  add: '+',
  sub: '−',
  mul: '×',
  div: '÷',
  eq: '=',
  ne: '≠',
  gt: '>',
  lt: '<',
  gte: '≥',
  lte: '≤',
  and: '∧',
  or: '∨',
};
const variadic = new Set<RuleOp>(['add', 'mul', 'min', 'max', 'and', 'or']);
type States = RulesetDefinition['states'];
type Scope = 'derived' | 'condition' | 'check' | 'outcome' | 'effect';

export function expressionText(expr: RuleExpr, fields: RuleField[], states: States, t: T): string {
  if (expr.op === 'literal')
    return typeof expr.value === 'boolean'
      ? expr.value
        ? t('True', 'Да')
        : t('False', 'Нет')
      : String(expr.value);
  if (expr.op === 'field') return fields.find((f) => f.id === expr.fieldId)?.label ?? expr.fieldId;
  if (expr.op === 'state') return states.find((s) => s.id === expr.stateId)?.label ?? expr.stateId;
  if (expr.op === 'dice')
    return [
      String(expr.count) + 'd' + expr.sides,
      expr.rerollBelow !== undefined && t('reroll below ', 'переброс ниже ') + expr.rerollBelow,
      expr.keep &&
        (expr.keep === 'highest' ? t('keep highest ', 'лучшие ') : t('keep lowest ', 'худшие ')) +
          expr.keepCount,
      expr.successAt !== undefined && t('count ≥ ', 'успехи ≥ ') + expr.successAt,
    ]
      .filter(Boolean)
      .join(' · ');
  if (!('args' in expr)) return t(...names[expr.op]);
  const args = expr.args.map((a) => expressionText(a, fields, states, t));
  const symbol = arithmetic[expr.op];
  return symbol
    ? '(' + args.join(' ' + symbol + ' ') + ')'
    : t(...names[expr.op]) + '(' + args.join(', ') + ')';
}

function seed(kind: Kind, fields: RuleField[], states: States): RuleExpr {
  const num: RuleExpr = { op: 'literal', value: 1 };
  const bool: RuleExpr = { op: 'literal', value: true };
  switch (kind) {
    case 'literal':
      return num;
    case 'boolean':
      return bool;
    case 'field':
      return { op: 'field', fieldId: fields[0]?.id ?? '' };
    case 'state':
      return { op: 'state', stateId: states[0]?.id ?? '' };
    case 'difficulty':
    case 'score':
    case 'target':
      return { op: kind };
    case 'dice':
      return { op: 'dice', count: 1, sides: 20 };
    case 'if':
      return { op: kind, args: [bool, num, num] };
    case 'clamp':
      return { op: kind, args: [num, { op: 'literal', value: 0 }, { op: 'literal', value: 10 }] };
    case 'abs':
    case 'round':
      return { op: kind, args: [num] };
    case 'and':
    case 'or':
      return { op: kind, args: [bool, bool] };
    case 'not':
      return { op: kind, args: [bool] };
    default:
      return { op: kind, args: [num, num] };
  }
}

type Props = {
  expr: RuleExpr;
  set: (expr: RuleExpr) => void;
  fields: RuleField[];
  states: States;
  t: T;
  scope: Scope;
  label: string;
  hasTarget?: boolean;
};
export function FormulaEditor(props: Props) {
  return (
    <fieldset className="rules-formula">
      <legend>{props.label}</legend>
      <output className="rules-expression">
        {expressionText(props.expr, props.fields, props.states, props.t)}
      </output>
      <Block {...props} depth={0} />
    </fieldset>
  );
}

function Block({
  expr,
  set,
  fields,
  states,
  t,
  scope,
  label,
  depth,
  hasTarget = false,
}: Props & { depth: number }) {
  const refs = fields.filter((f) => f.useInFormula);
  const selected: Kind = expr.op === 'literal' && typeof expr.value === 'boolean' ? 'boolean' : expr.op;
  const inputOptions = (Object.keys(names) as Kind[]).filter((op) => {
    if (op === selected) return true;
    if (
      depth >= 11 &&
      !['field', 'literal', 'boolean', 'state', 'score', 'target', 'difficulty', 'dice'].includes(op)
    )
      return false;
    if (op === 'field') return refs.length > 0;
    if (op === 'state') return states.length > 0 && scope !== 'derived';
    if (op === 'score') return scope === 'outcome' || scope === 'effect';
    if (op === 'dice') return scope === 'check';
    if (op === 'target') return scope !== 'derived' && hasTarget;
    if (op === 'difficulty') return scope !== 'derived';
    return true;
  });
  return (
    <div className="rules-block">
      <select
        aria-label={label + ' · ' + t('block', 'блок')}
        value={selected}
        onChange={(e) => set(seed(e.target.value as Kind, refs, states))}
      >
        {inputOptions.map((op) => (
          <option key={op} value={op}>
            {t(...names[op])}
          </option>
        ))}
      </select>
      {expr.op === 'literal' &&
        (typeof expr.value === 'boolean' ? (
          <select
            aria-label={label + ' · ' + t('value', 'значение')}
            value={String(expr.value)}
            onChange={(e) => set({ op: 'literal', value: e.target.value === 'true' })}
          >
            <option value="true">{t('True', 'Да')}</option>
            <option value="false">{t('False', 'Нет')}</option>
          </select>
        ) : (
          <input
            type="number"
            aria-label={label + ' · ' + t('value', 'значение')}
            value={expr.value}
            onChange={(e) => set({ op: 'literal', value: Number(e.target.value) })}
          />
        ))}
      {expr.op === 'field' && (
        <select
          aria-label={t('Field reference', 'Ссылка на поле')}
          value={expr.fieldId}
          onChange={(e) => set({ op: 'field', fieldId: e.target.value })}
        >
          {refs.map((f) => (
            <option key={f.id} value={f.id}>
              {f.label}
            </option>
          ))}
        </select>
      )}
      {expr.op === 'state' && (
        <select
          aria-label={t('State reference', 'Ссылка на состояние')}
          value={expr.stateId}
          onChange={(e) => set({ op: 'state', stateId: e.target.value })}
        >
          {states.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
      )}
      {expr.op === 'dice' && (
        <div className="rules-inputs">
          <FieldLabel label={t('Dice', 'Кубики')}>
            <input
              type="number"
              min={1}
              max={32}
              value={expr.count}
              onChange={(e) => set({ ...expr, count: Number(e.target.value) })}
            />
          </FieldLabel>
          <FieldLabel label={t('Sides', 'Грани')}>
            <input
              type="number"
              min={2}
              max={1000}
              value={expr.sides}
              onChange={(e) => set({ ...expr, sides: Number(e.target.value) })}
            />
          </FieldLabel>
          <FieldLabel label={t('Keep', 'Оставить')}>
            <select
              value={expr.keep ?? ''}
              onChange={(e) => {
                const { keep, keepCount, ...rest } = expr;
                set(
                  e.target.value
                    ? { ...rest, keep: e.target.value as 'highest' | 'lowest', keepCount: 1 }
                    : rest
                );
              }}
            >
              <option value="">{t('All dice', 'Все кубики')}</option>
              <option value="highest">{t('Highest', 'Лучшие')}</option>
              <option value="lowest">{t('Lowest', 'Худшие')}</option>
            </select>
          </FieldLabel>
          {expr.keep && (
            <FieldLabel label={t('Dice kept', 'Количество оставленных')}>
              <input
                type="number"
                min={1}
                max={expr.count}
                value={expr.keepCount ?? 1}
                onChange={(e) => set({ ...expr, keepCount: Number(e.target.value) })}
              />
            </FieldLabel>
          )}
          {(['rerollBelow', 'successAt'] as const).map((key) => (
            <FieldLabel
              key={key}
              label={
                key === 'rerollBelow'
                  ? t('Reroll below', 'Переброс ниже')
                  : t('Success threshold', 'Порог успеха')
              }
            >
              <input
                type="number"
                min={1}
                max={expr.sides}
                placeholder="—"
                value={expr[key] ?? ''}
                onChange={(e) => {
                  const next = { ...expr };
                  if (e.target.value) next[key] = Number(e.target.value);
                  else delete next[key];
                  set(next);
                }}
              />
            </FieldLabel>
          ))}
        </div>
      )}
      {'args' in expr && (
        <div className="rules-operands">
          {expr.args.map((child, i) => {
            const arg =
              expr.op === 'if'
                ? [t('If', 'Если'), t('Then', 'Тогда'), t('Else', 'Иначе')][i]!
                : t('Operand ', 'Аргумент ') + (i + 1);
            return (
              <div className="rules-operand" key={i}>
                <header>
                  <span>{arg}</span>
                  <OrderButtons
                    t={t}
                    label={arg}
                    index={i}
                    length={expr.args.length}
                    move={(d) => set({ ...expr, args: reorder(expr.args, i, d) })}
                  />
                  {variadic.has(expr.op) && expr.args.length > 2 && (
                    <button
                      type="button"
                      className="quiet-button"
                      aria-label={t('Remove operand ', 'Убрать аргумент ') + (i + 1)}
                      onClick={() => set({ ...expr, args: expr.args.filter((_, idx) => idx !== i) })}
                    >
                      ×
                    </button>
                  )}
                </header>
                <Block
                  expr={child}
                  depth={depth + 1}
                  set={(value) => set({ ...expr, args: expr.args.map((a, idx) => (idx === i ? value : a)) })}
                  fields={fields}
                  states={states}
                  t={t}
                  scope={scope}
                  hasTarget={hasTarget}
                  label={arg}
                />
              </div>
            );
          })}
          {variadic.has(expr.op) && expr.args.length < 8 && (
            <button
              type="button"
              className="quiet-button"
              onClick={() =>
                set({
                  ...expr,
                  args: [
                    ...expr.args,
                    seed(expr.op === 'or' || expr.op === 'and' ? 'boolean' : 'literal', refs, states),
                  ],
                })
              }
            >
              {t('Add operand', 'Добавить аргумент')}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
