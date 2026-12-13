import type { Server, Socket } from 'socket.io';
import type { sendChat, rollDice } from '../modules/chat/commands.js';
import { withCampaignAudience } from './campaignAudience.js';

type Message = Extract<Awaited<ReturnType<typeof sendChat>>, { message: unknown }>['message'];
type Roll = Extract<Awaited<ReturnType<typeof rollDice>>, { roll: unknown }>['roll'];

type Ack = ((result: unknown) => void) | undefined;

export async function publishChat(io: Server, message: Message, displayName: string, sender: Socket | undefined, ack: Ack, replayed = false) {
  const { campaignId, senderId, recipientId } = message;
  const acknowledged = await withCampaignAudience(io, campaignId, async (_tx, scope) => {
    const event = recipientId ? 'chat:private' : 'chat:message';
    const payload = { ...message, displayName, private: Boolean(recipientId) };
    let sent = false;
    for (const recipient of scope.recipients) {
      if (!scope.canSend(recipient)) continue;
      if (sender && recipient.socket === sender && recipient.userId === senderId && sender.rooms.has(`campaign:${campaignId}`)) {
        ack?.({ ok: true, message: payload });
        sent = true;
      }
      if (!replayed) recipient.socket.emit(event, payload);
    }
    return sent;
  }, recipientId ? [senderId, recipientId] : undefined);
  if (!acknowledged) ack?.({ error: 'FORBIDDEN' });
}

export async function publishRoll(io: Server, roll: Roll, requestId: string, displayName: string, sender: Socket, ack: Ack, replayed = false) {
  const acknowledged = await withCampaignAudience(io, roll.campaignId, async (_tx, scope) => {
    const payload = { ...roll, displayName };
    let sent = false;
    for (const recipient of scope.recipients) {
      if (!scope.canSend(recipient) || (roll.hidden && recipient.role === 'PLAYER')
        || (roll.privateRoll && recipient.userId !== roll.userId)) continue;
      const origin = recipient.socket === sender && recipient.userId === roll.userId;
      if (origin) {
        ack?.({ ok: true, roll: payload });
        sent = true;
      }
      // A late ACK can be discarded by Socket.IO. Only the submitting socket
      // needs the correlation key on its independently delivered result.
      if (!replayed) recipient.socket.emit('dice:result', origin ? { ...payload, requestId } : payload);
    }
    return sent;
  }, roll.privateRoll ? [roll.userId] : undefined);
  if (!acknowledged) ack?.({ error: 'FORBIDDEN' });
}
