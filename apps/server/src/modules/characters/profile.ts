import type {FastifyInstance} from 'fastify';
import {sql} from 'drizzle-orm';
import sharp from 'sharp';
import {defaultSheetProfile,sheetProfileSchema} from '@nri/contracts/sheet-profile';
import {campaignScope,fail,getCharacter,mutate,type CampaignContext} from './persistence.js';
import {actor,command,param,parse} from './request.js';

const path='/api/campaigns/:campaignId/characters/:id/profile';
async function profile(ctx:CampaignContext,id:string){
  const character=await getCharacter(ctx,id);
  if(!ctx.manager&&character.ownerUserId!==ctx.userId)fail(403,'FORBIDDEN');
  const result=await ctx.tx.execute(sql`select biography,portrait,columns,revision from character_sheet_profiles where character_id=${id}`);
  return sheetProfileSchema.parse(result.rows[0]??defaultSheetProfile);
}
export function registerSheetProfile(app:FastifyInstance){
  app.get(path,request=>campaignScope(actor(request),param(request,'campaignId'),false,ctx=>profile(ctx,param(request,'id'))));
  app.patch(path,{bodyLimit:115000},async(request,reply)=>{
    const input=parse(sheetProfileSchema,request.body),id=param(request,'id');
    if(input.portrait){
      const image=Buffer.from(input.portrait.slice('data:image/webp;base64,'.length),'base64');
      const info=await sharp(image,{limitInputPixels:512*512}).metadata().catch(()=>null);
      if(!info||info.format!=='webp'||!info.width||!info.height||info.width>512||info.height>512||(info.pages??1)>1)fail(400,'INVALID_REQUEST');
    }
    const result=await campaignScope(actor(request),param(request,'campaignId'),true,async ctx=>{
      const current=await profile(ctx,id);
      const character=await getCharacter(ctx,id);
      if(character.archivedAt)fail(409,'INVALID_TRANSITION');
      return mutate(ctx,command(request),'character.profile',{id,input},200,async()=>{
        if(current.revision!==input.revision)fail(409,'REVISION_CONFLICT');
        await ctx.tx.execute(sql`insert into character_sheet_profiles(character_id,revision,biography,portrait,columns)
          values(${id},${current.revision+1},${input.biography},${input.portrait},${input.columns})
          on conflict(character_id) do update set revision=excluded.revision,biography=excluded.biography,portrait=excluded.portrait,columns=excluded.columns`);
        return {id,data:await profile(ctx,id)};
      },()=>profile(ctx,id));
    });
    return reply.code(result.status).send(result.data);
  });
}
