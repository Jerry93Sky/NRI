const { chromium, expect } = require(require.resolve('@playwright/test', { paths: ['./apps/web'] }));
const { mkdir, readFile, writeFile } = require('node:fs/promises');
const { join } = require('node:path');

const url = process.env.EVERDOOR_C0_REVIEW_URL || 'http://127.0.0.1:4190/character-studio-c0/';
const out = process.env.EVERDOOR_C0_EVIDENCE || '.data/character-studio-c0';
const portrait = 'prototypes/rebuild-r1/art/mira.webp';
const desktop = { width: 1366, height: 768 };
const measures = [];
const byName = (page, name) => page.getByRole('button', { name, exact: true }).first();
const action = (page, name) => byName(page, name).click();

async function shot(page, name) {
  await page.evaluate(async () => { await Promise.all([...document.images].map(image => image.decode())); });
  if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) {
    throw new Error(`Horizontal overflow at ${name}`);
  }
  await page.screenshot({ path: join(out, `${name}.png`), animations: 'disabled', fullPage: true });
}

async function imageDrop(page) {
  const picture = await readFile(portrait);
  const image = picture.toString('base64');
  await page.locator('[data-image-drop="portrait"]').evaluate((target, bytes) => {
    const dataTransfer = new DataTransfer();
    const raw = Uint8Array.from(atob(bytes), char => char.charCodeAt(0));
    dataTransfer.items.add(new File([raw], 'portrait.webp', { type: 'image/webp' }));
    target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer }));
    target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer }));
  }, image);
}

async function chooseFields(page, field, values) {
  for (const value of values) await page.locator(`input[name="${field}"][value="${value}"]`).check();
}

async function walkBuilder(browser, edition) {
  const page = await browser.newPage({ viewport: desktop, reducedMotion: 'reduce' });
  page.setDefaultTimeout(7500);
  const problems = [];
  page.on('pageerror', error => problems.push(error.message));
  const start = performance.now();
  await page.goto(url + '#c');
  await action(page, 'Создать персонажа');
  await action(page, 'Далее');
  await expect(page.getByRole('alert')).toHaveText('Выберите редакцию.');
  await page.locator(`[data-field="edition"][data-value="${edition}"]`).click();
  await action(page, 'Далее');
  await action(page, 'Далее');
  await expect(page.getByRole('alert')).toHaveText('Введите имя героя.');
  await page.getByLabel('Имя персонажа').fill('Лисса Дождь');
  if (edition === '2014') await page.locator('#portrait-file').setInputFiles(portrait);
  else await imageDrop(page);
  const modal = page.getByRole('dialog');
  await expect(modal).toBeVisible();
  const initial = await page.locator('#crop-preview').getAttribute('src');
  await page.locator('#crop-zoom').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#crop-preview')).not.toHaveAttribute('src', initial);
  await action(page, 'Применить обрезку');
  await action(page, 'Убрать портрет');
  await expect(page.locator('#step-content .builder-portrait')).toHaveClass(/image-empty/);
  await action(page, 'Использовать портрет Миры');
  await action(page, 'Сделать токен из портрета');
  await action(page, 'Применить обрезку');
  await expect(page.locator('[alt="Предпросмотр токена"]')).toHaveAttribute('src', /^data:image\/webp/);
  await page.locator('#token-file').setInputFiles(portrait);
  await action(page, 'Применить обрезку');
  await shot(page, `builder-${edition}-portrait`);
  await action(page, 'Сохранить черновик');
  await expect(page.getByRole('status')).toContainText('Черновик сохранён');
  await page.reload();
  await action(page, 'Создать персонажа');
  await action(page, 'Продолжить черновик');
  await expect(page.getByLabel('Имя персонажа')).toHaveValue('Лисса Дождь');
  await action(page, 'Далее');

  if (edition === '2014') {
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Происхождение');
    await page.locator('[data-field="origin"][data-value="elf"]').click();
    await action(page, 'Далее');
    await page.locator('[data-field="classId"][data-value="wizard"]').click();
    await action(page, 'Далее');
  } else {
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Класс');
    await page.locator('[data-field="classId"][data-value="wizard"]').click();
    await action(page, 'Далее');
    await page.locator('[data-field="origin"][data-value="dwarf"]').click();
    await action(page, 'Далее');
    await page.locator('[data-field="background"][data-value="sage"]').click();
    await action(page, 'Далее');
  }
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Характеристики');
  await action(page, 'Далее');
  await expect(page.getByRole('alert')).toContainText('стандартного набора');
  if (edition === '2024') {
    await page.getByLabel('Способ').selectOption('points');
    for (const [ability, score] of Object.entries({ str: 8, dex: 14, con: 13, int: 15, wis: 12, cha: 10 })) {
      await page.locator(`[name="score-${ability}"]`).fill(String(score));
      await page.locator('[name="method"]').focus();
    }
    await expect(page.locator('#score-budget')).toHaveText('Осталось 0 из 27 очков.');
    await page.locator('[name="bonus-int"]').selectOption('2');
    await page.locator('[name="bonus-con"]').selectOption('1');
  } else {
    for (const [ability, score] of Object.entries({ str: 8, dex: 13, con: 14, int: 15, wis: 12, cha: 10 })) {
      await page.locator(`[name="score-${ability}"]`).selectOption(String(score));
    }
  }
  await action(page, 'Далее');
  if (edition === '2014') {
    await page.locator('[data-field="background"][data-value="acolyte"]').click();
    await action(page, 'Далее');
  }
  await chooseFields(page, 'skills', edition === '2014' ? ['Анализ', 'Магия'] : ['Анализ', 'Медицина']);
  await action(page, 'Далее');
  if (edition === '2014') await chooseFields(page, 'languages', ['Драконий', 'Небесный']);
  await action(page, 'Далее');
  await action(page, 'Далее');

  if (edition === '2014') await page.getByLabel('Заговор высшего эльфа').selectOption('light');
  else {
    await chooseFields(page, 'giftCantrips', ['light', 'mending']);
    await page.getByLabel('Посвящённый в магию · заклинание I уровня').selectOption('fog');
  }
  await chooseFields(page, 'cantrips', ['bolt', 'mage-hand', 'minor']);
  await chooseFields(page, 'spellbook', ['magic-missile', 'shield', 'mage-armor', 'detect', 'feather', 'fog']);
  await chooseFields(page, 'prepared', ['magic-missile', 'shield', 'mage-armor', 'detect']);
  await shot(page, `builder-${edition}-magic`);
  await action(page, 'Далее');
  await page.locator('[data-field="equipment"][data-value="kit"]').click();
  await action(page, 'Далее');
  await page.getByLabel('Биография').fill('Лисса ищет старый журнал маяка.');
  await page.getByLabel('Заметки').fill('Поговорить с смотрителем.');
  await action(page, 'Далее');
  await expect(page.locator('#step-content').getByRole('heading', { name: 'Лисса Дождь' })).toBeVisible();
  await shot(page, `builder-${edition}-review`);
  await action(page, 'Открыть лист героя');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Лисса Дождь');
  await expect(page.locator('.identity-meta')).toContainText(`D&D ${edition}`);
  await action(page, 'Повышение уровня');
  await expect(modal).toContainText(edition === '2014' ? 'Магическая традиция · Воплощение' : 'Учёный · компетентность');
  await action(page, edition === '2014' ? 'Воплощение' : 'Анализ');
  await expect(modal.locator('.level-result')).toContainText('Уровень 2');
  await shot(page, `builder-${edition}-level`);
  if (problems.length) throw new Error(problems.join('\n'));
  measures.push({ scenario: `wizard-builder-${edition}`, checks: 'required decisions, portrait, crop, token, draft restore, full preview, level-up', milliseconds: Math.round(performance.now() - start) });
  await page.close();
}

