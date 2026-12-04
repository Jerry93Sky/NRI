import { expect, test } from '@playwright/test';
import type { MaterialKind, Material } from '@nri/contracts/master-studio';

test.use({ locale:'ru-RU', viewport:{width:1366,height:768}, video:process.env.NRI_MASTER_EVIDENCE==='1'?'on':'off' });
test('Master library authors, edits and pins personal materials on a saved map', async ({page,browser},info)=>{
  const signup=await page.request.post('/api/auth/register',{data:{displayName:'Летописец каравана',email:crypto.randomUUID()+'@example.test',password:crypto.randomUUID()}});
  expect(signup.status()).toBe(201);
  const base='/api/master-studio/materials', button=(name:string)=>page.getByRole('button',{name,exact:true});
  const field=(name:string)=>page.getByLabel(name,{exact:true});
  const capture=async(name:string)=>{if(process.env.NRI_MASTER_EVIDENCE==='1')await page.screenshot({path:info.outputPath(name+'.png')})};
  await page.goto('/#maps');
  await button('Открыть пример: Старая лесная дорога').click();
  await expect(page.getByRole('heading',{name:'Старая лесная дорога',exact:true})).toBeVisible();
  const mapId=new URL(page.url()).hash.split('/')[1]!;
  await page.goto('/#master-studio');
  await expect(page.getByRole('heading',{name:'Мастерская ведущего',exact:true})).toBeVisible();
  await expect(page.getByText('Материалов по этому выбору пока нет.')).toBeVisible();
  await capture('master-studio');
  const begin=async(kind:MaterialKind,title:string,publicText:string)=>{
    await button('Создать материал').click();await field('Тип материала').selectOption(kind);
    await field('Название').fill(title);await field('Публичное описание').fill(publicText);await field('Папка').fill('Северный тракт');
  };
  const save=async()=>{
    const receipt=page.waitForResponse(r=>r.url().includes(base)&&['POST','PUT'].includes(r.request().method()));
    await button('Сохранить материал').click();const response=await receipt;expect(response.ok()).toBeTruthy();
    await expect(page.getByRole('status')).toContainText('Сохранена версия');
    return (await response.json()).material as Material;
  };
  const back=()=>button('К библиотеке').click();
  const pin=async()=>{await field('Проект Map Studio').selectOption(mapId);await button('Закрепить карту').click()};
  const link=async(id:string)=>{await field('Материал').selectOption(id);await button('Связать').click()};
  await begin('LOCATION','Переправа у ивы','Камни старой переправы видны под водой.');await pin();const location=await save();
  const thumb=await page.request.get(base+'/'+location.id+'/thumbnail');
  expect(thumb.headers()['content-type']).toBe('image/webp');expect(thumb.headers()['cache-control']).toContain('no-store');
  await field('Проект Map Studio').scrollIntoViewIfNeeded();await capture('location-editor');await back();
  await begin('NPC','Мира Соль','Проводница возвращается к каравану.');await field('Роль').fill('Проводница');await field('Мотивация').fill('Найти брата до захода солнца.');
  await field('Заметки ведущего').fill('Мира знает тайный брод.');const npc=await save();
  await field('Роль').scrollIntoViewIfNeeded();await capture('npc-editor');await back();
  await begin('NPC_GROUP','Дозор переправы','Два часовых меняются на закате.');await link(npc.id);await save();
  await field('Материал').scrollIntoViewIfNeeded();await capture('npc-group');await back();
  await begin('QUEST','Вернуть печать','Узнайте, кто покинул караван ночью.');
  await field('Начальные условия').fill('Встретить проводницу у переправы.');await field('Цели и подцели').fill('Осмотреть повозку\nСпросить Миру');
  await field('Возможные исходы').fill('Печать вернулась к старосте.');await save();
  await field('Цели и подцели').scrollIntoViewIfNeeded();await capture('quest-editor');await back();
  await begin('DOCUMENT','Письмо с пристани','В полночь зажгите один фонарь.');await field('Заметки ведущего').fill('Автор спрятал печать.');
  await page.getByText('Иллюстрация',{exact:true}).click();await field('У меня есть право использовать изображение').check();
  await field('Файл изображения').setInputFiles({name:'invalid.png',mimeType:'image/png',buffer:Buffer.from('Not an image')});
  await expect(page.getByRole('alert')).toContainText('до 6 МиБ');await expect(page.locator('.ms-media img')).toHaveCount(0);
  const wax=await page.evaluate(()=>{const canvas=document.createElement('canvas');canvas.width=48;canvas.height=48;
    const ctx=canvas.getContext('2d')!;ctx.fillStyle='#934932';ctx.beginPath();ctx.arc(24,24,20,0,Math.PI*2);ctx.fill();return canvas.toDataURL('image/png').split(',')[1]!;});
  await field('Файл изображения').setInputFiles({name:'wax-seal.png',mimeType:'image/png',buffer:Buffer.from(wax,'base64')});
  await expect(page.locator('.ms-media img')).toBeVisible();const handout=await save();
  expect((await page.request.get(base+'/'+handout.id+'/image')).headers()['content-type']).toBe('image/webp');
  await field('Название').scrollIntoViewIfNeeded();await capture('handout-editor');await back();
  await begin('ENCOUNTER','Засада на тракте','Сигнальный костёр ещё не разгорелся.');await pin();
  await field('Участник').selectOption(npc.id);await field('Скрыт от игроков').check();
  const canvas=page.getByTestId('encounter-canvas');await canvas.scrollIntoViewIfNeeded();
  await canvas.click();await expect(field('Метка').locator('option')).toHaveCount(2);
  await field('Проекция').selectOption('DIMETRIC');await field('Метка').selectOption('');
  await field('Участник').selectOption('');await button('Разместить в центре').click();
  await field('X').fill('500');await field('Y').fill('450');
  await canvas.scrollIntoViewIfNeeded();await capture('encounter-editor');
  const encounter=await save();expect(encounter.placements).toHaveLength(2);expect(encounter.placements[0]?.hidden).toBe(true);
  await back();await page.reload();await expect(page.locator('.ms-card')).toHaveCount(6);
  await capture('personal-library');
  await page.locator('.ms-card').filter({hasText:'Письмо с пристани'}).click();await field('Публичное описание').fill('В полночь зажгите два фонаря.');await save();
  await button('История и использование').click();await expect(page.getByRole('heading',{name:'История версий'})).toBeVisible();
  await page.locator('.ms-history button').filter({hasText:/v1 ·/}).click();await expect(field('Публичное описание')).toHaveValue(handout.publicText);
  await save();await button('В архив').click();await expect(button('Восстановить из архива')).toBeVisible();
  await button('Восстановить из архива').click();await expect(button('В архив')).toBeVisible();await button('Дублировать').click();
  await expect(field('Название')).toHaveValue('Письмо с пристани (копия)');
  const other=await browser.newContext({baseURL:new URL(page.url()).origin});
  try {
    expect((await other.request.post('/api/auth/register',{data:{displayName:'Другой автор',email:crypto.randomUUID()+'@example.test',password:crypto.randomUUID()}})).status()).toBe(201);
    for(const suffix of ['', '/revisions/1','/revisions','/usage','/image','/image?revision=1','/cover?revision=1']) expect((await other.request.get(base+'/'+handout.id+suffix)).status()).toBe(404);
    expect((await other.request.get(base+'/'+location.id+'/thumbnail')).status()).toBe(404);
    expect((await other.request.get(base)).ok()).toBe(true);
    expect((await (await other.request.get(base)).json()).materials).toEqual([]);
    const forgedId=crypto.randomUUID();
    const forged={kind:'LOCATION',title:'Private reference',links:[{id:npc.id,revision:npc.revision}]};
    expect((await other.request.post(base,{data:{id:forgedId,document:forged}})).status()).toBe(422);
    expect((await other.request.get(base+'/'+forgedId)).status()).toBe(404);
    const mapPin={id:mapId,revision:1,projection:'TOP_DOWN'};
    expect((await other.request.post(base,{data:{id:forgedId,document:{kind:'MAP',title:'Private map',mapPins:[mapPin]}}})).status()).toBe(422);
    const racingId=crypto.randomUUID(),create={id:racingId,document:{kind:'NOTE',title:'Dispatch'}};
    const created=await Promise.all([other.request.post(base,{data:create}),other.request.post(base,{data:create})]);
    expect(created.map(r=>r.status())).toEqual([201,201]);
    expect((await (await other.request.get(base)).json()).materials).toHaveLength(1);
    const outsiderBatch=await other.request.post(base+'/batch',{data:{items:[{id:racingId,revision:1},{id:handout.id,revision:handout.revision}],patch:{favorite:true}}});
    expect(outsiderBatch.status()).toBe(404);expect((await (await other.request.get(base+'/'+racingId)).json()).material.revision).toBe(1);
    expect((await other.request.get('/api/master-studio/maps/'+mapId+'/revisions/1/thumbnail?projection=TOP_DOWN')).status()).toBe(404);
    const competing=await Promise.all(['One','Two'].map(title=>other.request.put(base+'/'+racingId,{data:{expectedRevision:1,document:{...create.document,title}}})));
    expect(competing.map(r=>r.status()).sort()).toEqual([200,409]);
    expect((await (await other.request.get(base+'/'+racingId+'/revisions/1')).json()).material.title).toBe('Dispatch');
  } finally {await other.close()}
});

