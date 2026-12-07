import React, { useState, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import './game.css';
import { notifier } from '../GameNotifier';

const LOBBY_SESSION_ID_KEY = 'nightfallLobbySessionId';
const LOBBY_ROOM_CODE_KEY = 'nightfallLobbyRoomCode';
const DAY_PHASE = 'Day Phase \u2600\uFE0F';

const ROLE_DETAILS = {
  Werewolf: {
    name: 'Werewolf',
    icon: '🐺',
    color: 'text-danger',
    goal: 'Eliminate the town without getting caught.',
  },
  Doctor: {
    name: 'Doctor',
    icon: '🩺',
    color: 'text-success',
    goal: 'Protect one player each night from attack.',
  },
  Seer: {
    name: 'Seer',
    icon: '🔮',
    color: 'text-info',
    goal: 'Inspect one player each night to learn their role.',
  },
  Villager: {
    name: 'Villager',
    icon: '🙋',
    color: 'text-light',
    goal: 'Find and vote out all Werewolves.',
  },
};

function toRoleName(rawRole) {
  if (!rawRole) return null;
  const normalized = String(rawRole).trim().toLowerCase();
  if (normalized === 'mafia' || normalized === 'werewolf') return 'Werewolf';
  if (normalized === 'doctor') return 'Doctor';
  if (normalized === 'detective' || normalized === 'seer') return 'Seer';
  if (normalized === 'villager') return 'Villager';
  return ROLE_DETAILS[rawRole] ? rawRole : null;
}

export function Game() {
  const location = useLocation();
  const navigate = useNavigate();
  const [lobbyReturnPayload, setLobbyReturnPayload] = useState(null);
  const lobbyData = location.state || {};
  const isReturningToLobbyRef = useRef(false);

  useEffect(() => {
    return () => {
      if (!isReturningToLobbyRef.current) {
        notifier.broadcastEvent({ type: 'disconnectFromGame' });
      }
    };
  }, []);

  useEffect(() => {
    if (!lobbyReturnPayload) return;
    navigate('/lobby', {
      state: {
        resumeRoom: lobbyReturnPayload,
      },
    });
  }, [lobbyReturnPayload, navigate]);

  const [isNarrator, setIsNarrator] = useState(Boolean(lobbyData.isNarrator));
  const [phase, setPhase] = useState(lobbyData.phase || DAY_PHASE);
  const [role, setRole] = useState(null);
  const [isRevealed, setIsRevealed] = useState(false);
  const [eliminateTarget, setEliminateTarget] = useState('');
  const [eliminatedNotice, setEliminatedNotice] = useState(lobbyData.eliminatedNotice || '');
  const [eliminatedPlayers, setEliminatedPlayers] = useState(lobbyData.eliminatedPlayers || []);
  const [winner, setWinner] = useState(lobbyData.winner || null);

  const roomCode = lobbyData.roomCode || '';
  const allPlayers = (lobbyData.players || [])
    .filter((p) => !p.isNarrator)
    .map((p) => p.name);
  const roleCounts = lobbyData.roleCounts || { mafia: 1, doctor: 1, detective: 0, villager: 1 };
  const currentPlayerName = lobbyData.playerName || allPlayers[0] || '';

  const playerRoles = Object.fromEntries(
    Object.entries(lobbyData.assignedRoles || {})
      .map(([playerName, rawRole]) => [playerName, toRoleName(rawRole)])
      .filter(([, roleName]) => Boolean(roleName))
  );

  const alivePlayers = allPlayers.filter(player => !eliminatedPlayers.includes(player));
  const isDead = eliminatedPlayers.includes('You') || eliminatedPlayers.includes(currentPlayerName);
  // Voting states (dynamically initialized for all lobby players)
  const [votes, setVotes] = useState(() => {
    if (lobbyData.votes) return lobbyData.votes;
    const initial = { Skip: 0 };
    allPlayers.forEach((name) => {
      initial[name] = 0;
    });
    return initial;
  });

  const [userVote, setUserVote] = useState(lobbyData.yourVote || null);
  const [votingOpen, setVotingOpen] = useState(Boolean(lobbyData.votingOpen));
  const [votingClosed, setVotingClosed] = useState(false);
  const hasSavedResultRef = useRef(false);

  const saveGameResult = async (winningTeam) => {
    console.log('Triggering saveGameResult:', winningTeam, role?.name);
    if (!role?.name || !winningTeam || hasSavedResultRef.current) return;

    hasSavedResultRef.current = true;
    const isWerewolf = role.name === 'Werewolf';
    const didWin =
      (winningTeam === 'Werewolves' && isWerewolf) ||
      (winningTeam === 'Town' && !isWerewolf);

    try {
      const response = await fetch('/api/stats', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: localStorage.getItem('userName'),
          won: didWin,
          role: role.name,
        }),
      });
      console.log('POST /api/stats status:', response.status);
    } catch (err) {
      hasSavedResultRef.current = false;
      console.error('Failed to save game stats:', err);
    }
  };

  // Win condition checker
  const checkWinCondition = (currentEliminated = []) => {
    const combinedRoles = { ...playerRoles };
    if (currentPlayerName && role?.name) {
      combinedRoles[currentPlayerName] = role.name;
    }

    const roleEntries = Object.entries(combinedRoles);
    if (roleEntries.length === 0) return;

    const werewolves = roleEntries
      .filter(([, r]) => r === 'Werewolf')
      .map(([name]) => name);
    const aliveWerewolves = werewolves.filter(
      (w) => !currentEliminated.includes(w)
    );

    if (werewolves.length > 0 && aliveWerewolves.length === 0) {
      setWinner('Town 🏆 (All Werewolves eliminated!)');
      saveGameResult('Town');
      return;
    }

    const town = roleEntries
      .filter(([, r]) => r !== 'Werewolf')
      .map(([name]) => name);
    const aliveTown = town.filter((t) => !currentEliminated.includes(t));

    if (aliveWerewolves.length > 0 && aliveWerewolves.length >= aliveTown.length) {
      setWinner('Werewolves 🐺 (They have overtaken the town!)');
      saveGameResult('Werewolves');
    }
  };


  const handleReturnToLobby = () => {
    if (!isNarrator) return;
    notifier.broadcastEvent({
      type: 'returnToLobby',
      roomCode,
    });
  };

  // Voting handler (sends vote to server; live tally comes back via gameState)
  const handleVote = (target) => {
    if (!votingOpen || userVote || isNarrator || isDead) return;
    setUserVote(target);
    notifier.broadcastEvent('castVote', {
      roomCode,
      target,
    });
  };

  const handleEliminate = () => {
    if (!eliminateTarget || !isNarrator) return;
    notifier.broadcastEvent('eliminatePlayer', {
      roomCode,
      target: eliminateTarget,
    });
    setEliminateTarget('');
  };

  useEffect(() => {
    const handleGameEvent = (event) => {
      if (!event || !event.type) return;

      if (event.type === 'returnToLobby') {
        setWinner(null);
        setRole(null);
        setIsRevealed(false);
        setEliminatedPlayers([]);
        setEliminatedNotice('');
        setVotes({});
        setUserVote(null);
        setVotingOpen(false);
        setPhase('Day Phase ☀️');
        hasSavedResultRef.current = false;
        isReturningToLobbyRef.current = true;

        setLobbyReturnPayload({
          roomCode: event.roomCode,
          narratorName: event.narratorName,
          players: event.players || [],
          roleCounts: event.roleCounts,
        });
        return;
      }

      if (event.type === 'rejoinedGame') {
        if (event.roomCode !== roomCode) return;
        setIsNarrator(event.narratorName === currentPlayerName);
        const restoredRole = toRoleName(event.yourRole);
        setRole(restoredRole ? ROLE_DETAILS[restoredRole] : null);
        if (typeof event.phase === 'string') setPhase(event.phase);
        setVotingOpen(Boolean(event.votingOpen));
        setVotes(event.votes || {});
        setUserVote(event.yourVote || null);
        setEliminatedPlayers(event.eliminatedPlayers || []);
        setEliminatedNotice(event.eliminatedNotice || '');
        setWinner(event.winner || null);
        return;
      }

      if (event.type === 'gameState') {
        if (roomCode && event.roomCode && event.roomCode !== roomCode) return;

        if (typeof event.phase === 'string') {
          setPhase(event.phase);
          if (event.phase === 'Night Phase 🌙') {
            setUserVote(null);
          }
        }
        if (typeof event.votingOpen === 'boolean') {
          setVotingOpen((prevOpen) => {
            if (!prevOpen && event.votingOpen) {
              setUserVote(null);
            }
            return event.votingOpen;
          });
        }
        if (event.votes && typeof event.votes === 'object') {
          setVotes(event.votes);
        }
        if (Array.isArray(event.eliminatedPlayers)) {
          setEliminatedPlayers(event.eliminatedPlayers);
        }
        if (typeof event.eliminatedNotice === 'string') {
          setEliminatedNotice(event.eliminatedNotice);
        }
        if (typeof event.winner === 'string' && event.winner.trim() !== '') {
          setWinner(event.winner);
          const winningTeam = event.winner.startsWith('Werewolves')
            ? 'Werewolves'
            : event.winner.startsWith('Town')
              ? 'Town'
              : null;
          if (winningTeam) {
            saveGameResult(winningTeam);
          }
        }
      } else if (event.type === 'voteAccepted') {
        setUserVote(event.target || null);
      }
    };

    notifier.addHandler(handleGameEvent);
    return () => {
      notifier.removeHandler(handleGameEvent);
    };
  }, [roomCode, role, currentPlayerName]);

  useEffect(() => {
    const navigation = performance.getEntriesByType('navigation')[0];
    if (navigation?.type !== 'reload' || !roomCode) return;
    const sessionId = sessionStorage.getItem(LOBBY_SESSION_ID_KEY);
    if (!sessionId) return;
    sessionStorage.setItem(LOBBY_ROOM_CODE_KEY, roomCode);
    notifier.broadcastEvent({ type: 'rejoinLobby', roomCode, sessionId });
  }, [roomCode]);

  // Randomly assign a role on initial component mount
  useEffect(() => {
    const serverRoleName = toRoleName(lobbyData.yourRole);
    if (serverRoleName) {
      setRole(ROLE_DETAILS[serverRoleName]);
    }
  }, [lobbyData.yourRole]);

  return (
    <main className="container-fluid flex-grow-1">

      {/* GAME OVER BANNER */}
      {winner && (() => {
        const isTownWin = String(winner).trim().toLowerCase().startsWith('town');

        return (
          <div className="alert alert-warning text-center shadow my-3" role="alert">
            <h2 className="fw-bold mb-2">
              {isTownWin ? '🏆 Town Wins!' : '🐺 Werewolves Win!'}
            </h2>
            <p className="mb-3">
              {winner}
            </p>
            {isNarrator ? (
              <button className="btn btn-primary fw-bold px-4" onClick={handleReturnToLobby}>
                Return to Lobby 🔄
              </button>
            ) : (
              <p className="text-muted fst-italic mb-0">
                Waiting for host to return to lobby...
              </p>
            )}
          </div>
        );
      })()}

      {/* Phase & Room Header Banner */}
      <div className="d-flex justify-content-between align-items-center bg-black bg-opacity-40 border border-secondary rounded p-3 mb-4 shadow-sm">
        <div>
          <h1 className="h4 mb-0 fw-bold">Game Room: <span className="text-success">Active</span></h1>
          <small className="text-white-50">Room Code: #{roomCode}</small>
          <div className="small text-white-50">You are: <strong className="text-light">{currentPlayerName}</strong></div>
        </div>
        <div>
          <span className={`badge fs-6 px-3 py-2 border border-light-subtle shadow-sm ${
            phase.includes('Night') ? 'bg-info text-dark' :
            phase.includes('Voting') ? 'bg-danger text-white' :
            'bg-warning text-dark'
          }`}>
            {phase}
          </span>
        </div>
      </div>

      {/* ALIVE PLAYER: Secret Role Reveal & Reference Guide */}
      {!isNarrator && !isDead && (
        <section id="role-reveal" className="card bg-dark text-light border-secondary shadow p-4 mb-4 text-center">
          <h2 className="h5 text-uppercase tracking-wide text-white-50 mb-1">Your Secret Role</h2>
          <p className="small text fst-italic mb-3">Keep your screen hidden from others!</p>

          <div className="card-container mx-auto p-4 border border-secondary rounded bg-black bg-opacity-50 shadow-sm secret-role-container">
            {/* Button View Panel */}
            <div className={`secret-role-panel ${isRevealed ? 'button-panel-hidden' : 'secret-role-panel-visible'}`}>
              <button 
                type="button" 
                className="btn btn-outline-warning py-3 fw-bold fs-5 w-100 role-toggle-btn"
                onClick={() => setIsRevealed(true)}
              >
                👁️ Tap to Reveal Card
              </button>
            </div>

            {/* Revealed Role Details Panel */}
            <div className={`revealed-role mt-2 secret-role-panel ${isRevealed ? 'secret-role-panel-visible' : 'details-panel-hidden'}`}>
              <div className="text-uppercase small text-white-50 mb-1">You are a</div>
              <h3 className={`display-5 fw-bold ${role?.color || 'text-danger'} mb-2`}>
                {role?.name} {role?.icon}
              </h3>
              <p className="card-text text-white-50 fs-6 mb-3">
                <strong>Goal:</strong> {role?.goal}
              </p>
              <button 
                type="button" 
                className="btn btn-sm btn-outline-secondary mt-2"
                onClick={() => setIsRevealed(false)}
              >
                Hide Card
              </button>
            </div>
          </div>

          {/* ROLE REFERENCE GUIDE */}
          <div className="border border-secondary rounded p-3 bg-black bg-opacity-40 mb-4 mt-4">
            <h4 className="h6 text-white-50 text-uppercase fw-bold mb-3 border-bottom border-secondary pb-2">
              Role Guide (for later reference)
            </h4>
            <div className="row g-2 text-start small">
              <div className="col-6 col-md-3">
                <div className="p-2 border border-secondary rounded bg-dark h-100 d-flex flex-column justify-content-between">
                  <div className="fw-bold text-light">Villager 🙋</div>
                  <div className="text-white-50 extra-small mt-1">Find and vote out all Werewolves.</div>
                </div>
              </div>
              <div className="col-6 col-md-3">
                <div className="p-2 border border-secondary rounded bg-dark h-100 d-flex flex-column justify-content-between">
                  <div className="fw-bold text-danger">Werewolf 🐺</div>
                  <div className="text-white-50 extra-small mt-1">Eliminate the town without getting caught.</div>
                </div>
              </div>
              <div className="col-6 col-md-3">
                <div className="p-2 border border-secondary rounded bg-dark h-100 d-flex flex-column justify-content-between">
                  <div className="fw-bold text-success">Doctor 🩺</div>
                  <div className="text-white-50 extra-small mt-1">Protect one player each night from attack.</div>
                </div>
              </div>
              <div className="col-6 col-md-3">
                <div className="p-2 border border-secondary rounded bg-dark h-100 d-flex flex-column justify-content-between">
                  <div className="fw-bold text-info">Seer 🔮</div>
                  <div className="text-white-50 extra-small mt-1">Inspect one player each night to learn their role.</div>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* NARRATOR VIEW */}
      {isNarrator && (
        <section id="narrator-view" className="card bg-dark text-light border-secondary shadow p-4 mb-4">
          <div className="d-flex justify-content-between align-items-center mb-3 border-bottom border-secondary pb-2">
            <h2 className="h4 mb-0">Narrator Controls</h2>
            <span className="badge bg-secondary">Host View</span>
          </div>

          <div className="mb-3 d-flex align-items-center justify-content-between px-3 py-2 bg-dark border border-secondary rounded">
            <span className="text-white-50 small">Current Phase:</span>
            <span className={`badge fs-6 px-3 py-2 ${
              phase.includes('Night') ? 'bg-info text-dark' :
              phase.includes('Voting') ? 'bg-danger text-white' :
              'bg-warning text-dark'
            }`}>
              {phase}
            </span>
          </div>

          <div>
            <div className="fw-bold text-uppercase small mb-2 text-white-50">Phase Actions</div>
            <div className="d-grid gap-2 mb-4">
              <button
                type="button"
                className="btn btn-outline-info btn-sm"
                onClick={() => {
                  setPhase('Night Phase 🌙');
                  setVotingOpen(false);
                  setUserVote(null);
                  notifier.broadcastEvent('setPhase', {
                    roomCode,
                    phase: 'Night Phase 🌙',
                  });
                }}
              >
                Advance to Night
              </button>
              <button
                type="button"
                className="btn btn-outline-warning btn-sm"
                onClick={() => {
                  setPhase('Day Phase ☀️');
                  notifier.broadcastEvent('setPhase', {
                    roomCode,
                    phase: 'Day Phase ☀️',
                  });
                }}
              >
                Advance to Day
              </button>
            </div>


          </div>

          {Object.keys(playerRoles).length > 0 && (
            <div className="mb-4 p-3 rounded border border-secondary bg-black bg-opacity-40">
              <div className="d-flex justify-content-between align-items-center mb-2">
                <h3 className="h6 text-uppercase text-white-50 mb-0">Dealt Roles</h3>
                <span className="badge bg-secondary">Alive: {alivePlayers.length} / {allPlayers.length}</span>
              </div>
              <ul className="list-group list-group-flush">
                {Object.entries(playerRoles).map(([playerName, roleName]) => {
                  const info = ROLE_DETAILS[roleName] || ROLE_DETAILS.Villager;
                  return (
                    <li
                      key={playerName}
                      className="list-group-item bg-transparent text-light border-secondary d-flex justify-content-between align-items-center px-0 py-1 small"
                    >
                      <span>{playerName}{eliminatedPlayers.includes(playerName) && <span className="badge bg-danger ms-2">Dead</span>}</span>
                      <span className={`fw-bold ${info.color}`}>
                        {info.name} {info.icon}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          <h3 className="h5 mb-3 mt-4 border-bottom border-secondary pb-2">Manual Actions</h3>
          

          <form onSubmit={(e) => { e.preventDefault(); handleEliminate(); }}>
            <label htmlFor="kill-player" className="form-label text-white-50 small">Eliminate Player:</label>
            <div className="input-group">
              <select 
                id="kill-player" 
                className="form-select bg-dark text-light border-secondary" 
                value={eliminateTarget}
                onChange={(e) => setEliminateTarget(e.target.value)}
              >
                <option value="">Select a player...</option>
                {allPlayers
                  .filter(player => !eliminatedPlayers.includes(player))
                  .map(player => (
                    <option key={player} value={player}>{player}</option>
                  ))}
              </select>
              <button type="submit" className="btn btn-danger fw-bold px-4">Eliminate</button>
            </div>
            <div className="form-text text-white-50 small mt-1" style={{ fontSize: '0.8rem' }}>
              💡 <em>Hold night kills until morning reveals (allows for Doctor saves & storytelling suspense).</em>
            </div>
          </form>

          <div className="mt-3 pt-3 border-top border-secondary d-flex justify-content-between align-items-center">
            <div>
              <div className="fw-bold small text-white">Voting Status</div>
              <div className="text-white-50 small">
                {phase.includes('Night') ? 'Closed (Night Phase)' : votingOpen ? 'Voting is OPEN' : 'Voting is CLOSED'}
              </div>
            </div>
            {phase.includes('Day') && (
              <button type="button" className={`btn btn-sm ${votingOpen ? 'btn-danger' : 'btn-success'}`}
                onClick={() => {
                  const nextOpen = !votingOpen;
                  setVotingOpen(nextOpen);
                  notifier.broadcastEvent('setVotingOpen', { roomCode, votingOpen: nextOpen });
                }}>
                {votingOpen ? 'Close Voting' : 'Open Voting'}
              </button>
            )}
          </div>
          {eliminatedNotice && (
            <div className="alert alert-danger py-2 px-3 small mt-3 mb-0" role="alert">
              <em>{eliminatedNotice}</em>
            </div>
          )}
        </section>
      )}

      {/* ALIVE PLAYER VOTING SECTION (Only visible during the Day) */}
      {!isNarrator && !isDead && phase.includes('Day') && (
        <section id="alive-view" className="card bg-dark text-light border-secondary shadow p-4 mb-4">
          <div className="d-flex justify-content-between align-items-center mb-3 border-bottom border-secondary pb-2">
            <h2 className="h4 mb-0">Daytime Voting</h2>
          </div>

          {!votingOpen ? (
            <div className="alert alert-warning py-2 px-3 small mb-3" role="alert">
              ⏳ <em>Discussion in progress. Waiting for the narrator to open voting...</em>
            </div>
          ) : userVote ? (
            <div className="alert alert-success py-2 px-3 small mb-3" role="alert">
              ✅ <em>You voted for: <strong>{userVote}</strong>. Waiting for results...</em>
            </div>
          ) : (
            <p className="text-white-50 small mb-3">
              Select a player to cast your vote for elimination:
            </p>
          )}

          {votingOpen && !userVote && (
            <div className="mb-4">
              <div className="d-grid gap-2 d-sm-flex flex-wrap">
                {alivePlayers.map(player => (
                  <button 
                    key={player}
                    type="button" 
                    className="btn btn-outline-light flex-fill py-2 fw-semibold"
                    onClick={() => handleVote(player)}
                  >
                    {player}
                  </button>
                ))}
                <button 
                  type="button" 
                  className="btn btn-outline-secondary flex-fill py-2 fw-semibold"
                  onClick={() => handleVote('Skip')}
                >
                  SKIP VOTE
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* SHARED LIVE TALLY BOARD (Visible to Everyone During Day) */}
      {phase.includes('Day') && (
        <div id="live-tally" className="card bg-dark text-light border-secondary shadow p-4 mb-4">
          <div className="d-flex justify-content-between align-items-center mb-2">
            <h3 className="h6 mb-0 text-uppercase tracking-wide text-white-50">Live Vote Tally</h3>
            <span className={`badge border small ${
              votingOpen 
                ? 'bg-success text-white border-success' 
                : 'bg-secondary bg-opacity-25 text-white-50 border-secondary'
            }`}>
              {votingOpen ? '🟢 Voting Open' : '🔴 Voting Closed'}
            </span>
          </div>
          <ul className="list-group list-group-flush bg-transparent">
            {[...allPlayers]
              .sort((a, b) => (votes[b] || 0) - (votes[a] || 0))
              .filter(player => (votes[player] || 0) > 0)
              .map(player => (
                <li key={player} className="list-group-item bg-transparent text-light border-secondary d-flex justify-content-between align-items-center px-0 py-2">
                  <span>
                    <strong>{player}</strong> 
                    {eliminatedPlayers.includes(player) && <span className="text-danger small ms-1">(Eliminated)</span>}
                  </span>
                  <span className="badge bg-primary rounded-pill">{votes[player] || 0} {(votes[player] || 0) === 1 ? 'vote' : 'votes'}</span>
                </li>
            ))}

            {votes.Skip > 0 && (
              <li className="list-group-item bg-transparent text-light border-0 d-flex justify-content-between align-items-center px-0 py-2">
                <span className="text-white-50">Skip Vote</span>
                <span className="badge bg-secondary rounded-pill">{votes.Skip} {votes.Skip === 1 ? 'vote' : 'votes'}</span>
              </li>
            )}

            {allPlayers.every((p) => (votes[p] || 0) === 0) && (votes.Skip || 0) === 0 && (
              <li className="list-group-item bg-transparent text-light border-0 text-center py-2 text-white-50 small fst-italic">
                No votes cast yet this round...
              </li>
            )}
          </ul>
        </div>
      )}

      {/* DEAD / ELIMINATED PLAYER VIEW */}
      {!isNarrator && isDead && (
        <section id="dead-view" className="card bg-dark text-light border-danger shadow-lg p-4 p-md-5 mb-4 text-center">
          <div className="py-4 py-md-5">
            <h2 className="display-6 fw-bold text-danger text-uppercase mb-2">You Have Been Eliminated</h2>
            <div className="mb-4">
              <span className="badge bg-danger bg-opacity-25 text-danger border border-danger border-opacity-50 px-3 py-2 fs-6">
                Spectator Mode Active
              </span>
            </div>

            <div className="row justify-content-center">
              <div className="col-12 col-md-8 col-lg-6">
                <p className="text-white-50 fs-5 mb-4">
                  Silence! Dead players must remain quiet and may not vote or participate in town discussions.
                </p>

                {/* Past Role Reminder Card */}
                <div className="border border-secondary rounded p-3 bg-black bg-opacity-50 text-start">
                  <div className="text-white-50 small text-uppercase fw-semibold mb-1">Your Former Role</div>
                  <div className="pt-2 border-top border-secondary d-flex justify-content-between align-items-center">
                    <span className={`fw-bold ${role?.color || 'text-light'}`}>
                      {role?.name || 'Unknown'} {role?.icon}
                    </span>
                    <span className="text-white-50 small">Eliminated</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}
    </main>
  );
}
