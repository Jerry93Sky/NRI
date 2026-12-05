import type {FastifyInstance} from 'fastify';
import type {Server} from 'socket.io';
import {inventoryCommandSchema} from '@nri/contracts/inventory';
import {actor,command,param,parse} from '../characters/request.js';
import {campaignScope,CharacterRequestError} from '../characters/persistence.js';
import {RulesFault} from '../rulesets/packages.js';
import {publishCharacterChanged} from '../../realtime/characterEvents.js';
import {inventoryCommand,readInventory} from './commands.js';

export function registerInventoryRoutes(app:FastifyInstance,io:Server) {
  const path='/api/campaigns/:campaignId/characters/:characterId/inventory';
  app.addHook('onRequest',async(_req,reply)=>{reply.header('Cache-Control','no-store');});
  app.setErrorHandler((e,_req,reply)=>{
    if(e instanceof CharacterRequestError) return reply.code(e.status).send(e.response);
    if(e instanceof RulesFault) return reply.code(e.status).send({error:e.code});
    const status=(e as {statusCode?:number}).statusCode;
    if(status&&status>=400&&status<500) return reply.code(status).send({error:status===404?'NOT_FOUND':'INVALID_REQUEST'});
    throw e;
  });
  app.get(path,async req=>campaignScope(actor(req),param(req,'campaignId'),false,ctx=>readInventory(ctx,param(req,'characterId'))));
  app.post(path,{bodyLimit:8192},async(req,reply)=>{
    const campaignId=param(req,'campaignId'),id=param(req,'characterId');
    const input=parse(inventoryCommandSchema,req.body),key=command(req);
    const result=await campaignScope(actor(req),campaignId,true,ctx=>inventoryCommand(ctx,id,key,input));
    if(result.id) void publishCharacterChanged(io,campaignId,id).catch(()=>req.log.error('Committed inventory invalidation failed'));
    return reply.code(result.status).send(result.data);
  });
}
