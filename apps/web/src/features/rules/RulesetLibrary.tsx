import { rulesetListSchema, rulesetBuiltinsSchema } from '@nri/contracts/rule-http';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { characterPersistenceResponses, type CharacterStarter } from '@nri/contracts/character-persistence';
import { characterPackagePinSchema, type CharacterPackagePin } from '@nri/contracts/characters';
import {
  compileRuleset,
  createRulesetExample,
  ruleLimits,
  type RulesetDefinition,
} from '@nri/contracts/rules';
import { api } from '../../services/api';
import { InstrumentIcon } from '../experience/InstrumentIcon';
import { dndEditionForPackage } from '@nri/contracts/dnd';
import { DndProgressionAtlas } from './DndProgressionAtlas';
import { HomebrewStudio } from './HomebrewStudio';
import {
  coverFor,
  unpackDetails,
  writeRules,
  type RulesetCard,
  type RulesetDetails,
} from './ruleLibraryData';
import { Dialog, Empty, FieldLabel, messageFor, translator, type Language } from './rulesUi';
import './rules.css';

type Props = {
  language: Language;
  onClose: () => void;
  onProject?: (id:string|null)=>void;
  onUseRuleset?: ((pin: CharacterPackagePin) => void) | undefined;
  initialRulesetId?: string | undefined;
};
type Builtin = { pin: CharacterPackagePin; definition: RulesetDefinition };
type Page = { items: RulesetCard[]; nextCursor: string | null };
export function RulesetLibrary({ language, onClose, onUseRuleset, initialRulesetId, onProject }: Props) {
  const t = translator(language);
  const [page, setPage] = useState<Page>({ items: [], nextCursor: null });
  const [builtins, setBuiltins] = useState<Builtin[]>([]),
    [historical, setHistorical] = useState<CharacterStarter[]>([]);
  const [current, setCurrent] = useState<RulesetDetails | null>(null),
    [reload, setReload] = useState(0);
  const [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const [filter, setFilter] = useState<'all' | 'mine' | 'official' | 'archive'>('all'),
    [query, setQuery] = useState('');
  const [creating, setCreating] = useState<{
    packageId: string;
    template: string;
    name: string;
    author: string;
    formName: string;
  } | null>(null);
  const [info, setInfo] = useState<Builtin | CharacterStarter | null>(null);
  const infoEdition = info && dndEditionForPackage(info.pin);
  const file = useRef<HTMLInputElement>(null),
    initialOpened = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const mount = useRef(true);
  useEffect(() => {
    mount.current = true;
    return () => {
      mount.current = false;
    };
  }, []);
  const importing = useRef(false);
  useEffect(() => {
    const abort = new AbortController();
    async function load() {
      setLoading(true);
      setError('');
      try {
        const opts = { signal: abort.signal };
        const [p, b, h] = await Promise.all([
          api<Page>('/api/rulesets', opts),
          api<{ items: Builtin[] }>('/api/rulesets/builtins', opts),
          api<unknown>('/api/character-packages', opts),
        ]);
        if (abort.signal.aborted) return;
        setPage(rulesetListSchema.parse(p));
        setBuiltins(rulesetBuiltinsSchema.parse(b).items);
        setHistorical(
          characterPersistenceResponses.starters.parse(h).items.filter((s) => s.pin.formatVersion === 1)
        );
        if (initialRulesetId && !initialOpened.current) {
          initialOpened.current = true;
          const item = unpackDetails(
            await api<{ ruleset: RulesetDetails }>(
              '/api/rulesets/' + encodeURIComponent(initialRulesetId),
              opts
            )
          );
          if (!abort.signal.aborted) setCurrent(item);
        }
      } catch (e) {
        if (!abort.signal.aborted) setError(messageFor((e as Error).message, t));
      } finally {
        if (!abort.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => abort.abort();
  }, [reload, initialRulesetId]);
  async function act(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (e) {
      if (mount.current) setError(messageFor((e as Error).message, t));
    } finally {
      if (mount.current) setBusy(false);
    }
  }
  function openProject(result:RulesetDetails) {
    setCurrent(result);
    onProject?.(result.id);
  }
  function openNew(template = 'blank') {
    setInfo(null);
    setCreating({
      packageId: 'homebrew.p' + crypto.randomUUID().replaceAll('-', ''),
      template,
      name: '',
      author: '',
      formName: t('Character', 'Персонаж'),
    });
  }
  async function create(event: FormEvent) {
    event.preventDefault();
    if (!creating) return;
    const { template, packageId, name, author } = creating;
    let definition: RulesetDefinition;
    if (template === 'blank') {
      definition = createRulesetExample(packageId, name.trim(), 'blank');
      definition.language = language;
      definition.origin = t('Original system', 'Оригинальная система');
      definition.license = t('Personal use', 'Личное использование');
      definition.forms = [
        {
          id: 'character',
          label: creating.formName.trim(),
          groups: [],
          fields: [
            {
              id: 'ability',
              kind: 'attribute',
              label: t('Ability', 'Способность'),
              min: 0,
              max: 10,
              default: 1,
              read: 'public',
              edit: 'owner',
              useInFormula: true,
            },
          ],
        },
      ];
    } else {
      const source = builtins.find((b) => b.pin.digest === template);
      if (!source) return;
      definition = {
        ...source.definition,
        packageId,
        name: name.trim(),
        origin: source.definition.origin + ' · ' + source.pin.packageId + '@' + source.pin.version,
      };
    }
    definition.author = author.trim();
    definition.version = '1.0.0';
    await act(async () => {
      const result = unpackDetails(
        await writeRules<{ ruleset: RulesetDetails }>('/api/rulesets', 'POST', { definition })
      );
      if (mount.current) {
        setCreating(null);
        openProject(result);
      }
    });
  }
  async function importFile(selected: File) {
    if (importing.current) return;
    importing.current = true;
    await act(async () => {
      if (selected.size > ruleLimits.bytes + 2048) throw Error('FILE_TOO_LARGE');
      let raw: unknown;
      try {
        raw = JSON.parse(await selected.text());
      } catch {
        throw Error('INVALID_FILE');
      }
      if (
        !raw ||
        typeof raw !== 'object' ||
        Object.keys(raw).length !== 2 ||
        !('pin' in raw) ||
        !('definition' in raw)
      )
        throw Error('INVALID_FILE');
      const pin = characterPackagePinSchema.safeParse(raw.pin),
        def = compileRuleset(raw.definition);
      if (!pin.success) {
        setError(
          pin.error.issues
            .map(
              (issue) =>
                ['pin', ...issue.path].join(' › ') +
                ' · ' +
                t(issue.message, 'Проверьте значение и формат поля.')
            )
            .join(' / ')
        );
        return;
      }
      if (!def.ok) {
        setError(def.diagnostics.map((v) => v.path.join(' › ') + ' · ' + v.message).join(' / '));
        return;
      }
      const result = unpackDetails(
        await writeRules<{ ruleset: RulesetDetails }>('/api/rulesets/import', 'POST', {
          pin: pin.data,
          definition: def.value,
        })
      );
      if (mount.current) openProject(result);
    });
    importing.current = false;
    if (file.current) file.current.value = '';
  }
  if (current)
    return (
      <HomebrewStudio
        key={current.id}
        language={language}
        initial={current}
        onDuplicate={openProject}
        onUseRuleset={onUseRuleset}
        onClose={() => {
          setCurrent(null);
          onProject?.(null);
          setReload((n) => n + 1);
          requestAnimationFrame(() => heading.current?.focus());
        }}
      />
    );
  const matches = (name: string) => name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
  const custom = page.items.filter(
    (v) => v.archived === (filter === 'archive') && matches(v.name) && filter !== 'official'
  );
  const originals =
    filter === 'all' || filter === 'official' ? builtins.filter((v) => matches(v.definition.name)) : [];
  const older = filter === 'all' || filter === 'official' ? historical.filter((v) => matches(v.label)) : [];
  return (
    <section className="rules-app rules-library" aria-labelledby="rules-library-title">
      <button className="back-link" type="button" onClick={onClose}>
        ← {t('Campaigns', 'Кампаниям')}
      </button>
      <header className="rules-heading">
        <div>
          <h1 id="rules-library-title" ref={heading} tabIndex={-1}>
            {t('Ruleset Library', 'Библиотека систем')}
          </h1>
        </div>
        <div className="rules-row">
          <input
            ref={file}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(e) => {
              const selected = e.target.files?.[0];
              if (selected) void importFile(selected);
            }}
          />
          <button
            type="button"
            className="button secondary"
            disabled={busy}
            onClick={() => file.current?.click()}
          >
            <InstrumentIcon name="upload" />
            {t('Import package', 'Импорт пакета')}
          </button>
          <button
            type="button"
            className="button primary"
            disabled={loading || busy}
            onClick={() => openNew()}
          >
            <InstrumentIcon name="sheet" />
            {t('New system', 'Новая система')}
          </button>
        </div>
      </header>
      <div className="rules-shelf-tools">
        <nav aria-label={t('Library filters', 'Фильтры библиотеки')}>
          {(
            [
              ['all', t('All systems', 'Все системы')],
              ['mine', t('My systems', 'Мои системы')],
              ['official', t('Built-in', 'Встроенные')],
              ['archive', t('Archive', 'Архив')],
            ] as const
          ).map(([v, label]) => (
            <button type="button" key={v} aria-pressed={filter === v} onClick={() => setFilter(v)}>
              {label}
            </button>
          ))}
        </nav>
        <input
          type="search"
          aria-label={t('Find a system', 'Поиск системы')}
          placeholder={t('Find a system', 'Поиск системы')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      {!creating && error && (
        <div className="rules-error" role="alert">
          {error}{' '}
          <button type="button" className="quiet-button" onClick={() => setReload((n) => n + 1)}>
            {t('Reload library', 'Обновить библиотеку')}
          </button>
        </div>
      )}
      {loading ? (
        <p role="status">{t('Opening the library…', 'Загружаем библиотеку…')}</p>
      ) : (
        <>
          <div className="rules-shelf">
            {custom.map((r) => (
              <article className="rules-book" key={r.id}>
                <button
                  type="button"
                  className="rules-book-cover"
                  disabled={busy}
                  aria-label={r.name}
                  onClick={() =>
                    void act(async () => {
                      const result = unpackDetails(
                        await api<{ ruleset: RulesetDetails }>('/api/rulesets/' + r.id)
                      );
                      if (mount.current) openProject(result);
                    })
                  }
                >
                  <img loading="lazy" src={coverFor(r.packageId)} alt="" />
                  <strong>{r.name}</strong>
                </button>
                <div>
                  <small>
                    {r.archived
                      ? t('Archived', 'В архиве')
                      : r.versions.length
                        ? t('Published', 'Опубликовано')
                        : t('Draft', 'Черновик')}{' '}
                    · {r.language}
                  </small>
                  <p>
                    {r.author} · {r.formCount} {t('forms', 'форм')} · {r.actionCount}{' '}
                    {t('actions', 'действий')}
                  </p>
                  <small>
                    {r.license} ·{' '}
                    {r.validated ? t('Validated', 'Проверено') : t('Needs validation', 'Требует проверки')}
                    {r.versions[0] && ' · v' + r.versions[0].pin.version}
                    {r.importedFrom && ' · ' + t('Imported', 'Импортировано') + ' v' + r.importedFrom.version}
                  </small>
                </div>
              </article>
            ))}
            {originals.map((b) => (
              <article key={b.pin.digest} className="rules-book">
                <button
                  type="button"
                  className="rules-book-cover"
                  aria-label={b.definition.name}
                  onClick={() => setInfo(b)}
                >
                  <img loading="lazy" src={coverFor(b.pin.packageId)} alt="" />
                  <strong>{b.definition.name}</strong>
                </button>
                <div>
                  <small>
                    {t('Built-in', 'Встроенная')} · v{b.pin.version} · {b.definition.language}
                  </small>
                  <p>{b.definition.description}</p>
                </div>
              </article>
            ))}
          </div>
          {older.length > 0 && (
            <section className="rules-classics">
              <h2>{t('Original editions', 'Первые издания')}</h2>
              {older.map((b) => (
                <button
                  className="button secondary"
                  type="button"
                  key={b.pin.digest + '-' + b.form.id}
                  onClick={() => setInfo(b)}
                >
                  <InstrumentIcon name="sheet" />
                  {b.label} · v{b.pin.version}
                </button>
              ))}
            </section>
          )}
          {!custom.length && !originals.length && !older.length && (
            <Empty icon="folder">
              {query
                ? t('No matching systems.', 'По запросу ничего не найдено.')
                : t('There are no systems on this shelf.', 'На этой полке пока нет систем.')}
            </Empty>
          )}
          {page.nextCursor && (
            <button
              type="button"
              className="button secondary"
              disabled={busy}
              onClick={() =>
                void act(async () => {
                  const next = rulesetListSchema.parse(
                    await api<unknown>('/api/rulesets?cursor=' + encodeURIComponent(page.nextCursor!))
                  );
                  setPage({ items: [...page.items, ...next.items], nextCursor: next.nextCursor });
                })
              }
            >
              {t('Load more', 'Загрузить ещё')}
            </button>
          )}
        </>
      )}
      {creating && (
        <Dialog
          title={t('New system', 'Новая система')}
          closeLabel={t('Close', 'Закрыть')}
          onClose={() => {
            if (!busy) setCreating(null);
          }}
        >
          <form onSubmit={create}>
            <FieldLabel label={t('System name', 'Название системы')}>
              <input
                data-initial-focus
                required
                maxLength={80}
                value={creating.name}
                onChange={(e) => setCreating({ ...creating, name: e.target.value })}
              />
            </FieldLabel>
            <FieldLabel label={t('Author', 'Автор')}>
              <input
                required
                maxLength={80}
                value={creating.author}
                onChange={(e) => setCreating({ ...creating, author: e.target.value })}
              />
            </FieldLabel>
            <FieldLabel label={t('Starting point', 'Основа системы')}>
              <select
                value={creating.template}
                onChange={(e) => setCreating({ ...creating, template: e.target.value })}
              >
                <option value="blank">{t('Blank rulebook', 'Чистая книга')}</option>
                {builtins.map((b) => (
                  <option key={b.pin.digest} value={b.pin.digest}>
                    {b.definition.name}
                  </option>
                ))}
              </select>
            </FieldLabel>
            {creating.template === 'blank' && (
              <FieldLabel label={t('First character form', 'Первая форма персонажа')}>
                <input
                  required
                  maxLength={80}
                  value={creating.formName}
                  onChange={(e) => setCreating({ ...creating, formName: e.target.value })}
                />
              </FieldLabel>
            )}
            {error && (
              <p role="alert" className="rules-error">
                {error}
              </p>
            )}
            <div className="rules-row">
              <button
                type="button"
                className="button secondary"
                disabled={busy}
                onClick={() => setCreating(null)}
              >
                {t('Cancel', 'Отмена')}
              </button>
              <button
                type="submit"
                className="button primary"
                disabled={
                  busy ||
                  !creating.name.trim() ||
                  !creating.author.trim() ||
                  (creating.template === 'blank' && !creating.formName.trim())
                }
              >
                {t('Create system', 'Создать систему')}
              </button>
            </div>
          </form>
        </Dialog>
      )}
      {info && (
        <Dialog
          title={'definition' in info ? info.definition.name : info.label}
          closeLabel={t('Close', 'Закрыть')}
          onClose={() => setInfo(null)}
        >
          {'definition' in info ? (
            <>
              <p>{info.definition.description}</p>
              <dl className="rules-book-info">
                {[
                  [t('Author', 'Автор'), info.definition.author],
                  [t('Language', 'Язык'), info.definition.language],
                  [t('License', 'Лицензия'), info.definition.license],
                  [t('Origin', 'Происхождение'), info.definition.origin],
                  [t('Forms', 'Формы'), info.definition.forms.map((f) => f.label).join(', ')],
                  [t('Actions', 'Действия'), info.definition.actions.map((a) => a.label).join(', ')],
                ].map(([key, v]) => (
                  <div key={key}>
                    <dt>{key}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
            </>
          ) : (
            <p>
              {info.form.label} · {info.form.fields.map((f) => f.label).join(', ')}
            </p>
          )}
          {infoEdition && <DndProgressionAtlas key={infoEdition} edition={infoEdition} ru={language === 'ru'} />}
          <p className="rules-id">
            v{info.pin.version} · {info.pin.digest.slice(0, 12)}
          </p>
          <div className="rules-row">
            {'definition' in info && (
              <button type="button" className="button secondary" onClick={() => openNew(info.pin.digest)}>
                {t('Create from template', 'Создать по образцу')}
              </button>
            )}
            {onUseRuleset && (
              <button type="button" className="button primary" onClick={() => onUseRuleset(info.pin)}>
                {t('Use in campaign', 'Использовать в кампании')}
              </button>
            )}
          </div>
        </Dialog>
      )}
    </section>
  );
}
