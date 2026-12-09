const { WebSocketServer } = require('ws');
const uuid = require('uuid');

const DEFAULT_ROLE_COUNTS = {
  mafia: 2,
  doctor: 1,
  detective: 1,
  villager: 4,
};
const LOBBY_DISCONNECT_GRACE_MS = 5000;
const ABANDONED_GAME_TTL_MS = 2 * 60 * 1000;
const ROOM_CLEANUP_INTERVAL_MS = 15 * 1000;

function generateRoomCode(rooms) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  do {
    code = Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  } while (rooms.has(code));
  return code;
}

function buildRoleDeck(roleCounts = {}) {
  const deck = [];
  const entries = [
    ['mafia', Number(roleCounts.mafia || 0)],
    ['doctor', Number(roleCounts.doctor || 0)],
    ['detective', Number(roleCounts.detective || 0)],
    ['villager', Number(roleCounts.villager || 0)],
  ];

  for (const [role, count] of entries) {
    for (let i = 0; i < count; i++) {
      deck.push(role);
    }
  }

  // Fisher-Yates shuffle
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }

  return deck;
}

function createInitialVotes(players = [], eliminatedPlayers = []) {
  const votes = { Skip: 0 };
  for (const player of players) {
    if (!player.isNarrator && !eliminatedPlayers.includes(player.name)) {
      votes[player.name] = 0;
    }
  }
  return votes;
}

function evaluateWinner(assignedRoles = {}, eliminatedPlayers = []) {
  const entries = Object.entries(assignedRoles);
  if (entries.length === 0) return null;

  const werewolves = entries
    .filter(([, rawRole]) => String(rawRole || '').trim().toLowerCase() === 'mafia' || String(rawRole || '').trim().toLowerCase() === 'werewolf')
    .map(([name]) => name);

  const aliveWerewolves = werewolves.filter((name) => !eliminatedPlayers.includes(name));
  if (werewolves.length > 0 && aliveWerewolves.length === 0) {
    return 'Town 🏆 (All Werewolves eliminated!)';
  }

  const town = entries
    .filter(([, rawRole]) => {
      const normalized = String(rawRole || '').trim().toLowerCase();
      return normalized !== 'mafia' && normalized !== 'werewolf';
    })
    .map(([name]) => name);

  const aliveTown = town.filter((name) => !eliminatedPlayers.includes(name));
  if (aliveWerewolves.length > 0 && aliveWerewolves.length >= aliveTown.length) {
    return 'Werewolves 🐺 (They have overtaken the town!)';
  }

  return null;
}