async function main() {
  await mkdir(out, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const page = await browser.newPage({ viewport: desktop, reducedMotion: 'reduce' });
    page.setDefaultTimeout(7500);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    for (const [concept, container] of [['a', '.classic-grid'], ['b', '.dashboard-grid'], ['c', '.hybrid-grid']]) {
      await page.goto(`${url}#${concept}`);
      await expect(page.locator(container)).toBeVisible();
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Мира Ясень');
      await shot(page, `sheet-${concept}-1366`);
      await action(page, 'Компактный лист');
      await expect(page.getByRole('dialog')).toBeVisible();
      await page.keyboard.press('Escape');
    }
    await action(page, 'Компактный лист');
    await shot(page, 'compact');
    await page.keyboard.press('Escape');
    await action(page, 'Инвентарь');
    await page.getByRole('button', { name: /Рюкзак/ }).click();
    await expect(page.getByRole('dialog')).toContainText('верёвка, паёк и мел');
    await page.keyboard.press('Escape');
    await shot(page, 'inventory');
    await action(page, 'Заклинания');
    await page.getByRole('button', { name: /Туманное облако/ }).click();
    await expect(page.getByRole('dialog')).toContainText('Концентрация');
    await page.keyboard.press('Escape');
    await shot(page, 'spells');
    await action(page, 'Обзор');
    await page.getByRole('button', { name: /Анализ.*\+7/ }).first().click();
    await expect(page.getByRole('dialog')).toContainText('Компетентность +4');
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 390, height: 844 });
    for (const concept of ['a', 'b', 'c']) {
      await page.goto(`${url}#${concept}`);
      await shot(page, `sheet-${concept}-390`);
    }
    if (errors.length) throw new Error(errors.join('\n'));
    await page.close();
    await walkBuilder(browser, '2014');
    await walkBuilder(browser, '2024');
  } finally {
    await browser.close();
  }
  await writeFile(join(out, 'measurements.json'), JSON.stringify(measures, null, 2) + '\n');
  console.log('C0 OK · 3 desktop and mobile layouts · 2 complete edition routes');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
