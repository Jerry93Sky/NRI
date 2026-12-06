const { chromium, expect } = require(require.resolve('@playwright/test', { paths: ['./apps/web'] }));
const { mkdir, writeFile } = require('node:fs/promises');
const { join } = require('node:path');
const url = process.env.R1_ORIGIN || 'http://127.0.0.1:4189/';
const out = process.env.R1_EVIDENCE || '.data/rebuild-r1';
const sizes = [{ width: 1366, height: 768 }, { width: 1920, height: 1080 }, { width: 2560, height: 1440 }];
const routes = ['gm-a', 'gm-b', 'gm-c', 'player-a', 'player-b', 'characters'];
const now = () => performance.now();
async function main() {
  await mkdir(out, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome' });
  const cases = [];
  for (const viewport of sizes) {
    const page = await browser.newPage({ viewport, reducedMotion: 'reduce' });
    page.setDefaultTimeout(5000);
    const button = name => page.getByRole('button', { name, exact: true }).first();
    const tool = text => page.getByRole('navigation', { name: 'Инструменты ведущего' }).getByRole('button', { name: text, exact: true });
    const problems = [];
    page.on('pageerror', err => problems.push(err.message));
    const shot = name => page.screenshot({ path: join(out, viewport.width + '-' + name + '.png'), animations: 'disabled' });
    for (const route of routes) {
      console.log(viewport.width, route);
      const start = now();
      await page.goto(url + '#' + route);
      await page.getByRole('heading', { level: 1 }).waitFor();
      await button('Сбросить пример').click();
      await page.evaluate(async () => { await Promise.all([...document.images].map(image => image.decode())); });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
      if (overflow) throw Error(route + ' has horizontal overflow at ' + viewport.width);
      const canvas = page.locator('.board');
      const card = await canvas.count() ? await canvas.boundingBox() : null;
      await shot(route);
      if (route.startsWith('gm-')) {
        await tool('Библиотека').click();
        await expect(page.getByRole('heading', { name: 'Библиотека' })).toBeVisible();
        await page.getByRole('textbox', { name: 'Поиск по библиотеке' }).fill('ящик');
        await expect(page.getByText('Портовый дозорный', { exact: true })).toBeHidden();
        await button('На карту: Опечатанный ящик').click();
        await expect(button('Токен: Опечатанный ящик')).toBeVisible();
        await shot(route + '-library');
        await button('Закрыть панель').click();
        await button('Токен: Мира Ясень').click({ button: 'right' });
        await expect(page.getByRole('group', { name: 'Действия токена' })).toBeVisible();
        await button('Лист').click();
        await expect(page.getByRole('dialog')).toBeVisible();
        await page.keyboard.press('Escape');
        await tool('Препятствия').click();
        await button('Показать геометрию').click();
        await expect(page.locator('.geometry-mark')).toBeVisible();
        if (viewport.width === 1366) await shot(route + '-obstacles');
        await tool('Свет').click();
        await button('Включить ночь').click();
        await button('Поставить фонарь').click();
        await expect(page.locator('.lamplight')).toBeVisible();
        await tool('Туман').click();
        await button('Включить туман').click();
        await button('Глазами игрока').last().click();
        await expect(page.locator('.fog-mask')).toBeVisible();
        if (viewport.width === 1366) await shot(route + '-fog');
        await tool('Сцены').click();
        await button('Нижний причал').click();
        await expect(page.getByRole('heading', { level: 1 })).toHaveText('Нижний причал');
        await tool('Импровизация').click();
        await page.getByLabel('Имя персонажа').fill('Смотритель');
        await button('Добавить персонажа').click();
        await button('Глазами игрока').click();
        await expect(button('Токен: Смотритель')).toBeVisible();
      } else if (route.startsWith('player-')) {
        await expect(page.getByRole('navigation', { name: 'Инструменты ведущего' })).toHaveCount(0);
        await button('Лист героя').click();
        const dialog = page.getByRole('dialog');
        await dialog.getByRole('button', { name: 'Заклинания' }).click();
        await expect(dialog.getByText('Метка охотника', { exact: true })).toBeVisible();
        await page.keyboard.press('Escape');
        await button('Бросок к20').click();
        await expect(page.locator('.roll-result')).toContainText('Пример броска');
        await button('Чат и инициатива').click();
        await page.getByRole('textbox', { name: 'Сообщение' }).last().fill('У причала.');
        await page.getByRole('button', { name: 'Отправить сообщение' }).last().click();
        await expect(page.locator('.chat p').last()).toContainText('У причала.');
      } else {
        await button('Создать персонажа').click();
        await button('Продолжить').click();
        await expect(page.getByRole('alert')).toHaveText('Укажите имя героя, чтобы продолжить.');
        await page.getByLabel('Имя героя').fill('Лиан');
        await page.getByLabel('Загрузить портрет').setInputFiles('prototypes/rebuild-r1/art/mira.webp');
        await expect(page.locator('.portrait-card img')).toHaveAttribute('src', /^data:/);
        await shot('wizard');
        for (let i = 0; i < 5; i++) await button('Продолжить').click();
        await button('Сохранить черновик').click();
        await expect(page.getByRole('heading', { name: 'Лиан', exact: true })).toBeVisible();
        await button('Создать копию').click();
        await expect(page.getByRole('heading', { name: 'Лиан · копия' })).toBeVisible();
        await button('Убрать из коллекции').click();
        await page.getByText('Архив черновиков', { exact: true }).click();
        await button('Восстановить Лиан · копия').click();
        await expect(page.getByRole('button', { name: /Лиан · копия/ })).toBeVisible();
        await page.getByRole('button', { name: /Мира Ясень/ }).click();
        for (const name of ['Способности', 'Заклинания', 'Инвентарь', 'Экипировка', 'Сводка']) await button(name).click();
        await shot('sheet');
        await button('Компактный лист').click();
        await expect(page.locator('.compact-sheet')).toBeVisible();
        await button('Повышение уровня').click();
        await button('Посмотреть следующий уровень').click();
        await expect(page.getByText('Хиты 20 / 20', { exact: false })).toBeVisible();
        await button('Вернуться к примеру 1-го уровня').click();
        await expect(page.getByText('Хиты 12 / 12', { exact: false })).toBeVisible();
      }
      cases.push({ viewport, route, ...(card ? { map: [Math.round(card.width), Math.round(card.height)] } : {}),
        elapsedMsWithScreenshots: Math.round(now() - start) });
    }
    if (problems.length) throw Error(problems.join('\n'));
    await page.close();
  }
  await writeFile(join(out, 'run.json'), JSON.stringify(cases, null, 2) + '\n');
  await browser.close();
  console.log(cases.length + ' браузерных маршрутов проверено');
}
main().catch(error => { console.error(error.message); process.exit(1); });