function peerProxy(httpServer) {
  const socketServer = new WebSocketServer({ server: httpServer });
  const rooms = new Map();
  const pendingLobbyDisconnects = new Map();

  function disconnectKey(roomCode, playerId) {
    return `${roomCode}:${playerId}`;
  }

  function cancelPendingLobbyDisconnect(roomCode, playerId) {
    const key = disconnectKey(roomCode, playerId);
    const timeout = pendingLobbyDisconnects.get(key);
    if (timeout) {
      clearTimeout(timeout);
      pendingLobbyDisconnects.delete(key);
    }
  }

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

    cancelPendingLobbyDisconnect(roomCode, playerId);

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
          const playerName = String(msg.playerName || '').trim();
          if (!playerName || playerName.length > 24) {
            socket.send(JSON.stringify({ type: 'lobbyError', message: 'Lobby names must be 1 to 24 characters.' }));
            return;
          }
          const playerId = typeof msg.sessionId === 'string' && msg.sessionId.length < 128
            ? msg.sessionId
            : socket.id;
          const room = {
            roomCode,
            narratorName: playerName,
            players: [{ id: playerId, name: playerName, isNarrator: true }],
            roleCounts: { ...DEFAULT_ROLE_COUNTS },
            started: false,
          };
          rooms.set(roomCode, room);

          socket.roomCode = roomCode;
          socket.playerId = playerId;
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
          const playerName = String(msg.playerName || '').trim();
          if (!playerName || playerName.length > 24) {
            socket.send(JSON.stringify({ type: 'lobbyError', message: 'Lobby names must be 1 to 24 characters.' }));
            return;
          }
          const playerId = typeof msg.sessionId === 'string' && msg.sessionId.length < 128
            ? msg.sessionId
            : socket.id;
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
            const existingPlayer = room.players.find((player) => player.id === playerId);
            if (existingPlayer) {
              cancelPendingLobbyDisconnect(code, playerId);
              socketServer.clients.forEach((client) => {
                if (client !== socket && client.roomCode === code && client.playerId === playerId) {
                  client.roomCode = null;
                  client.playerId = null;
                  client.playerName = null;
                }
              });
              socket.roomCode = code;
              socket.playerId = playerId;
              socket.playerName = existingPlayer.name;
              socket.send(JSON.stringify({
                type: 'rejoinedGame', roomCode: room.roomCode, narratorName: room.narratorName,
                playerName: existingPlayer.name,
                players: room.players, roleCounts: room.roleCounts,
                yourRole: room.assignedRoles?.[existingPlayer.name] || null,
                assignedRoles: existingPlayer.isNarrator ? room.assignedRoles : null,
                phase: room.phase, votingOpen: room.votingOpen, votes: room.votes,
                yourVote: room.votesByVoter?.[existingPlayer.name] || null,
                eliminatedPlayers: room.eliminatedPlayers, eliminatedNotice: room.eliminatedNotice,
                winner: room.winner,
              }));
              return;
            }
            socket.send(
              JSON.stringify({
                type: 'lobbyError',
                message: `Game in room "${code}" has already started.`,
              })
            );
            return;
          }

          if (socket.roomCode && (socket.roomCode !== code || socket.playerId !== playerId)) {
            removeSocketFromRoom(socket);
          }

          const existingLobbyPlayer = room.players.find((player) => player.id === playerId);
          if (existingLobbyPlayer) {
            // Keep one roster entry for this session if an earlier join added duplicates.
            let keptPlayerEntry = false;
            room.players = room.players.filter((player) => {
              if (player.id !== playerId) return true;
              if (keptPlayerEntry) return false;
              keptPlayerEntry = true;
              return true;
            });

            cancelPendingLobbyDisconnect(code, playerId);
            socketServer.clients.forEach((client) => {
              if (client !== socket && client.roomCode === code && client.playerId === playerId) {
                client.roomCode = null;
                client.playerId = null;
                client.playerName = null;
              }
            });
            socket.roomCode = code;
            socket.playerId = playerId;
            socket.playerName = existingLobbyPlayer.name;
            broadcastToRoom(code, {
              type: 'lobbyState',
              roomCode: room.roomCode,
              narratorName: room.narratorName,
              players: room.players,
              roleCounts: room.roleCounts,
            });
            return;
          }

          removeSocketFromRoom(socket);
          const normalizedName = playerName.toLocaleLowerCase();
          const duplicateName = room.players.some(
            (player) => player.id !== playerId && player.name.trim().toLocaleLowerCase() === normalizedName
          );
          if (duplicateName) {
            socket.send(JSON.stringify({
              type: 'lobbyError',
              message: 'That lobby name is already in use in this room. Choose another name.',
            }));
            return;
          }
          room.players.push({ id: playerId, name: playerName, isNarrator: false });
          socket.roomCode = code;
          socket.playerId = playerId;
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

        if (msg.type === 'rejoinLobby') {
          const code = (msg.roomCode || '').trim().toUpperCase();
          const playerId = typeof msg.sessionId === 'string' ? msg.sessionId : '';
          const room = rooms.get(code);
          const player = room?.players.find((entry) => entry.id === playerId);
          if (!room || !player) {
            socket.send(JSON.stringify({
              type: 'lobbyRejoinFailed',
              message: 'That lobby is no longer available. Please join or create a room.',
            }));
            return;
          }

          cancelPendingLobbyDisconnect(code, playerId);
          socketServer.clients.forEach((client) => {
            if (client !== socket && client.roomCode === code && client.playerId === playerId) {
              client.roomCode = null;
              client.playerId = null;
              client.playerName = null;
            }
          });
          socket.roomCode = code;
          socket.playerId = playerId;
          socket.playerName = player.name;
          if (room.started) {
            socket.send(JSON.stringify({
              type: 'rejoinedGame', roomCode: room.roomCode, narratorName: room.narratorName,
              playerName: player.name,
              players: room.players, roleCounts: room.roleCounts,
              yourRole: room.assignedRoles?.[player.name] || null,
              assignedRoles: player.isNarrator ? room.assignedRoles : null,
              phase: room.phase, votingOpen: room.votingOpen, votes: room.votes,
              yourVote: room.votesByVoter?.[player.name] || null,
              eliminatedPlayers: room.eliminatedPlayers, eliminatedNotice: room.eliminatedNotice,
              winner: room.winner,
            }));
          } else {
            socket.send(JSON.stringify({
              type: 'lobbyState', roomCode: room.roomCode, narratorName: room.narratorName,
              players: room.players, roleCounts: room.roleCounts,
            }));
          }
          return;
        }

        if (msg.type === 'checkGameRejoin') {
          const code = (msg.roomCode || '').trim().toUpperCase();
          const room = rooms.get(code);
          const canRejoin = Boolean(
            room?.started && room.players.some((player) => player.id === msg.sessionId)
          );
          socket.send(JSON.stringify({
            type: 'gameRejoinAvailability',
            roomCode: code,
            canRejoin,
          }));
          return;
        }

        if (msg.type === 'leaveRoom') {
          removeSocketFromRoom(socket);
          socket.send(JSON.stringify({ type: 'leftRoom' }));
        }

        if (msg.type === 'disconnectFromGame') {
          if (!socket.roomCode) return;
          const room = rooms.get(socket.roomCode);
          if (!room?.started) return;
          socket.roomCode = null;
          socket.playerId = null;
          socket.playerName = null;
          return;
        }

        if (msg.type === 'kickPlayer') {
          const room = rooms.get(socket.roomCode);
          if (!room || room.started || room.roomCode !== msg.roomCode) return;

          const host = room.players.find((player) => player.id === socket.playerId);
          const target = room.players.find((player) => player.id === msg.playerId);
          if (!host?.isNarrator || !target || target.isNarrator) return;

          const targetSocket = [...socketServer.clients].find(
            (client) => client.playerId === target.id && client.roomCode === room.roomCode
          );
          if (targetSocket) {
            targetSocket.roomCode = null;
            targetSocket.playerId = null;
            targetSocket.playerName = null;
            targetSocket.send(JSON.stringify({
              type: 'kickedFromRoom',
              message: 'You were removed from the room by the host.',
            }));
          }

          room.players = room.players.filter((player) => player.id !== target.id);
          broadcastToRoom(room.roomCode, {
            type: 'lobbyState',
            roomCode: room.roomCode,
            narratorName: room.narratorName,
            players: room.players,
            roleCounts: room.roleCounts,
          });
          return;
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

            // Exclude the Narrator so only playing participants get dealt a role
            const playingPlayers = room.players.filter((p) => !p.isNarrator);
            const totalRoles = Object.values(room.roleCounts).reduce(
                (sum, count) => sum + Number(count || 0),
                0
            );

            if (playingPlayers.length === 0 || totalRoles !== playingPlayers.length) {
                socket.send(
                JSON.stringify({
                    type: 'lobbyError',
                    message: `Total roles (${totalRoles}) must match playing players (${playingPlayers.length}) to start.`,
                })
                );
                return;
            }

            // Deal shuffled roles only to non-narrator players
            const deck = buildRoleDeck(room.roleCounts);
            const assignedRoles = {};
            playingPlayers.forEach((player, idx) => {
                assignedRoles[player.name] = deck[idx];
            });

            room.assignedRoles = assignedRoles;
            room.started = true;
            room.phase = 'Day Phase ☀️';
            room.votingOpen = false;
            room.eliminatedPlayers = [];
            room.eliminatedNotice = '';
            room.winner = null;
            room.votes = createInitialVotes(room.players, room.eliminatedPlayers);
            room.votersThisRound = [];
            room.votesByVoter = {};

            // Send each client in the room only the role info they are allowed to see
            socketServer.clients.forEach((client) => {
                if (client.readyState === 1 && client.roomCode === room.roomCode) {
                const isNarratorClient = client.playerName === room.narratorName;
                client.send(
                    JSON.stringify({
                    type: 'gameStart',
                    roomCode: room.roomCode,
                    narratorName: room.narratorName,
                    players: room.players,
                    roleCounts: room.roleCounts,
                    yourRole: isNarratorClient ? null : (assignedRoles[client.playerName] || null),
                    assignedRoles: isNarratorClient ? assignedRoles : undefined,
                    })
                );
                }
            });
            return;
        }
        
        if (msg.type === 'setPhase') {
            const room = rooms.get(socket.roomCode);
            if (!room || !room.started) return;
            if (room.narratorName !== socket.playerName) return;

            const nextPhase = msg.phase === 'Night Phase 🌙' ? 'Night Phase 🌙' : 'Day Phase ☀️';
            room.phase = nextPhase;

            if (nextPhase === 'Night Phase 🌙') {
                room.votingOpen = false;
                room.votes = createInitialVotes(room.players, room.eliminatedPlayers);
                room.votersThisRound = [];
                room.votesByVoter = {};
            }

            broadcastToRoom(room.roomCode, {
                type: 'gameState',
                roomCode: room.roomCode,
                phase: room.phase,
                votingOpen: room.votingOpen,
                votes: room.votes,
                eliminatedPlayers: room.eliminatedPlayers,
                eliminatedNotice: room.eliminatedNotice,
                winner: room.winner || null,
            });
            return;
            }

            if (msg.type === 'setVotingOpen') {
            const room = rooms.get(socket.roomCode);
            if (!room || !room.started) return;
            if (room.narratorName !== socket.playerName) return;
            if (!String(room.phase || '').includes('Day')) return;

            const nextVotingOpen = Boolean(msg.votingOpen);
            room.votingOpen = nextVotingOpen;
            if (nextVotingOpen) {
                room.votes = createInitialVotes(room.players, room.eliminatedPlayers);
                room.votersThisRound = [];
                room.votesByVoter = {};
            }

            broadcastToRoom(room.roomCode, {
                type: 'gameState',
                roomCode: room.roomCode,
                phase: room.phase,
                votingOpen: room.votingOpen,
                votes: room.votes,
                eliminatedPlayers: room.eliminatedPlayers,
                eliminatedNotice: room.eliminatedNotice,
                winner: room.winner || null,
            });
            return;
            }

            if (msg.type === 'castVote') {
            const room = rooms.get(socket.roomCode);
            if (!room || !room.started) return;
            if (!String(room.phase || '').includes('Day') || !room.votingOpen) return;

            const voter = socket.playerName;
            const isPlayingPlayer = room.players.some((p) => p.name === voter && !p.isNarrator);
            if (!isPlayingPlayer) return;
            if (room.eliminatedPlayers.includes(voter)) return;
            if (room.votersThisRound.includes(voter)) return;

            const target = msg.target;
            const aliveTargets = room.players
                .filter((p) => !p.isNarrator && !room.eliminatedPlayers.includes(p.name))
                .map((p) => p.name);

            if (target !== 'Skip' && !aliveTargets.includes(target)) return;

            room.votersThisRound.push(voter);
            room.votesByVoter = { ...(room.votesByVoter || {}), [voter]: target };
            room.votes[target] = (room.votes[target] || 0) + 1;

            socket.send(
                JSON.stringify({
                type: 'voteAccepted',
                target,
                })
            );

            broadcastToRoom(room.roomCode, {
                type: 'gameState',
                roomCode: room.roomCode,
                phase: room.phase,
                votingOpen: room.votingOpen,
                votes: room.votes,
                eliminatedPlayers: room.eliminatedPlayers,
                eliminatedNotice: room.eliminatedNotice,
                winner: room.winner || null,
            });
            return;
            }

            if (msg.type === 'eliminatePlayer') {
            const room = rooms.get(socket.roomCode);
            if (!room || !room.started) return;
            if (room.narratorName !== socket.playerName) return;

            const target = msg.target;
            const isValidPlayer = room.players.some((p) => p.name === target && !p.isNarrator);
            if (!target || !isValidPlayer) return;

            if (!room.eliminatedPlayers.includes(target)) {
                room.eliminatedPlayers = [...room.eliminatedPlayers, target];
            }
            room.eliminatedNotice = `${target} has been eliminated from the village.`;
            room.votes = createInitialVotes(room.players, room.eliminatedPlayers);
            room.votersThisRound = [];
            room.votesByVoter = {};
            room.winner = evaluateWinner(room.assignedRoles, room.eliminatedPlayers);
            broadcastToRoom(room.roomCode, {
                type: 'gameState',
                roomCode: room.roomCode,
                phase: room.phase,
                votingOpen: room.votingOpen,
                votes: room.votes,
                eliminatedPlayers: room.eliminatedPlayers,
                eliminatedNotice: room.eliminatedNotice,
                winner: room.winner,
            });
            return;
        }

        if (msg.type === 'returnToLobby') {
            const room = rooms.get(socket.roomCode);
            if (!room) return;
            if (room.narratorName !== socket.playerName) return;

            // Disconnected players can rejoin an active game, but should not
            // remain as ghost entries once the host resets the room for a new game.
            const connectedPlayerIds = new Set(
              [...socketServer.clients]
                .filter((client) => client.readyState === 1 && client.roomCode === room.roomCode)
                .map((client) => client.playerId)
            );
            room.players = room.players.filter((player) => connectedPlayerIds.has(player.id));

            // Reset all round-specific game variables while keeping connected players & roomCode
            room.started = false;
            room.phase = 'Day Phase ☀️';
            room.votingOpen = false;
            room.eliminatedPlayers = [];
            room.eliminatedNotice = '';
            room.winner = null;
            room.assignedRoles = {};
            room.votes = {};
            room.votersThisRound = [];
            room.votesByVoter = {};

            broadcastToRoom(room.roomCode, {
                type: 'returnToLobby',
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
      const room = rooms.get(socket.roomCode);
      if (!room) {
        removeSocketFromRoom(socket);
        return;
      }
      if (room.started) {
        socket.roomCode = null;
        socket.playerId = null;
        socket.playerName = null;
        return;
      }

      const roomCode = socket.roomCode;
      const playerId = socket.playerId;
      const key = disconnectKey(roomCode, playerId);
      cancelPendingLobbyDisconnect(roomCode, playerId);
      const timeout = setTimeout(() => {
        if (pendingLobbyDisconnects.get(key) !== timeout) return;
        pendingLobbyDisconnects.delete(key);
        removeSocketFromRoom(socket);
      }, LOBBY_DISCONNECT_GRACE_MS);
      pendingLobbyDisconnects.set(key, timeout);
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

  setInterval(() => {
    const now = Date.now();
    for (const [roomCode, room] of rooms) {
      if (!room.started) continue;

      const hasConnectedPlayers = [...socketServer.clients].some(
        (client) => client.readyState === 1 && client.roomCode === roomCode
      );
      if (hasConnectedPlayers) {
        room.emptySince = null;
      } else if (!room.emptySince) {
        room.emptySince = now;
      } else if (now - room.emptySince >= ABANDONED_GAME_TTL_MS) {
        rooms.delete(roomCode);
        console.log(`Expired abandoned game room ${roomCode}`);
      }
    }
  }, ROOM_CLEANUP_INTERVAL_MS);

  return socketServer;
}

module.exports = { peerProxy };
