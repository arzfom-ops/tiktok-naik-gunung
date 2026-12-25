export function createNet(handlers = {}) {
  const socket = window.io({
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionDelay: 800,
    reconnectionDelayMax: 6000,
  });

  socket.on('connect', () => handlers.onConnect?.());
  socket.on('disconnect', (reason) => handlers.onDisconnect?.(reason));
  socket.on('connect_error', (error) => handlers.onConnectError?.(error));
  socket.on('game:config', (config) => handlers.onConfig?.(config));
  socket.on('game:state', (state) => handlers.onState?.(state));
  socket.on('game:event', (event) => handlers.onEvent?.(event));
  socket.on('live:status', (status) => handlers.onLive?.(status));
  socket.on('game:session', (session) => handlers.onSession?.(session));
  socket.on('game:viewers', (payload) => handlers.onViewers?.(payload?.viewers ?? 0));

  const request = (event, payload, callback) => {
    socket.timeout(8000).emit(event, payload, (error, response) => {
      if (error) {
        callback?.({ ok: false, error: 'Server tidak merespons. Periksa koneksi lalu coba lagi.' });
        return;
      }
      callback?.(response);
    });
  };

  return {
    socket,
    startSession: (payload, callback) => request('session:start', payload, callback),
    stopSession: (callback) => request('session:stop', {}, callback),
    simulate: (payload, callback) => request('sim:event', payload, callback),
    nextMountain: (callback) => request('game:next', {}, callback),
    requestState: (callback) => socket.timeout(5000).emit('game:state:request', (error, response) => {
      if (!error) callback?.(response);
    }),
  };
}
