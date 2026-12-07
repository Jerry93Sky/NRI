const assert = require('node:assert/strict');
const { mkdir, mkdtemp, readFile, writeFile } = require('node:fs/promises');
const { join, resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium, expect } = require(require.resolve('@playwright/test', { paths: ['./apps/web'] }));
const sharp = require(require.resolve('sharp', { paths: ['./apps/server'] }));

const layoutNames = ['A · Классический', 'B · RPG-панель', 'C · Гибридный'];
const variants = ['a', 'b', 'c'];
const layoutTypes = ['classic', 'portrait', 'hybrid'];
const abilities = { str: 'strength', dex: 'dexterity', con: 'constitution', int: 'intelligence', wis: 'wisdom', cha: 'charisma' };
const skills = { 'Анализ': 'investigation', 'Внимательность': 'perception', 'История': 'history', 'Магия': 'arcana', 'Проницательность': 'insight' };
const allSkills = ['acrobatics','animal-handling','arcana','athletics','deception','history','insight','intimidation','investigation','medicine',
  'nature','perception','performance','persuasion','religion','sleight-of-hand','stealth','survival'];
const spells = { bolt: 'fire-bolt', minor: 'minor-illusion', detect: 'detect-magic', feather: 'feather-fall', fog: 'fog-cloud',
  scorch: 'scorching-ray', misty: 'misty-step' };
const button = (dialog, name) => dialog.getByRole('button', { name, exact: true });
const proofName = 'Мира Ясень';

function local(url) {
  const parsed = new URL(url);
  assert(parsed.protocol === 'http:' && parsed.hostname === '127.0.0.1' && parsed.port && !['35443', '35447'].includes(parsed.port),
    'Use a dedicated loopback test endpoint');
  return parsed;
}

async function setViewport(context, page) {
  const session = await context.newCDPSession(page);
  const { windowId } = await session.send('Browser.getWindowForTarget');
  const configure = async () => {
    const { bounds } = await session.send('Browser.getWindowBounds', { windowId });
    const { visualViewport } = await session.send('Page.getLayoutMetrics');
    await session.send('Browser.setWindowBounds', { windowId, bounds: {
      width: bounds.width + 1366 - visualViewport.clientWidth,
      height: bounds.height + 768 - visualViewport.clientHeight,
    } });
  };
  await configure();
  const measure = () => session.send('Page.getLayoutMetrics');
  await expect.poll(async () => {
    const { visualViewport: physical, cssVisualViewport: css } = await measure();
    return [physical.clientWidth, physical.clientHeight, Math.round(100 * physical.clientWidth / css.clientWidth)];
  }).toEqual([1366, 768, 125]);
  return session;
}

async function photograph(session, path) {
  const { data } = await session.send('Page.captureScreenshot', { format: 'webp', quality: 90, fromSurface: true,
    captureBeyondViewport: true, clip: { x: 0, y: 0, width: 1366, height: 768, scale: 1 } });
  await writeFile(path, Buffer.from(data, 'base64'));
}

async function installMira(context) {
  const { DEMO } = await import(pathToFileURL(resolve('prototypes/character-studio-c0/data.js')));
  const portrait = 'data:image/webp;base64,' + (await sharp('prototypes/rebuild-r1/art/mira.webp').resize({ width: 360 }).webp({ quality: 86 }).toBuffer()).toString('base64');
  const spellIds = ids => ids.map(id => spells[id] ?? id);
  await context.route(/\/characters\/[a-f0-9-]+\/sheet$/, async route => {
    if (route.request().method() !== 'GET') return route.abort();
    const response = await route.fetch();
    const view = await response.json();
    const character = view.character;
    const scores = Object.fromEntries(Object.entries(DEMO.scores).map(([id, score]) => [abilities[id], score]));
    const modifiers = Object.entries(scores).map(([id, score]) => [id + '-modifier', Math.floor((score - 10) / 2)]);
    const ranks = allSkills.map(id => [id + '-rank', id === 'investigation' ? 2 : Object.values(skills).includes(id) ? 1 : 0]);
    const profile = { classId: 'wizard', originId: 'high-elf', backgroundId: 'sage', abilityMethod: 'manual', languages: [],
      cantrips: spellIds(DEMO.cantrips), spellbook: spellIds(DEMO.spellbook), preparedSpells: spellIds(DEMO.prepared) };
    character.name = DEMO.name;
    const saves = Object.values(abilities).map(id => [id + '-save-rank', id === 'intelligence' || id === 'wisdom' ? 1 : 0]);
    character.values = { ...character.values, ...scores, ...Object.fromEntries([...ranks, ...saves]), level: DEMO.level,
      'creation-profile': JSON.stringify(profile), 'hit-points': DEMO.hp, 'temporary-hit-points': DEMO.temp, 'hit-dice': DEMO.hitDice,
      'hit-die': 6, 'spell-slots': DEMO.slots[0][1], 'spell-slots-max': DEMO.slots[0][2], 'arcane-recovery': 1, 'arcane-recovery-max': 1 };
    character.derived = { ...character.derived, ...Object.fromEntries(modifiers), 'hit-points-max': DEMO.maxHp,
      'armour-class': 12, initiative: 2, 'proficiency-bonus': 2, 'passive-perception': 13 };
    view.canEditName = false;
    await route.fulfill({ json: view });
  });
  await context.route(/\/characters\/[a-f0-9-]+\/profile$/, async route => {
    if (route.request().method() !== 'GET') return route.abort();
    const response = await route.fetch();
    await route.fulfill({ json: { ...await response.json(), portrait, biography: DEMO.biography } });
  });
  await context.route(/\/characters\/[a-f0-9-]+\/(?:rule-actions(?:\/.*)?|inventory)(?:\?.*)?$/, route =>
    route.request().method() === 'GET' ? route.continue() : route.abort());
  await context.route(/\/characters\/[a-f0-9-]+(?:\/|\?|$)/, route =>
    route.request().method() === 'GET' ? route.fallback() : route.abort());
}

