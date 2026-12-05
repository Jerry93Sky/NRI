import {sql} from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { Server } from 'socket.io';
import {exchangeCommand,exchangeQuery,exchangeState} from '@nri/contracts/item-exchange';
import {actor,command,param,parse} from '../characters/request.js';
import {campaignScope,CharacterRequestError,mutate} from '../characters/persistence.js';
import {RulesFault} from '../rulesets/packages.js';
import {listHeld} from '../inventory/service.js';
import {publishSceneObjects} from '../../realtime/sceneContentEvents.js';
import {publishCharacterChanged} from '../../realtime/characterEvents.js';
import {characterHolder,controlled,lot,participants,rows,visibleContacts,wallet} from './common.js';
import {siteCommand,visibleSites,type MapChange} from './sites.js';
import {tradeCommand,visibleTrades} from './trades.js';

const path='/api/campaigns/:campaignId/item-exchange';
export function registerItemExchangeRoutes(app:FastifyInstance,io?:Server){
  app.get(path,async(req,reply)=>{
    reply.header('Cache-Control','no-store');
    try{
      const query=parse(exchangeQuery,req.query),campaignId=param(req,'campaignId');
      return await campaignScope(actor(req),campaignId,false,async ctx=>{
        const character=query.characterId?await controlled(ctx,query.characterId):null;
        const contacts=await visibleContacts(ctx);
        return exchangeState.parse({controlled:await participants(ctx),contacts,listed:contacts.some(x=>x.id===character?.id),mayOffer:!!character&&character.ownerUserId===ctx.userId,
          wallet:character?await wallet(ctx,character):{},bag:character?(await listHeld(ctx,characterHolder(character.id))).filter(i=>!i.parentId&&!i.equippedSlot).map(lot):[],
          sites:await visibleSites(ctx,query),trades:character?await visibleTrades(ctx,character.id):[]});
      });
    }catch(e){if(e instanceof CharacterRequestError)return reply.code(e.status).send(e.response);
      if(e instanceof RulesFault)return reply.code(e.status).send({error:e.code});throw e;}
  });
  app.post(path,{bodyLimit:16*1024},async(req,reply)=>{
    reply.header('Cache-Control','no-store');
    try{
      const c=parse(exchangeCommand,req.body),campaignId=param(req,'campaignId'),key=command(req);
      const publication:{map?:MapChange;characters:string[]}={characters:[]};
      const response=await campaignScope(actor(req),campaignId,true,ctx=>mutate(ctx,key,'items.exchange.'+c.type,c,200,async()=>{
        let id:string;
        switch(c.type){
          case 'contact':case 'offer':case 'edit':case 'confirm':case 'cancel':{
            const changed=await tradeCommand(ctx,c);id=changed.id;
            if(c.type==='confirm'){
              const [parties]=await rows<{a:string;b:string}>(ctx,sql`SELECT a,b FROM item_exchange_trades WHERE id=${id} AND state='COMPLETED'`);
              if(parties)publication.characters.push(parties.a,parties.b);
            }
            break;
          }
          default:{
            const changed=await siteCommand(ctx,c);id=changed.id;
            if(changed.map)publication.map=changed.map;
            if('characterId' in c)publication.characters.push(c.characterId);
          }
        }
        // The receipt acknowledges the write. Subsequent reads always project current rights.
        return {id,data:{ok:true},detail:c.type};
      },async()=>({ok:true})));
      if(io){
        if(publication.map)void publishSceneObjects(io,publication.map.scene,'scene:object_created',[publication.map.object]).catch(()=>req.log.error('Map object notification failed'));
        for(const id of publication.characters)void publishCharacterChanged(io,campaignId,id).catch(()=>req.log.error('Character notification failed'));
      }
      return response.data;
    }catch(e){if(e instanceof CharacterRequestError)return reply.code(e.status).send(e.response);
      if(e instanceof RulesFault)return reply.code(e.status).send({error:e.code});throw e;}
  });
}