test.describe('Product maturity',()=>{
  const base='/api/master-studio/materials';
  test.beforeEach(async({page},info)=>{
    if(info.title.startsWith('A —')){
      await page.goto('/');await page.locator('.hearth-auth-form .link-button').click();
      await page.locator('input[name=displayName]').fill('Автор путевого журнала');
      await page.locator('input[name=email]').fill(crypto.randomUUID()+'@example.test');
      await page.locator('input[name=password]').fill(crypto.randomUUID());
      const registered=page.waitForResponse(r=>r.url().endsWith('/api/auth/register'));
      await page.locator('.hearth-submit').click();expect((await registered).status()).toBe(201);
      await page.getByRole('button',{name:'Мастерская ведущего',exact:true}).first().click();
      return;
    }
    const signup=await page.request.post('/api/auth/register',{data:{displayName:'Автор путевого журнала',email:crypto.randomUUID()+'@example.test',password:crypto.randomUUID()}});
    expect(signup.status()).toBe(201);
    await page.goto('/#master-studio');
  });
  test('A — create and reopen a dossier, navigate linked places and organize the library',async({page},info)=>{
    const button=(name:string)=>page.getByRole('button',{name,exact:true});
    const field=(name:string)=>page.getByLabel(name,{exact:true});
    async function create(kind:MaterialKind,title:string) {
      await button('Создать материал').click();await field('Тип материала').selectOption(kind);await field('Название').fill(title);
    }
    const save=async()=>{
      const reply=page.waitForResponse(r=>r.url().includes(base)&&['POST','PUT'].includes(r.request().method()));
      await button('Сохранить материал').click();const r=await reply;expect(r.ok()).toBe(true);
      await expect(page.getByRole('status')).toContainText('Сохранена версия');return (await r.json()).material as Material;
    };
    await create('LOCATION','Причал у мельницы');await field('Публичное описание').fill('Смоляная пристань у мельницы.');const site=await save();
    await button('К библиотеке').click();await create('NPC','Кира Ясень');await field('Роль').fill('Хозяйка пристани');
    await field('Характер').fill('Взвешивает каждое обещание.');await field('Биография').fill('Три зимы сопровождала почту.');
    await field('Материал').selectOption(site.id);await button('Связать').click();await save();
    await page.reload();await expect(field('Характер')).toHaveValue('Взвешивает каждое обещание.');
    await button('Читать карточку').click();await expect(page.locator('.ms-reader')).toContainText('Три зимы сопровождала почту.');await button('Править материал').click();
    await page.getByRole('link',{name:/Причал у мельницы/}).click();await expect(field('Название')).toHaveValue('Причал у мельницы');
    await button('К библиотеке').click();await button('Список').click();await button('Просмотр Кира Ясень').click();
    await expect(page.getByRole('complementary',{name:'Предпросмотр материала'})).toContainText('Хозяйка пристани');
    await button('Закрыть просмотр').click();await button('Выбрать несколько').click();await button('Выбрать до 100').click();
    await field('Папка для выбранных').fill('Мельничный тракт');await button('Переместить').click();
    await expect(page.locator('.ms-card').filter({hasText:'Мельничный тракт'})).toHaveCount(2);
    await button('Подробно').click();await expect(page.locator('.ms-view-detail')).toContainText('Смоляная пристань');
    if(process.env.NRI_MASTER_EVIDENCE==='1'){
      for(const [width,height] of [[1366,768],[1920,1080],[2560,1440]] as const){
        await page.setViewportSize({width,height});await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
        await page.screenshot({path:info.outputPath('library-detail-'+width+'.png')});
      }
    }
    await page.getByRole('button',{name:'Конструктор приключений →',exact:true}).click();
    await field('Название приключения').fill('Дозор на Мельничном тракте');await button('Создать приключение').click();
    await expect(page.getByRole('heading',{name:'Дозор на Мельничном тракте',exact:true})).toBeVisible();
  });
  test('B — drag a group, move a marker, change sides and projection, undo then reopen',async({page},info)=>{
    const button=(name:string)=>page.getByRole('button',{name,exact:true}),field=(name:string)=>page.getByLabel(name,{exact:true});
    await page.goto('/#maps');await button('Открыть пример: Старая лесная дорога').click();
    await expect(page.getByRole('heading',{name:'Старая лесная дорога',exact:true})).toBeVisible();
    const mapId=new URL(page.url()).hash.split('/')[1]!;
    async function seed(doc:object){const res=await page.request.post(base,{data:{id:crypto.randomUUID(),document:doc}});expect(res.status()).toBe(201);return (await res.json()).material as Material}
    const npc=await seed({kind:'NPC',title:'Рада'});
    const ally=await seed({kind:'NPC',title:'Тихон'});
    await seed({kind:'NPC_GROUP',title:'Стражи каравана',links:[npc,ally].map(m=>({id:m.id,revision:m.revision}))});
    await page.goto('/#master-studio');await button('Создать материал').click();await field('Тип материала').selectOption('ENCOUNTER');await field('Название').fill('У мостовой башни');
    await field('Проект Map Studio').selectOption(mapId);await button('Закрепить карту').click();
    const canvas=page.getByTestId('encounter-canvas');await expect(canvas).toBeVisible();
    await page.locator('.ms-palette').getByRole('button',{name:'Стражи каравана'}).dragTo(canvas);
    const marker=canvas.locator('[data-marker]').first();await expect(canvas.locator('[data-marker]')).toHaveCount(2);await expect(marker).toBeVisible();
    const start=await field('X').inputValue();await marker.scrollIntoViewIfNeeded();
    const box=await marker.boundingBox();if(!box)throw Error('Missing marker bounds');
    await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();await page.mouse.move(box.x+box.width/2+45,box.y+box.height/2+10,{steps:6});await page.mouse.up();
    await expect(field('X')).not.toHaveValue(start);await button('Отменить').click();await expect(field('X')).toHaveValue(start);
    await field('Сторона').selectOption('HOSTILE');await field('Скрыт от игроков').check();
    await button('Дублировать метку').click();await expect(canvas.locator('[data-marker]')).toHaveCount(3);
    await button('Вид игроков').click();await expect(canvas.locator('[data-marker]')).toHaveCount(1);await button('Вид игроков').click();
    await button('2D → 2.5D').click();await button('Увеличить').click();await expect(button('125%')).toBeVisible();
    await page.locator('.ms-palette').getByRole('button',{name:'Декорация'}).dragTo(canvas);await field('Имя метки').fill('Знамя дозора');
    const saved=page.waitForResponse(r=>r.url().endsWith(base)&&r.request().method()==='POST');await button('Сохранить материал').click();
    const receipt=await saved;expect(receipt.status()).toBe(201);const m=(await receipt.json()).material as Material;
    expect(m.placements.filter(p=>p.hidden&&p.allegiance==='HOSTILE')).toHaveLength(2);expect(m.placements.some(p=>p.kind==='DECOR'&&p.label==='Знамя дозора')).toBe(true);
    await page.reload();await expect(canvas.locator('[data-marker]')).toHaveCount(4);
    await canvas.scrollIntoViewIfNeeded();if(process.env.NRI_MASTER_EVIDENCE==='1')await page.screenshot({path:info.outputPath('encounter-live.png')});
  });
  test('E — format a handout, retain offline edits through reload and resolve a real conflict as a copy',async({page,context},info)=>{
    const button=(name:string)=>page.getByRole('button',{name,exact:true}),field=(name:string)=>page.getByLabel(name,{exact:true});
    await button('Создать материал').click();await field('Тип материала').selectOption('DOCUMENT');await field('Название').fill('Реестр переправы');
    await field('Шаблон документа').selectOption('TECHNICAL');await field('Публичное описание').fill('Склад\n\n- Медная печать\n- Две верёвки\n\n<script>нет</script>');
    await field('Публичное описание').focus();await field('Публичное описание').press('Control+Home');await button('Заголовок').click();
    await expect(page.locator('.ms-handout h3')).toHaveText('Склад');await expect(page.locator('.ms-handout li')).toHaveCount(2);
    await expect(page.locator('.ms-handout script')).toHaveCount(0);
    const created=page.waitForResponse(r=>r.url().endsWith(base)&&r.request().method()==='POST');await button('Сохранить материал').click();const original=(await (await created).json()).material as Material;
    await expect(page.getByRole('status')).toContainText('Сохранена версия');
    await field('Публичное описание').fill('# Груз принят\n\n- Один фонарь');await context.setOffline(true);
    await button('Сохранить материал').click();await expect(page.getByRole('alert')).toBeVisible();
    await context.setOffline(false);page.once('dialog',dialog=>dialog.accept());await page.reload();
    await expect(field('Публичное описание')).toHaveValue('# Груз принят\n\n- Один фонарь');
    const {id,revision,characterSnapshot:_snapshot,...doc}=original;
    const external=await page.request.put(base+'/'+id,{data:{expectedRevision:revision,document:{...doc,publicText:'Правка из другой вкладки'}}});
    expect(external.status()).toBe(200);await button('Сохранить материал').click();await expect(page.getByRole('alert')).toContainText('Версия изменилась');
    await button('Сохранить черновик отдельной копией').click();await expect(field('Название')).toHaveValue('Реестр переправы (копия)');
    await expect(field('Публичное описание')).toHaveValue('# Груз принят\n\n- Один фонарь');
    const originalAgain=await page.request.get(base+'/'+id);expect((await originalAgain.json()).material.publicText).toBe('Правка из другой вкладки');
    await field('Шаблон документа').scrollIntoViewIfNeeded();if(process.env.NRI_MASTER_EVIDENCE==='1')await page.screenshot({path:info.outputPath('document-edit.png')});
    await page.goto('/#master-studio/'+crypto.randomUUID());await expect(page.getByRole('alert')).toContainText('недоступен');
  });
});