async function main() {
  const [sessionFile, origin, output, phase, prototype] = process.argv.slice(2);
  assert(['before', 'after'].includes(phase), 'Pass before or after after the evidence folder');
  const base = local(origin);
  const source = JSON.parse(await readFile(sessionFile, 'utf8'));
  const target = new URL(source.url);
  assert(/^#campaigns\/[a-f0-9-]+\/table$/.test(target.hash), 'Use a signed-in isolated tabletop test fixture');
  const folder = resolve(output);
  await mkdir(folder, { recursive: true });
  const chrome = await mkdtemp(resolve('.data') + '/character-studio-zoom-');
  await mkdir(join(chrome, 'Default'));
  await writeFile(join(chrome, 'Default', 'Preferences'), JSON.stringify({ partition: { default_zoom_level: { x: Math.log(1.25) / Math.log(1.2) } } }));
  const context = await chromium.launchPersistentContext(chrome, { channel: 'chromium', headless: true, viewport: null, locale: 'ru-RU',
    args: ['--window-size=1366,856'] });
  const metrics = [];
  try {
    await context.addCookies(source.state.cookies);
    const page = context.pages()[0];
    await page.goto(base.origin + '/' + target.hash);
    await expect(page.locator('.live-status')).toHaveText(/Live|На связи/);
    await button(page, 'RU').click();
    const viewport = await setViewport(context, page);
    const open = async () => {
      await button(page, 'Студия персонажей').click();
      const dialog = page.getByRole('dialog', { name: 'Студия персонажей', exact: true });
      try { await expect(dialog.locator('.sheet-rule-actions select').first()).toBeVisible(); }
      catch (error) {
        await photograph(viewport, join(folder, `${phase}-diagnostic.webp`));
        const status = await dialog.getByRole('alert').allTextContents();
        if (status.length) console.log(status.map(line => line.slice(0, 100)).join('\n'));
        throw error;
      }
      return dialog;
    };
    for (const fixture of ['live', 'mira']) {
      if (fixture === 'mira') {
        await installMira(context);
        await page.reload();
        await expect(page.locator('.live-status')).toHaveText('На связи');
      }
      const dialog = await open();
      if (fixture === 'mira') {
        await expect(dialog.getByRole('heading', { name: proofName })).toBeVisible();
        await dialog.evaluate(element => {
          const label = document.createElement('span');
          label.textContent = 'Синтетический лист · 3-й уровень · только визуальная сверка';
          label.style.cssText = 'position:sticky;bottom:0;display:block;padding:4px 8px;background:#281e12;color:#fff4d8;z-index:5';
          element.prepend(label);
        });
      }
      for (let i = 0; i < variants.length; i++) {
        await button(dialog, layoutNames[i]).click();
        const sheet = dialog.locator('.dnd-play-sheet');
        await expect(sheet).toHaveAttribute('data-play-layout', layoutTypes[i]);
        await dialog.evaluate(element => { element.scrollTop = 0; });
        const observation = await sheet.evaluate(element => {
          const top = node => node ? Math.round(node.getBoundingClientRect().top) : null;
          const scroller = element.closest('dialog');
          const bottom = scroller?.getBoundingClientRect().bottom ?? innerHeight;
          const action = element.querySelector('.rules-command > button.button.primary');
          return { sheetTop: top(element), actionTop: top(action), skillsTop: top(element.querySelector('.dnd-play-skills')),
            actionAboveFold: Boolean(action && action.getBoundingClientRect().bottom <= bottom),
            horizontalOverflow: element.scrollWidth - element.clientWidth, scrollHeight: scroller?.scrollHeight,
            scrollClientHeight: scroller?.clientHeight };
        });
        metrics.push({ fixture, layout: layoutTypes[i], ...observation });
        await photograph(viewport, join(folder, `${phase}-${fixture}-${variants[i]}.webp`));
      }
      if (phase === 'after' && fixture === 'live') {
        const actions = dialog.getByRole('combobox', { name: 'Действие', exact: true });
        await expect(actions.locator('option[value="long-rest"]')).toHaveText('Длительный отдых');
        await expect(actions.locator('option[value="wisdom-save"]')).toHaveText('Спасбросок · Мудрость');
        await button(dialog, 'Заклинания').click();
        await expect(dialog.getByRole('region', { name: 'Книга заклинаний', exact: true })).toContainText('Волшебная стрела');
        await photograph(viewport, join(folder, `${phase}-${fixture}-spells.webp`));
        await button(dialog, 'Экипировка').click();
        await expect(dialog.getByRole('region', { name: 'Экипировка персонажа', exact: true })).toContainText('Основная рука');
        await photograph(viewport, join(folder, `${phase}-${fixture}-equipment.webp`));
      }
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
    }
    if (prototype) {
      const prototypeUrl = local(prototype);
      for (const variant of variants) {
        await page.goto(prototypeUrl.origin + '/character-studio-c0/#' + variant);
        await expect(page.getByRole('heading', { name: proofName, exact: true }).first()).toBeVisible();
        await photograph(viewport, join(folder, `reference-c0-${variant}.webp`));
      }
    }
    await writeFile(join(folder, `${phase}-1366-768-125.json`), JSON.stringify({ viewport: [1366, 768], zoom: 125, metrics }, null, 2));
  } finally { await context.close(); }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
