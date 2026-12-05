import { rulesetPublishedSchema } from '@nri/contracts/rule-http';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  compileRuleset,
  defaultRuleValues,
  evaluateRuleFields,
  projectRuleForm,
  type RuleDiagnostic,
  type RulesetDefinition,
} from '@nri/contracts/rules';
import type { CharacterPackagePin } from '@nri/contracts/characters';
import { api } from '../../services/api';
import { InstrumentIcon } from '../experience/InstrumentIcon';
import { SheetGroups } from '../characters/CharacterFields';
import { english, russian } from '../characters/characterCopy';
import { ActionEditor, StatesEditor } from './ActionEditor';
import { FormEditor, LayoutEditor } from './FormEditor';
import { ItemPolicyEditor } from './ItemPolicyEditor';
import { RulesSandbox } from './RulesSandbox';
import { coverFor, exportVersion, unpackDetails, writeRules, type RulesetDetails } from './ruleLibraryData';
import { Dialog, FieldLabel, messageFor, translator, type Language, type T } from './rulesUi';

const sections = [
  ['overview', 'sheet', 'Overview', 'Обзор'],
  ['fields', 'token', 'Forms & fields', 'Формы и поля'],
  ['actions', 'dice', 'Actions', 'Действия'],
  ['states', 'flag', 'States', 'Состояния'],
  ['layout', 'layout', 'Sheet layout', 'Компоновка листа'],
  ['items', 'archive', 'Item rules', 'Правила предметов'],
  ['sandbox', 'compass', 'Sandbox', 'Песочница'],
  ['versions', 'archive', 'Versions', 'Версии'],
] as const;
type Section = (typeof sections)[number][0];
type Props = {
  initial: RulesetDetails;
  language: Language;
  onClose: () => void;
  onDuplicate: (project: RulesetDetails) => void;
  onUseRuleset?: ((pin: CharacterPackagePin) => void) | undefined;
};

const reasons: Record<string, string> = {
  INVALID_SHAPE: 'Проверьте тип, длину и формат значения.',
  DUPLICATE_ID: 'Идентификаторы должны быть уникальны.',
  INVALID_RANGE: 'Проверьте диапазон поля.',
  INVALID_DEFAULT: 'Начальное значение выходит за ограничения поля.',
  UNKNOWN_REFERENCE: 'Ссылка указывает на отсутствующий элемент.',
  INVALID_REFERENCE: 'Выберите совместимую ссылку.',
  INVALID_REFERENCE_TYPE: 'Тип значения не подходит для операции.',
  PRIVATE_DEPENDENCY: 'Открытый результат раскрывал бы закрытые данные.',
  INVALID_TYPE: 'Тип выражения не соответствует операции.',
  TYPE_MISMATCH: 'Тип значения не соответствует операции. Проверьте вложенные блоки.',
  INVALID_ARITY: 'Проверьте количество операндов для этой операции.',
  FIELD_RESTRICTED: 'Разрешите использование выбранного поля в формулах или замените ссылку.',
  INVALID_CONTEXT: 'Этот блок недоступен на выбранном этапе действия.',
  INVALID_DICE: 'Проверьте число кубиков, грани и порог переброса.',
  INVALID_EFFECT: 'Выберите совместимое поле для этого эффекта.',
  CYCLE: 'Поля образуют цикл вычислений.',
  INVALID_POLICY: 'Для редактирования нужен доступ к чтению.',
  INVALID_COST: 'Выберите отдельный доступный ресурс для каждой стоимости.',
  BUDGET_EXCEEDED: 'Превышен бюджет вычисления.',
  OUTCOME_ORDER: 'Последний исход должен быть безусловным.',
};
export function Diagnostics({ diagnostics, t }: { diagnostics: RuleDiagnostic[]; t: T }) {
  return (
    <ul className="rules-diagnostics">
      {diagnostics.slice(0, 12).map((d, i) => (
        <li key={i}>
          <strong>{d.path.join(' › ') || t('System', 'Система')}</strong>
          <span>{t(d.message, reasons[d.code] ?? d.message)}</span>
        </li>
      ))}
    </ul>
  );
}

