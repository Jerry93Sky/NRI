import { expect,test } from '@playwright/test';

test('workspace navigation restores an owner project, pins it and protects a character draft',async({page,browser,baseURL})=>{
  const createAccount=async(p:typeof page)=>expect((await p.request.post('/api/auth/register',{data:{
    displayName:'Workshop author',email:crypto.randomUUID()+'@example.test',password:crypto.randomUUID(),
  }})).status()).toBe(201);
  await createAccount(page);
  await page.goto('/');
  const menu=page.locator('.workspace-menu');
  const openMenu=async()=>{if(!await menu.locator('nav').isVisible())await menu.locator('summary').click();};
  await openMenu();await menu.getByRole('link',{name:'Character templates',exact:true}).click();
  await page.getByRole('button',{name:'New template'}).click();
  const packages=page.getByLabel('Choose a rules package');
  await packages.selectOption({index:1});
  await page.getByLabel('Character name').fill('Nera of the Lock');
  await page.getByRole('button',{name:'Create template'}).click();
  await expect(page).toHaveURL(/#characters\/[0-9a-f-]{36}$/);
  const saved=page.url();
  await expect(page.getByLabel('Character name')).toHaveValue('Nera of the Lock');
  await openMenu();await menu.getByRole('button',{name:'Pin current project'}).click();
  await menu.getByRole('link',{name:'Map Studio',exact:true}).click();
  await expect(page.locator('.map-library')).toBeVisible();
  await page.goBack();
  await expect(page.getByLabel('Character name')).toHaveValue('Nera of the Lock');
  await page.reload();await expect(page.getByLabel('Character name')).toHaveValue('Nera of the Lock');
  await page.getByLabel('Character name').click();
  await page.getByLabel('Character name').fill('Unsaved name');
  await expect(page.locator('.character-studio-sheet')).toHaveAttribute('data-workspace-dirty','true');
  const cancelBack=page.waitForEvent('dialog',{timeout:10000}).then(dialog=>dialog.dismiss());
  await page.evaluate(()=>history.back());await cancelBack;
  await expect(page).toHaveURL(saved);
  await expect(page.getByLabel('Character name')).toHaveValue('Unsaved name');
  await openMenu();
  const stay=page.waitForEvent('dialog').then(dialog=>dialog.dismiss());
  await menu.getByRole('link',{name:'Master Studio',exact:true}).click();await stay;
  await expect(page.getByLabel('Character name')).toHaveValue('Unsaved name');
  const leave=page.waitForEvent('dialog').then(dialog=>dialog.accept());
  await menu.getByRole('link',{name:'Master Studio',exact:true}).click();await leave;
  await expect(page.locator('.ms-hero,.ms-workspace').first()).toBeVisible();
  await openMenu();await menu.getByRole('link',{name:'Nera of the Lock'}).first().click();
  await expect(page.getByLabel('Character name')).toHaveValue('Nera of the Lock');
  const other=await browser.newContext({baseURL:baseURL!});
  try {
    const guest=await other.newPage();await createAccount(guest);await guest.goto(saved);
    await expect(guest.getByRole('alert')).toBeVisible();
    await expect(guest.getByText('Nera of the Lock')).toHaveCount(0);
  }finally{await other.close();}
});
