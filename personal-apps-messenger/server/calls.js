const crypto = require('crypto');
const { db, stamp } = require('./database');
const { findByUserId } = require('./users');
const { notifyUser } = require('./push');
const { publicSettings } = require('./settings');

const CALL_TIMEOUT_MS = 40000;
const calls = new Map(); // callId -> { callerId, calleeId, accepted }
const busy = new Map();  // userId -> callId

function reply(ack, data) {
  if (typeof ack === 'function') ack(data);
}

async function areFriends(a, b) {
  const rows = await db().query('SELECT 1 FROM friendships WHERE user_a = ? AND user_b = ?',
    [Math.min(a, b), Math.max(a, b)]);
  return rows.length > 0;
}

async function getDisplayName(id) {
  const rows = await db().query('SELECT first_name, last_name FROM users WHERE id = ?', [id]);
  const user = rows[0];
  return user ? [user.first_name, user.last_name].filter(Boolean).join(' ') : '';
}

function endCall(io, callId, reason) {
  const call = calls.get(callId);
  if (!call) return;
  calls.delete(callId);
  busy.delete(call.callerId);
  busy.delete(call.calleeId);
  io.to(`user:${call.callerId}`).to(`user:${call.calleeId}`).emit('call:ended', { callId, reason });
}

function attachCalls(io) {
  io.on('connection', (socket) => {
    const me = socket.request.session && socket.request.session.userId;
    if (!me) return socket.disconnect(true);
    socket.join(`user:${me}`);

    socket.on('call:invite', async (payload = {}, ack) => {
      try {
        if (!(await publicSettings()).allowCalls) {
          return reply(ack, { error: 'Звонки отключены администратором' });
        }
        const target = await findByUserId(String(payload.to || ''));
        if (!target || target.id === me) {
          return reply(ack, { error: 'Нельзя позвонить этому пользователю' });
        }
        if (!(await areFriends(me, target.id))) {
          return reply(ack, { error: 'Звонить можно только друзьям' });
        }
        if (busy.has(me)) return reply(ack, { error: 'Вы уже в звонке' });
        if (busy.has(target.id)) return reply(ack, { error: 'Пользователь занят' });

        const online = await io.in(`user:${target.id}`).fetchSockets();
        if (online.length === 0) {
          const callerName = await getDisplayName(me);
          notifyUser(target.id, { type: 'call', title: 'Вам звонят', body: `${callerName} звонит вам. Откройте приложение`, url: '/chat.html', tag: 'call' })
            .catch((err) => console.error(err));
          return reply(ack, { error: 'Пользователь не в сети. Отправили уведомление' });
        }

        const callId = crypto.randomUUID();
        calls.set(callId, { callerId: me, calleeId: target.id, accepted: false });
        busy.set(me, callId);
        busy.set(target.id, callId);

        io.to(`user:${target.id}`).emit('call:incoming', { callId, from: await getDisplayName(me) });
        setTimeout(() => {
          const call = calls.get(callId);
          if (call && !call.accepted) endCall(io, callId, 'timeout');
        }, CALL_TIMEOUT_MS);

        reply(ack, { callId });
      } catch (err) {
        console.error(err);
        reply(ack, { error: 'Ошибка звонка' });
      }
    });

    socket.on('call:accept', (payload = {}) => {
      const call = calls.get(payload.callId);
      if (!call || call.calleeId !== me || call.accepted) return;
      call.accepted = true;
      io.to(`user:${call.callerId}`).emit('call:accepted', { callId: payload.callId });
    });

    socket.on('call:reject', (payload = {}) => {
      const call = calls.get(payload.callId);
      if (!call || call.calleeId !== me) return;
      endCall(io, payload.callId, 'rejected');
    });

    socket.on('call:end', (payload = {}) => {
      const call = calls.get(payload.callId);
      if (!call || (call.callerId !== me && call.calleeId !== me)) return;
      endCall(io, payload.callId, 'ended');
    });

    // Передача SDP и ICE-кандидатов собеседнику
    socket.on('call:signal', (payload = {}) => {
      const call = calls.get(payload.callId);
      if (!call || (call.callerId !== me && call.calleeId !== me)) return;
      const partner = call.callerId === me ? call.calleeId : call.callerId;
      io.to(`user:${partner}`).emit('call:signal', { callId: payload.callId, data: payload.data });
    });

    socket.on('disconnect', () => {
      db().run('UPDATE users SET last_seen = ? WHERE id = ?', [stamp(), me]).catch(() => {});
      const callId = busy.get(me);
      if (callId) endCall(io, callId, 'disconnected');
    });
  });
}

module.exports = { attachCalls };