export function HomebrewStudio({ initial, language, onClose, onUseRuleset, onDuplicate }: Props) {
  const t = translator(language);
  const [record, setRecord] = useState(initial),
    [def, setDef] = useState(initial.definition);
  const [section, setSection] = useState<Section>('overview'),
    [formId, setFormId] = useState(def.forms[0]!.id);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  const [compact, setCompact] = useState(false),
    [preview, setPreview] = useState(false);
  const [confirm, setConfirm] = useState<'leave' | 'reload' | 'archive' | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const form = def.forms.find((f) => f.id === formId) ?? def.forms[0]!;
  const dirty = def !== record.definition;
  const compiled = useMemo(() => compileRuleset(def), [def]);
  const shipped = record.versions.some((v) => v.pin.version === def.version);
  function change(next: RulesetDefinition) {
    setDef(next);
    setNotice('');
    setError('');
  }
  const edits = {
    def,
    onChange: change,
    form,
    onForm: (next: typeof form) =>
      change({ ...def, forms: def.forms.map((f) => (f.id === next.id ? next : f)) }),
    t,
  };
  const pathname = '/api/rulesets/' + encodeURIComponent(record.id);
  function accept(newRecord: RulesetDetails) {
    setRecord(newRecord);
    setDef(newRecord.definition);
  }
  function tab(next: Section) {
    setSection(next);
    setNotice('');
    setError('');
  }
  useEffect(() => {
    const heading = titleRef.current;
    heading?.focus({ preventScroll: true });
  }, [section]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  async function act(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await work();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    if (!dirty) return record;
    const result = unpackDetails(
      await writeRules<{ ruleset: RulesetDetails }>(pathname, 'PATCH', {
        expectedRevision: record.revision,
        definition: def,
      })
    );
    accept(result);
    return result;
  }
  function publish() {
    void act(async () => {
      const saved = await save();
      const response = rulesetPublishedSchema.parse(
        await writeRules<unknown>(pathname + '/publish', 'POST', { expectedRevision: saved.revision })
      );
      accept(unpackDetails(response));
      setNotice(t('Version published', 'Версия опубликована') + ' · ' + response.pin.version);
    });
  }
  function nextVersion() {
    const [major, minor, patch] = def.version.split('.').map(Number);
    let next = (patch ?? 0) + 1;
    while (record.versions.some((v) => v.pin.version === major + '.' + minor + '.' + next)) next++;
    change({ ...def, version: major + '.' + minor + '.' + next });
    tab('overview');
  }
  const previewForm = useMemo(() => projectRuleForm(form, 'manager'), [form]);
  const values = useMemo(() => defaultRuleValues(form), [form]);
  const evaluated = useMemo(
    () => (compiled.ok ? evaluateRuleFields(def, form.id, values) : null),
    [compiled, def, form, values]
  );
  const diag = compiled.ok ? [] : compiled.diagnostics;
  return (
    <section className="rules-app rules-studio" aria-labelledby="rules-studio-title">
      <div className="rules-breadcrumb">
        <button
          type="button"
          className="back-link"
          disabled={busy}
          onClick={() => (dirty ? setConfirm('leave') : onClose())}
        >
          ← {t('Ruleset Library', 'Библиотека систем')}
        </button>
        <span> / </span>
        <span>{t('Homebrew Studio', 'Мастерская правил')}</span>
      </div>
      <header className="rules-heading">
        <div>
          <p>{t('Homebrew Studio', 'Мастерская правил')}</p>
          <h1 data-workspace-id={record.id} data-workspace-title data-workspace-dirty={dirty} id="rules-studio-title">{def.name || t('Untitled system', 'Без названия')}</h1>
        </div>
        <div className="rules-row">
          <span className="rules-version">v{def.version}</span>
          <button
            className="button secondary"
            type="button"
            disabled={busy || record.archived || !dirty}
            onClick={() =>
              void act(async () => {
                await save();
                setNotice(t('Draft saved', 'Черновик сохранён'));
              })
            }
          >
            {t('Save draft', 'Сохранить черновик')}
          </button>
        </div>
      </header>
      {error && (
        <div className="rules-error" role="alert">
          {messageFor(error, t)}{' '}
          <button type="button" className="quiet-button" onClick={() => setConfirm('reload')}>
            {t('Reload saved draft', 'Загрузить сохранённый черновик')}
          </button>
        </div>
      )}
      {notice && (
        <p role="status" className="rules-notice">
          {notice}
        </p>
      )}
      {record.archived && <p role="status">{t('Archived system', 'Система в архиве')}</p>}
      <div className="rules-workbench">
        <nav aria-label={t('Studio sections', 'Разделы мастерской')} className="rules-nav">
          {sections.map(([key, icon, en, ru]) => (
            <button
              type="button"
              key={key}
              aria-current={section === key ? 'page' : undefined}
              onClick={() => tab(key)}
            >
              <InstrumentIcon name={icon} />
              {t(en, ru)}
            </button>
          ))}
        </nav>
        <article className="rules-desk">
          <div className="rules-section-heading">
            <h2 tabIndex={-1} ref={titleRef}>
              {t(sections.find((s) => s[0] === section)![2], sections.find((s) => s[0] === section)![3])}
            </h2>
            {section !== 'overview' &&
              section !== 'versions' &&
              section !== 'states' &&
              section !== 'fields' && (
                <FieldLabel label={t('Character form', 'Форма персонажа')}>
                  <select value={form.id} onChange={(e) => setFormId(e.target.value)}>
                    {def.forms.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </FieldLabel>
              )}
          </div>
          <fieldset
            className="rules-editor-body"
            disabled={busy || (record.archived && section !== 'versions')}
          >
            {section === 'overview' && (
              <>
                <FieldLabel label={t('System name', 'Название системы')}>
                  <input
                    maxLength={80}
                    value={def.name}
                    onChange={(e) => change({ ...def, name: e.target.value })}
                  />
                </FieldLabel>
                <FieldLabel label={t('Description', 'Описание')}>
                  <textarea
                    rows={3}
                    maxLength={512}
                    value={def.description}
                    onChange={(e) => change({ ...def, description: e.target.value })}
                  />
                </FieldLabel>
                <div className="rules-inputs">
                  <FieldLabel label={t('Author', 'Автор')}>
                    <input
                      maxLength={80}
                      value={def.author}
                      onChange={(e) => change({ ...def, author: e.target.value })}
                    />
                  </FieldLabel>
                  <FieldLabel label={t('Language', 'Язык')}>
                    <input
                      maxLength={16}
                      value={def.language}
                      onChange={(e) => change({ ...def, language: e.target.value })}
                    />
                  </FieldLabel>
                </div>
                <FieldLabel label={t('Origin', 'Происхождение')}>
                  <input
                    maxLength={256}
                    value={def.origin}
                    onChange={(e) => change({ ...def, origin: e.target.value })}
                  />
                </FieldLabel>
                <FieldLabel label={t('License or terms', 'Лицензия или условия использования')}>
                  <input
                    maxLength={256}
                    value={def.license}
                    onChange={(e) => change({ ...def, license: e.target.value })}
                  />
                </FieldLabel>
              </>
            )}
            {section === 'fields' && <FormEditor {...edits} formId={form.id} setFormId={setFormId} />}
            {section === 'actions' && <ActionEditor key={form.id} {...edits} />}
            {section === 'states' && <StatesEditor {...edits} />}
            {section === 'items' && <ItemPolicyEditor def={def} onChange={change} t={t}/>}
            {section === 'layout' && (
              <>
                <LayoutEditor {...edits} />
                <button type="button" className="button secondary" onClick={() => setPreview(true)}>
                  {t('Preview sheet', 'Предпросмотр листа')}
                </button>
              </>
            )}
            {section === 'sandbox' &&
              (compiled.ok ? (
                <RulesSandbox key={form.id} def={def} form={form} t={t} />
              ) : (
                <Diagnostics diagnostics={diag} t={t} />
              ))}
            {section === 'versions' && (
              <>
                <FieldLabel label={t('Version number', 'Номер версии')}>
                  <input
                    value={def.version}
                    disabled={record.archived}
                    maxLength={32}
                    onChange={(e) => change({ ...def, version: e.target.value })}
                  />
                </FieldLabel>
                <p>
                  {t(
                    'Published versions stay pinned to the campaigns that use them.',
                    'Опубликованные версии остаются закреплёнными в использующих их кампаниях.'
                  )}
                </p>
                <div className="rules-row">
                  <button
                    type="button"
                    className="button primary"
                    disabled={!compiled.ok || shipped || record.archived}
                    onClick={publish}
                  >
                    {t('Publish version', 'Опубликовать версию')}
                  </button>
                  {record.versions.length > 0 && (
                    <button
                      className="button secondary"
                      type="button"
                      disabled={record.archived}
                      onClick={nextVersion}
                    >
                      {t('New version', 'Новая версия')}
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  className="button secondary"
                  disabled={dirty}
                  onClick={() =>
                    void act(async () => {
                      const suffix = t(' (copy)', ' (копия)');
                      const definition = {
                        ...def,
                        packageId: 'homebrew.p' + crypto.randomUUID().replaceAll('-', ''),
                        version: '1.0.0',
                        name: def.name.slice(0, 80 - suffix.length) + suffix,
                        origin: (def.packageId + '@' + def.version + ' · ' + def.origin).slice(0, 256),
                      };
                      onDuplicate(
                        unpackDetails(
                          await writeRules<{ ruleset: RulesetDetails }>('/api/rulesets', 'POST', {
                            definition,
                          })
                        )
                      );
                    })
                  }
                >
                  {t('Duplicate system', 'Дублировать систему')}
                </button>
                <h3>{t('Published versions', 'Опубликованные версии')}</h3>
                {!record.versions.length && (
                  <p className="muted">
                    {t(
                      'Your first version will appear here after publication.',
                      'Здесь появится первая опубликованная версия.'
                    )}
                  </p>
                )}
                {record.versions.map((v) => (
                  <div className="rules-version-entry" key={v.pin.digest}>
                    <strong>v{v.pin.version}</strong>
                    <small>
                      {new Date(v.publishedAt).toLocaleDateString(language)} · {v.pin.digest.slice(0, 12)}
                    </small>
                    <button
                      type="button"
                      className="quiet-button"
                      onClick={() => void act(() => exportVersion(record.id, v.pin.version))}
                    >
                      {t('Export', 'Экспорт')}
                    </button>
                    {onUseRuleset && !record.archived && (
                      <button
                        className="button secondary"
                        type="button"
                        disabled={dirty}
                        onClick={() => onUseRuleset(v.pin)}
                      >
                        {t('Use in campaign', 'Использовать в кампании')}
                      </button>
                    )}
                  </div>
                ))}
                <button
                  type="button"
                  className="quiet-button"
                  disabled={dirty}
                  onClick={() => setConfirm('archive')}
                >
                  {record.archived
                    ? t('Restore system', 'Восстановить систему')
                    : t('Archive system', 'Архивировать систему')}
                </button>
              </>
            )}
          </fieldset>
        </article>
        <aside className="rules-inspector">
          <div
            className="rules-inspector-art"
            style={{ backgroundImage: 'url(' + coverFor(def.packageId) + ')' }}
          />
          <div className="rules-inspector-body">
            <h3>{t('Definition check', 'Проверка правил')}</h3>
            <div role="status" className={compiled.ok ? 'rules-valid' : 'rules-error'}>
              {compiled.ok
                ? t('Ready to test', 'Готово к проверке')
                : t('Needs attention', 'Требуются исправления')}
            </div>
            {diag.length > 0 && <Diagnostics t={t} diagnostics={diag} />}
            <dl>
              <div>
                <dt>{t('Forms', 'Формы')}</dt>
                <dd>{def.forms.length}</dd>
              </div>
              <div>
                <dt>{t('Fields', 'Поля')}</dt>
                <dd>{def.forms.reduce((sum, f) => sum + f.fields.length, 0)}</dd>
              </div>
              <div>
                <dt>{t('Actions', 'Действия')}</dt>
                <dd>{def.actions.length}</dd>
              </div>
            </dl>
            <button type="button" className="quiet-button" onClick={() => setPreview(true)}>
              {t('View character sheet', 'Посмотреть лист персонажа')}
            </button>
            <small>
              {dirty
                ? t('Unsaved changes', 'Есть несохранённые изменения')
                : t('Saved draft', 'Черновик сохранён')}{' '}
              · r{record.revision}
            </small>
          </div>
        </aside>
      </div>
      {preview && (
        <Dialog
          title={form.label}
          closeLabel={t('Close preview', 'Закрыть предпросмотр')}
          onClose={() => setPreview(false)}
        >
          <label className="rules-check">
            <input type="checkbox" checked={compact} onChange={(e) => setCompact(e.target.checked)} />
            {t('Compact view', 'Компактный вид')}
          </label>
          <div className="character-studio-sheet rules-sheet-preview">
            <fieldset disabled>
              <SheetGroups
                form={previewForm}
                values={values}
                derived={evaluated?.ok ? evaluated.value : {}}
                compact={compact}
                copy={language === 'en' ? english : russian}
              />
            </fieldset>
          </div>
        </Dialog>
      )}
      {confirm && (
        <Dialog
          title={
            confirm === 'archive'
              ? record.archived
                ? t('Restore system?', 'Восстановить систему?')
                : t('Archive this system?', 'Архивировать систему?')
              : t('Discard unsaved changes?', 'Отменить несохранённые изменения?')
          }
          closeLabel={t('Close', 'Закрыть')}
          onClose={() => setConfirm(null)}
        >
          <div className="rules-row">
            <button className="button secondary" type="button" onClick={() => setConfirm(null)}>
              {t('Cancel', 'Отмена')}
            </button>
            <button
              type="button"
              className="button primary"
              onClick={() => {
                const choice = confirm;
                setConfirm(null);
                if (choice === 'leave') onClose();
                if (choice === 'reload')
                  void act(async () =>
                    accept(unpackDetails(await api<{ ruleset: RulesetDetails }>(pathname)))
                  );
                if (choice === 'archive')
                  void act(async () =>
                    accept(
                      unpackDetails(
                        await writeRules<{ ruleset: RulesetDetails }>(pathname, 'PATCH', {
                          expectedRevision: record.revision,
                          archived: !record.archived,
                        })
                      )
                    )
                  );
              }}
            >
              {t('Confirm', 'Подтвердить')}
            </button>
          </div>
        </Dialog>
      )}
    </section>
  );
}
