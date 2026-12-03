const { WebSocketServer } = require('ws');
const uuid = require('uuid');

const DEFAULT_ROLE_COUNTS = {
  mafia: 2,
  doctor: 1,
  detective: 1,
  villager: 4,
};

function generateRoomCode(rooms) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  do {
    code = Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  } while (rooms.has(code));
  return code;
}

function peerProxy(httpServer) {
  const socketServer = new WebSocketServer({ server: httpServer });
  const rooms = new Map();

  function broadcastToRoom(roomCode, payload) {
    const room = rooms.get(roomCode);
    if (!room) return;
    const message = JSON.stringify(payload);
    socketServer.clients.forEach((client) => {
      if (client.readyState === 1 && client.roomCode === roomCode) {
        client.send(message);
      }
    });
  }

  function removeSocketFromRoom(socket) {
    const { roomCode, playerId } = socket;
    if (!roomCode) return;

    const room = rooms.get(roomCode);
    socket.roomCode = null;
    socket.playerId = null;
    socket.playerName = null;

    if (!room) return;

    room.players = room.players.filter((p) => p.id !== playerId);

    if (room.players.length === 0) {
      rooms.delete(roomCode);
      return;
    }

    // If the narrator left while still in lobby, promote the next player to narrator
    if (!room.started && !room.players.some((p) => p.isNarrator)) {
      room.players[0].isNarrator = true;
      room.narratorName = room.players[0].name;
    }

    broadcastToRoom(roomCode, {
      type: 'lobbyState',
      roomCode: room.roomCode,
      narratorName: room.narratorName,
      players: room.players,
      roleCounts: room.roleCounts,
    });
  }

  socketServer.on('connection', (socket) => {
    socket.isAlive = true;
    socket.id = uuid.v4();
    socket.roomCode = null;
    socket.playerId = null;
    socket.playerName = null;

    socket.on('message', (data) => {
      try {
        const msg = JSON.parse(data.toString());

        if (msg.type === 'createRoom') {
          removeSocketFromRoom(socket);
          const roomCode = generateRoomCode(rooms);
          const playerName = (msg.playerName || 'Player').trim() || 'Player';
          const room = {
            roomCode,
            narratorName: playerName,
            players: [{ id: socket.id, name: playerName, isNarrator: true }],
            roleCounts: { ...DEFAULT_ROLE_COUNTS },
            started: false,
          };
          rooms.set(roomCode, room);

          socket.roomCode = roomCode;
          socket.playerId = socket.id;
          socket.playerName = playerName;

          socket.send(
            JSON.stringify({
              type: 'roomCreated',
              roomCode: room.roomCode,
              narratorName: room.narratorName,
              players: room.players,
              roleCounts: room.roleCounts,
            })
          );
          return;
        }

        if (msg.type === 'joinRoom') {
          const code = (msg.roomCode || '').trim().toUpperCase();
          const playerName = (msg.playerName || 'Player').trim() || 'Player';
          const room = rooms.get(code);

          if (!room) {
            socket.send(
              JSON.stringify({
                type: 'lobbyError',
                message: `Room "${code}" was not found.`,
              })
            );
            return;
          }

          if (room.started) {
            socket.send(
              JSON.stringify({
                type: 'lobbyError',
                message: `Game in room "${code}" has already started.`,
              })
            );
            return;
          }

          removeSocketFromRoom(socket);
          room.players.push({ id: socket.id, name: playerName, isNarrator: false });
          socket.roomCode = code;
          socket.playerId = socket.id;
          socket.playerName = playerName;

          broadcastToRoom(code, {
            type: 'lobbyState',
            roomCode: room.roomCode,
            narratorName: room.narratorName,
            players: room.players,
            roleCounts: room.roleCounts,
          });
          return;
        }

        if (msg.type === 'leaveRoom') {
          removeSocketFromRoom(socket);
          socket.send(JSON.stringify({ type: 'leftRoom' }));
        }

        if (msg.type === 'updateRoleCounts') {
          const room = rooms.get(socket.roomCode);
          if (!room || room.started) return;
          if (room.narratorName !== socket.playerName) return;

          room.roleCounts = {
            mafia: Number(msg.roleCounts?.mafia ?? room.roleCounts.mafia),
            doctor: Number(msg.roleCounts?.doctor ?? room.roleCounts.doctor),
            detective: Number(msg.roleCounts?.detective ?? room.roleCounts.detective),
            villager: Number(msg.roleCounts?.villager ?? room.roleCounts.villager),
          };

          broadcastToRoom(room.roomCode, {
            type: 'lobbyState',
            roomCode: room.roomCode,
            narratorName: room.narratorName,
            players: room.players,
            roleCounts: room.roleCounts,
          });
          return;
        }

        if (msg.type === 'startGame') {
          const room = rooms.get(socket.roomCode);
          if (!room) return;
          if (room.narratorName !== socket.playerName) return;

          const playingCount = room.players.filter((p) => !p.isNarrator).length;
          const totalRoles = Object.values(room.roleCounts).reduce(
            (sum, count) => sum + Number(count || 0),
            0
          );

          if (playingCount === 0 || totalRoles !== playingCount) {
            socket.send(
              JSON.stringify({
                type: 'lobbyError',
                message: `Total roles (${totalRoles}) must match playing players (${playingCount}) to start.`,
              })
            );
            return;
          }

          room.started = true;
          broadcastToRoom(room.roomCode, {
            type: 'gameStart',
            roomCode: room.roomCode,
            narratorName: room.narratorName,
            players: room.players,
            roleCounts: room.roleCounts,
          });
          return;
        }

      } catch (err) {
        console.error('Invalid WS JSON:', err.message);
      }
    });

    socket.on('close', () => {
      removeSocketFromRoom(socket);
    });

    socket.on('pong', () => {
      socket.isAlive = true;
    });
  });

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