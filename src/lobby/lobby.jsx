import React, { useState, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import './lobby.css';
import { notifier } from '../GameNotifier';

const LOBBY_SESSION_ID_KEY = 'nightfallLobbySessionId';
const LOBBY_ROOM_CODE_KEY = 'nightfallLobbyRoomCode';
const LOBBY_DISPLAY_NAME_KEY = 'nightfallLobbyDisplayName';

function getLobbySessionId() {
  let sessionId = sessionStorage.getItem(LOBBY_SESSION_ID_KEY);
  if (!sessionId) {
    sessionId = window.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
    sessionStorage.setItem(LOBBY_SESSION_ID_KEY, sessionId);
  }
  return sessionId;
}

export function Lobby() {
  const navigate = useNavigate();
  const location = useLocation();
  const resumeRoom = location.state?.resumeRoom;
  const sessionId = useRef(getLobbySessionId()).current;
  const savedDisplayName = sessionStorage.getItem(LOBBY_DISPLAY_NAME_KEY) || '';
  const [displayName, setDisplayName] = useState(() => resumeRoom ? savedDisplayName : '');

  // State variables for reactivity
  const [isInLobby, setIsInLobby] = useState(Boolean(resumeRoom));
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [activeRoomCode, setActiveRoomCode] = useState(resumeRoom?.roomCode || '');
  const [isNarrator, setIsNarrator] = useState(
    Boolean(resumeRoom && resumeRoom.narratorName === displayName)
  );

  // Player state for the active room
  const [players, setPlayers] = useState(resumeRoom?.players || []);
  const [lobbyError, setLobbyError] = useState('');
  const [savedGameCode, setSavedGameCode] = useState(() => sessionStorage.getItem(LOBBY_ROOM_CODE_KEY) || '');
  const [isSavedGameAvailable, setIsSavedGameAvailable] = useState(false);
  const isInRoomRef = useRef(Boolean(resumeRoom));
  const isNavigatingToGameRef = useRef(false);

  // Refactored Role configuration state (consolidated object)
  const [roleCounts, setRoleCounts] = useState(
    resumeRoom?.roleCounts || {
      mafia: 2,
      doctor: 1,
      detective: 1,
      villager: 4,
    }
  );

  useEffect(() => {
    if (!resumeRoom) return;
    window.history.replaceState({}, document.title);
  }, [resumeRoom]);

  useEffect(() => {
    return () => {
      // Keep the room credential for a full-page reload. The server gives the
      // socket a short grace period so the reloaded tab can reattach.
      if (isInRoomRef.current && !isNavigatingToGameRef.current && window.location.pathname !== '/lobby') {
        notifier.broadcastEvent({ type: 'leaveRoom' });
        sessionStorage.removeItem(LOBBY_ROOM_CODE_KEY);
      }
    };
  }, []);

  useEffect(() => {
    if (!savedGameCode || resumeRoom) return;
    const checkAvailability = () => {
      notifier.broadcastEvent({
        type: 'checkGameRejoin',
        roomCode: savedGameCode,
        sessionId,
      });
    };

    checkAvailability();
    if (isInLobby) return;

    const availabilityTimer = window.setInterval(checkAvailability, 30 * 1000);
    return () => window.clearInterval(availabilityTimer);
  }, [savedGameCode, resumeRoom, sessionId, isInLobby]);

  // Calculate total roles selected dynamically from the object values
  const playingPlayers = players.filter((p) => !p.isNarrator);
  const totalRoles = roleCounts.mafia + roleCounts.doctor + roleCounts.detective + roleCounts.villager;
  const hasRoleMismatch = playingPlayers.length === 0 || totalRoles !== playingPlayers.length;

  const handleCountChange = (role, delta, min, max) => {
  setRoleCounts((prev) => {
    const nextCounts = {
      ...prev,
      [role]: Math.max(min, Math.min(max, prev[role] + delta)),
    };
    if (isNarrator && activeRoomCode) {
      notifier.broadcastEvent({
        type: 'updateRoleCounts',
        roomCode: activeRoomCode,
        roleCounts: nextCounts,
      });
    }
    return nextCounts;
  });
};
  
  // Third-party API state for the lobby whisper
  const [whisper, setWhisper] = useState('Listening for whispers from the dark...');

  useEffect(() => {
    if (!isInLobby) return;

    fetch('https://api.adviceslip.com/advice')
      .then((res) => res.json())
      .then((data) => {
        if (data && data.slip && data.slip.advice) {
          setWhisper(data.slip.advice);
        }
      })
      .catch((err) => {
        console.error('API Fetch Error:', err);
        setWhisper('The spirits are silent tonight.');
      });
  }, [isInLobby]);

  useEffect(() => {
    const handleEvent = (event) => {
      if (event.type === 'roomCreated') {
        isInRoomRef.current = true;
        sessionStorage.setItem(LOBBY_ROOM_CODE_KEY, event.roomCode);
        notifier.setReconnectInfo(event.roomCode, sessionId);
        setSavedGameCode('');
        setActiveRoomCode(event.roomCode);
        setPlayers(event.players || []);
        if (event.roleCounts) setRoleCounts(event.roleCounts);
        setIsNarrator(true);
        setIsInLobby(true);
        setLobbyError('');
      } else if (event.type === 'lobbyState') {
        isInRoomRef.current = true;
        if ((event.players || []).some((player) => player.id === sessionId)) {
          sessionStorage.setItem(LOBBY_ROOM_CODE_KEY, event.roomCode);
          notifier.setReconnectInfo(event.roomCode, sessionId);
        }
        setActiveRoomCode(event.roomCode);
        setPlayers(event.players || []);
        if (event.roleCounts) setRoleCounts(event.roleCounts);
        const me = (event.players || []).find((p) => p.id === sessionId);
        if (me) {
          setIsNarrator(Boolean(me.isNarrator));
        }
        setIsInLobby(true);
        setLobbyError('');
      } else if (event.type === 'lobbyError') {
        setLobbyError(event.message || 'Unable to join room.');
      } else if (event.type === 'leftRoom') {
        notifier.clearReconnectInfo();
        isInRoomRef.current = false;
        sessionStorage.removeItem(LOBBY_ROOM_CODE_KEY);
        setIsInLobby(false);
        setActiveRoomCode('');
        setPlayers([]);
        setIsNarrator(false);
      } else if (event.type === 'kickedFromRoom') {
        notifier.clearReconnectInfo();
        isInRoomRef.current = false;
        sessionStorage.removeItem(LOBBY_ROOM_CODE_KEY);
        setIsInLobby(false);
        setActiveRoomCode('');
        setPlayers([]);
        setIsNarrator(false);
        setLobbyError(event.message || 'You were removed from the room by the host.');
      } else if (event.type === 'lobbyRejoinFailed') {
        notifier.clearReconnectInfo();
        isInRoomRef.current = false;
        sessionStorage.removeItem(LOBBY_ROOM_CODE_KEY);
        setSavedGameCode('');
        setIsInLobby(false);
        setActiveRoomCode('');
        setPlayers([]);
        setIsNarrator(false);
        setLobbyError(event.message || 'Unable to rejoin that lobby.');
      } else if (event.type === 'gameRejoinAvailability') {
        if (event.roomCode === savedGameCode) {
          setIsSavedGameAvailable(Boolean(event.canRejoin));
          if (!event.canRejoin) {
            sessionStorage.removeItem(LOBBY_ROOM_CODE_KEY);
            setSavedGameCode('');
          }
        }
      } else if (event.type === 'gameStart' || event.type === 'rejoinedGame') {
        isNavigatingToGameRef.current = true;
        notifier.setReconnectInfo(event.roomCode || activeRoomCode, sessionId);
        const myDisplayName = event.playerName || displayName.trim();
        setDisplayName(myDisplayName);
        sessionStorage.setItem(LOBBY_DISPLAY_NAME_KEY, myDisplayName);
        sessionStorage.setItem(LOBBY_ROOM_CODE_KEY, event.roomCode || activeRoomCode);
        setSavedGameCode(event.roomCode || activeRoomCode);
        const roomPlayers = event.players || [];
        const roomRoles = event.roleCounts || roleCounts;
        const amNarrator = event.narratorName === myDisplayName;
        navigate('/game', {
          state: {
            roomCode: event.roomCode || activeRoomCode,
            isNarrator: amNarrator,
            playerName: myDisplayName,
            players: roomPlayers,
            roleCounts: roomRoles,
            yourRole: event.yourRole || null,
            assignedRoles: event.assignedRoles || null,
            phase: event.phase,
            votingOpen: event.votingOpen,
            votes: event.votes,
            yourVote: event.yourVote,
            eliminatedPlayers: event.eliminatedPlayers,
            eliminatedNotice: event.eliminatedNotice,
            winner: event.winner,
          },
        });
      }
    };

    notifier.addHandler(handleEvent);
    return () => notifier.removeHandler(handleEvent);
  }, [displayName, sessionId, navigate, roleCounts, activeRoomCode, savedGameCode]);

  const handleJoinRoom = (e) => {
    e.preventDefault();
    const code = roomCodeInput.trim().toUpperCase();
    if (!code) return;
    setLobbyError('');
    const name = displayName.trim();
    if (!name) {
      setLobbyError('Enter a lobby name before joining.');
      return;
    }
    sessionStorage.setItem(LOBBY_DISPLAY_NAME_KEY, name);
    notifier.broadcastEvent({
      type: 'joinRoom',
      roomCode: code,
      playerName: name,
      sessionId,
    });
  };

  const handleRejoinGame = () => {
    if (!savedGameCode) return;
    setLobbyError('');
    notifier.broadcastEvent({
      type: 'joinRoom',
      roomCode: savedGameCode,
      playerName: displayName.trim(),
      sessionId,
    });
  };

  const handleCreateRoom = (e) => {
    e.preventDefault();
    setLobbyError('');
    const name = displayName.trim();
    if (!name) {
      setLobbyError('Enter a lobby name before creating a room.');
      return;
    }
    sessionStorage.setItem(LOBBY_DISPLAY_NAME_KEY, name);
    notifier.broadcastEvent({
      type: 'createRoom',
      playerName: name,
      sessionId,
    });
  };

  const handleLeaveRoom = () => {
    isInRoomRef.current = false;
    sessionStorage.removeItem(LOBBY_ROOM_CODE_KEY);
    setSavedGameCode('');
    notifier.broadcastEvent({ type: 'leaveRoom' });
    // Reset local lobby state immediately too so the user never gets stuck
    setIsInLobby(false);
    setActiveRoomCode('');
    setPlayers([]);
    setIsNarrator(false);
  };

  const handleKickPlayer = (playerId) => {
    if (!isNarrator || !activeRoomCode || !playerId) return;
    notifier.broadcastEvent({ type: 'kickPlayer', roomCode: activeRoomCode, playerId });
  };

  const handleStartGame = (e) => {
    e.preventDefault();
    if (hasRoleMismatch || !isNarrator) return;
    notifier.broadcastEvent({
      type: 'startGame',
      roomCode: activeRoomCode,
    });
  };

  return (
    <main className="container-fluid flex-grow-1 d-flex flex-column justify-content-center">
      {!isInLobby ? (
        /* --- VIEW 1: Join or Create a Room --- */
        <section id="lobby-entry" className="container py-5 my-auto">
          <div className="text-center mb-4 lobby-entry-heading">
            <h1 className="display-6 mb-2">Gather Your Players</h1>
            <p className="text-white-50 mb-0">Enter the name everyone will see in this game.</p>
          </div>
          <div className="row justify-content-center mb-4">
            <div className="col-12 col-sm-8 col-md-6 col-lg-5">
              <div>
                <label htmlFor="lobby-display-name" className="visually-hidden">Lobby display name</label>
                <input id="lobby-display-name" className="form-control form-control-lg text-center lobby-entry-input" value={displayName} maxLength={24} required
                  placeholder="Choose a name"
                  onChange={(e) => setDisplayName(e.target.value)} />
              </div>
            </div>
          </div>
          {displayName.trim() && <div className="row g-4 lobby-choice-cards">
            
            {/* Join a Game Card */}
            <div className="col-md-6">
              <div className="card shadow-sm border-secondary h-100 p-5 d-flex flex-column justify-content-between lobby-action-card">
                <div>
                  <h2 className="h4 card-title mb-3">Join a Game</h2>
                  <div className="mb-3">
                    <label htmlFor="room-code" className="form-label">Room Code:</label>
                    <input 
                      type="text" 
                      id="room-code" 
                      name="room-code" 
                      className="form-control text-uppercase lobby-entry-input"
                      placeholder="e.g. ABCD" 
                      value={roomCodeInput}
                      onChange={(e) => setRoomCodeInput(e.target.value)}
                      required
                    />
                  </div>
                  {lobbyError && (
                    <div className="alert alert-danger py-2 px-3 small mt-2 mb-0" role="alert">
                      {lobbyError}
                    </div>
                  )}
                  {savedGameCode && isSavedGameAvailable && !resumeRoom && (
                    <button type="button" className="btn btn-outline-warning w-100 mt-3" onClick={handleRejoinGame}>
                      Rejoin Your Game ({savedGameCode})
                    </button>
                  )}
                </div>
                <form onSubmit={handleJoinRoom}>
                  <button type="submit" className="btn btn-primary w-100 fw-semibold py-2">Join Room</button>
                </form>
              </div>
            </div>

            {/* Host a Game Card */}
            <div className="col-md-6">
              <div className="card shadow-sm border-secondary h-100 p-5 d-flex flex-column justify-content-between lobby-action-card">
                <div>
                  <h2 className="h4 card-title mb-3">Host a Game</h2>
                  <p className="text-white-50 small mb-4">
                    Start a new session as the Narrator to manage roles and lead the match.
                  </p>
                </div>
                <form onSubmit={handleCreateRoom}>
                  <button type="submit" className="btn btn-success w-100 fw-semibold py-2">
                    Create New Room (Become Narrator)
                  </button>
                </form>
              </div>
            </div>

          </div>}
        </section>
      ) : (

        /* --- VIEW 2: Active Room --- */
        <section id="active-room" className="container my-5">
          <div className="text-center mb-4">
            <h2 className="display-6">Room Code: <span className="text-warning fw-bold">{activeRoomCode}</span></h2>
            
            {/* Subtle Sub-header: Third-Party API Whisper */}
            <div className="text-white-50 small fst-italic mt-2 px-3">
              "{whisper}"
            </div>

          </div>

          {/* Connected Players Card */}
          <div id="live-players" className="card shadow-sm border-secondary mb-5">
            <div className="card-header border-secondary text-center py-3">
              <h3 className="h4 mb-1">Connected Players ({players.length})</h3>
            </div>
            
            <ul className="list-group list-group-flush fs-5">
              {players.map((player) => {
                const isCurrentPlayer = player.id === sessionId;
                return (
                  <li key={player.id} className={`list-group-item text-light py-3 border-secondary d-flex align-items-center justify-content-between ${isCurrentPlayer ? 'current-player-row' : 'bg-transparent'}`}>
                    <div className="d-flex align-items-center">
                      {/* DiceBear Avatar Endpoint */}
                      <img 
                        src={`https://api.dicebear.com/10.x/notionists-neutral/svg?seed=${player.name}`} 
                        alt={`${player.name} avatar`} 
                        width="60" 
                        height="60" 
                        className="rounded-circle me-3 bg-dark border border-secondary p-1"
                      />
                      <div>
                        <span className="fw-semibold">{player.name}</span>
                        {player.isNarrator && <span className="badge bg-success ms-2">Narrator</span>}
                      </div>
                    </div>
                    <div className="d-flex align-items-center gap-2">
                      {isCurrentPlayer && <button type="button" className="btn btn-outline-light btn-sm" onClick={handleLeaveRoom} aria-label={`Leave the room as ${player.name}`}>Leave</button>}
                      {isNarrator && !player.isNarrator && <button type="button" className="btn btn-outline-danger btn-sm" onClick={() => handleKickPlayer(player.id)} aria-label={`Remove ${player.name} from the room`}>Kick</button>}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Narrator Role Setup - ONLY rendered if host */}
          {isNarrator && (
            <div id="host-controls" className="card shadow-sm border-secondary p-3">
              <h3 className="h5 card-title border-bottom border-secondary pb-2 mb-2">Narrator Role Setup (Host Only)</h3>

              <form onSubmit={handleStartGame}>
                <div className="mb-3">
                  <div className="d-flex justify-content-between align-items-center mb-2">
                    <span className="small text-white-50 mb-0">Select Role Quantities</span>
                    <span className={`role-total-count small fw-bold ${hasRoleMismatch ? 'text-warning' : 'text-success'}`}>
                      Total: {totalRoles} / {playingPlayers.length} Players
                    </span>
                  </div>

                  {/* Compact Vertical Stack of Role Steppers */}
                  <div className="row g-2">
                    
                    {/* Mafia Stepper */}
                    <div className="col-12">
                      <div className="role-stepper-row bg-dark px-3 py-2 rounded border border-secondary d-flex justify-content-between align-items-center">
                        <span className="text-light small fw-semibold">Werewolves</span>
                        <div className="role-count-control">
                          <button 
                            type="button" 
                            className="btn role-stepper-button role-stepper-decrease"
                            onClick={() => handleCountChange('mafia', -1, 1, 10)}
                          >
                            -
                          </button>
                          <input 
                            type="text" 
                            value={roleCounts.mafia} 
                            readOnly 
                            className="form-control text-center role-count-value"
                          />
                          <button 
                            type="button" 
                            className="btn role-stepper-button role-stepper-increase"
                            onClick={() => handleCountChange('mafia', 1, 1, 9)}
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Doctor Stepper */}
                    <div className="col-12">
                      <div className="role-stepper-row bg-dark px-3 py-2 rounded border border-secondary d-flex justify-content-between align-items-center">
                        <span className="text-light small fw-semibold">Doctor</span>
                        <div className="role-count-control">
                          <button 
                            type="button" 
                            className="btn role-stepper-button role-stepper-decrease"
                            onClick={() => handleCountChange('doctor', -1, 0, 1)}
                          >
                            -
                          </button>
                          <input 
                            type="text" 
                            value={roleCounts.doctor} 
                            readOnly 
                            className="form-control text-center role-count-value"
                          />
                          <button 
                            type="button" 
                            className="btn role-stepper-button role-stepper-increase"
                            onClick={() => handleCountChange('doctor', 1, 0, 1)}
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Seer Stepper */}
                    <div className="col-12">
                      <div className="role-stepper-row bg-dark px-3 py-2 rounded border border-secondary d-flex justify-content-between align-items-center">
                        <span className="text-light small fw-semibold">Seer</span>
                        <div className="role-count-control">
                          <button 
                            type="button" 
                            className="btn role-stepper-button role-stepper-decrease"
                            onClick={() => handleCountChange('detective', -1, 0, 4)}
                          >
                            -
                          </button>
                          <input 
                            type="text" 
                            value={roleCounts.detective} 
                            readOnly 
                            className="form-control text-center role-count-value"
                          />
                          <button 
                            type="button" 
                            className="btn role-stepper-button role-stepper-increase"
                            onClick={() => handleCountChange('detective', 1, 0, 5)}
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Villager Stepper */}
                    <div className="col-12">
                      <div className="role-stepper-row bg-dark px-3 py-2 rounded border border-secondary d-flex justify-content-between align-items-center">
                        <span className="text-light small fw-semibold">Villagers</span>
                        <div className="role-count-control">
                          <button 
                            type="button" 
                            className="btn role-stepper-button role-stepper-decrease"
                            onClick={() => handleCountChange('villager', -1, 1, 20)}
                          >
                            -
                          </button>
                          <input 
                            type="text" 
                            value={roleCounts.villager} 
                            readOnly 
                            className="form-control text-center role-count-value"
                          />
                          <button 
                            type="button" 
                            className="btn role-stepper-button role-stepper-increase"
                            onClick={() => handleCountChange('villager', 1, 1, 20)}
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </div>

                  </div>
                </div>

                {/* Validation Warning / Info Message */}
                {hasRoleMismatch && (
                  <div className="alert alert-warning py-1 px-2 small text-center mb-2" role="alert">
                    ⚠️ Total roles ({totalRoles}) must match players ({playingPlayers.length})!
                  </div>
                )}

                <button 
                  type="submit" 
                  disabled={hasRoleMismatch}
                  className={`start-game-button btn w-100 fw-semibold py-2 ${hasRoleMismatch ? 'btn-secondary' : 'btn-danger'}`}
                >
                  {hasRoleMismatch ? 'Match Counts To Start' : 'Start Game'}
                </button>
              </form>
            </div>
          )}
        </section>
      )}
    </main>
  );
}
