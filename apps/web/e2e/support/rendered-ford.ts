import {expect,type Page} from '@playwright/test';

export async function waitForFordArtwork(page:Page) {
  const canvas=page.locator('.table-canvas canvas');
  await expect.poll(async()=>{
    const png=(await canvas.screenshot()).toString('base64');
    return page.evaluate(async data=>{
      const picture=new Image();
      picture.src='data:image/png;base64,'+data;
      await picture.decode();
      const sample=document.createElement('canvas');
      sample.width=40;sample.height=40;
      const context=sample.getContext('2d')!;
      context.drawImage(picture,0,0,40,40);
      const pixels=context.getImageData(0,0,40,40).data;
      let grass=0;
      for(let i=0;i<pixels.length;i+=4) {
        const [red,green,blue]=[pixels[i]!,pixels[i+1]!,pixels[i+2]!];
        if(red>80 && green>65 && green-blue>18 && red>=green)grass++;
      }
      return grass/(40*40);
    },png);
  },{message:'The dry-grass floor of Alder Ford has rendered',timeout:20000}).toBeGreaterThan(.15);
}
