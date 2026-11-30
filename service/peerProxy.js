const { WebSocketServer } = require('ws');
const uuid = require('uuid');

function peerProxy(httpServer) {
  const socketServer = new WebSocketServer({ server: httpServer });

  socketServer.on('connection', (socket) => {
    socket.isAlive = true;
    socket.id = uuid.v4();
    console.log(`WebSocket connected: ${socket.id}`);

    socket.on('message', (data) => {
      try {
        const msg = JSON.parse(data.toString());
        console.log(`WS message from ${socket.id}:`, msg);
      } catch (err) {
        console.error('Invalid WS JSON:', err.message);
      }
    });

    socket.on('close', () => {
      console.log(`WebSocket disconnected: ${socket.id}`);
    });

    socket.on('pong', () => {
      socket.isAlive = true;
    });
  });

  // Keepalive ping/pong every 10 seconds to clean up dead connections
  setInterval(() => {
    socketServer.clients.forEach((client) => {
      if (client.isAlive === false) return client.terminate();
      client.isAlive = false;
      client.ping();
    });
  }, 10000);

  return socketServer;
}

module.exports = { peerProxy };