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
  const roomCode = lobbyData.roomCode || '';
  const isReturningToLobbyRef = useRef(false);

  useEffect(() => {
    const sessionId = sessionStorage.getItem(LOBBY_SESSION_ID_KEY);
    if (roomCode && sessionId) notifier.setReconnectInfo(roomCode, sessionId);
    return () => {
      notifier.clearReconnectInfo();
      if (!isReturningToLobbyRef.current) {
        notifier.broadcastEvent({ type: 'disconnectFromGame' });
      }
    };
  }, [roomCode]);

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
          won: didWin,
          role: role.name,
        }),
      });
      if (!response.ok) {
        throw new Error(`Stats request failed with status ${response.status}`);
      }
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
    <main className="container-fluid flex-grow-1 game-page">

      {/* Phase & Room Header Banner */}
      <div className="game-room-header d-flex justify-content-between align-items-center border rounded p-3 mb-4">
        <div className="game-room-identity">
          <div className="game-room-player">{currentPlayerName}</div>
          <div className="game-room-code">Room Code: <strong>#{roomCode}</strong></div>
        </div>
        <div>
          <span className={`game-phase-badge badge fs-6 px-3 py-2 ${
            phase.includes('Night') ? 'bg-info text-dark' :
            phase.includes('Voting') ? 'bg-danger text-white' :
            'bg-warning text-dark'
          }`}>
            {phase}
          </span>
        </div>
      </div>

      {/* GAME OVER BANNER */}
      {winner && (() => {
        const isTownWin = String(winner).trim().toLowerCase().startsWith('town');
        const didPlayerWin = role
          ? (isTownWin ? role.name !== 'Werewolf' : role.name === 'Werewolf')
          : false;

        return (
          <div className={`game-winner-banner text-center my-3 ${isTownWin ? 'town-winner' : 'werewolf-winner'}`} role="alert">
            <h2 className="game-winner-title fw-bold mb-2">
              {isTownWin ? 'Town Wins!' : 'Werewolves Win!'}
            </h2>
            {isNarrator ? (
              <button className="btn btn-primary fw-bold px-4" onClick={handleReturnToLobby}>
                Return to Lobby 🔄
              </button>
            ) : (
              <div className="game-player-result">
                <p className="mb-2">
                  Your role: <strong>{role?.name || 'Unknown'}</strong>
                </p>
                <p className={`game-result-outcome ${didPlayerWin ? 'result-win' : 'result-loss'}`}>
                  {role ? (didPlayerWin ? 'Your team won!' : 'Your team lost.') : 'Your role information is unavailable.'}
                </p>
                <p className="text-muted fst-italic mb-0">Waiting for host to return to lobby...</p>
              </div>
            )}
          </div>
        );
      })()}

      {/* ALIVE PLAYER: Secret Role Reveal & Reference Guide */}
      {!winner && !isNarrator && !isDead && (
        <section id="role-reveal" className="card bg-dark text-light border-secondary shadow p-4 mb-4 text-center game-panel">
          <h2 className="h5 text-uppercase tracking-wide text-white-50 mb-1">Your Secret Role</h2>
          <p className="small text fst-italic mb-3">Keep your screen hidden from others!</p>

          <div className="card-container role-card-container mx-auto p-4 border border-secondary rounded shadow-sm secret-role-container">
            {/* Button View Panel */}
            <div className={`secret-role-panel ${isRevealed ? 'button-panel-hidden' : 'secret-role-panel-visible'}`}>
              <button 
                type="button" 
                className="btn btn-outline-warning py-3 fw-bold fs-5 w-100 role-toggle-btn"
                onClick={() => setIsRevealed(true)}
              >
                Tap to Reveal Card
              </button>
            </div>

            {/* Revealed Role Details Panel */}
            <div className={`revealed-role mt-2 secret-role-panel ${isRevealed ? 'secret-role-panel-visible' : 'details-panel-hidden'}`}>
              <h3 className={`display-5 fw-bold ${role?.color || 'text-danger'} mb-2`}>
                {role?.name}
              </h3>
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
          <details className="role-guide mt-4">
            <summary className="role-guide-toggle">Role Guide <span aria-hidden="true">+</span></summary>
            <div className="role-guide-content border border-secondary rounded p-3 bg-black bg-opacity-40 mt-2">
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
          </details>
        </section>
      )}

      {/* NARRATOR VIEW */}
      {!winner && isNarrator && (
        <section id="narrator-view" className="card bg-dark text-light border-secondary shadow p-4 mb-4 game-panel">
          <div className="d-flex justify-content-between align-items-center mb-3 border-bottom border-secondary pb-2">
            <h2 className="h4 mb-0">Narrator Controls</h2>
          </div>

          <details className="role-guide narrator-guide mb-3">
            <summary className="role-guide-toggle">Narrator Guide <span aria-hidden="true">+</span></summary>
            <div className="role-guide-content narrator-guide-content border border-secondary rounded p-3 bg-black bg-opacity-40 mt-2">
              <div className="narrator-guide-section">
                <h3>Night</h3>
                <p>With everyone else’s eyes closed, privately call each role one at a time and separately: Werewolves, Doctor, then Seer. Give each role time to make its choice without the others seeing or hearing it.</p>
                <p className="mb-0">Wait until morning to use <strong>Eliminate</strong>. First check whether the Doctor saved the target; if so, announce that no one died. This avoids an early death screen and keeps the result suspenseful.</p>
              </div>
              <div className="narrator-guide-section">
                <h3>Doctor</h3>
                <p className="mb-0">Wake the Doctor alone after the Werewolves, and have them silently choose one person to protect. They may protect one person each night. In a one-Werewolf-versus-one-Town-player endgame, they cannot protect themselves to prevent the Werewolf win. Keep the choice secret until morning; if it stopped the attack, announce that no one died.</p>
              </div>
              <div className="narrator-guide-section">
                <h3>Seer</h3>
                <p className="mb-0">Wake the Seer alone each night and have them silently point to one player. Check that player’s role in <strong>Dealt Roles</strong>, then signal privately whether they are a Werewolf or Town—for example, with a nod or finger signal. Don’t say the result aloud.</p>
              </div>
              <div className="narrator-guide-section">
                <h3>Day</h3>
                <p>Announce the night result, allow discussion, then open voting. Close voting when everyone has voted and use the tally to help decide whom to eliminate.</p>
                <p className="mb-0">Votes are a guide for you; they do not eliminate anyone automatically. Use <strong>Eliminate</strong> to record the player you choose.</p>
              </div>
              <div className="narrator-guide-section narrator-guide-wins">
                <h3>How a match ends</h3>
                <p className="mb-0">The Town wins when all Werewolves are eliminated. The Werewolves win when their living number is equal to or greater than the living Town players, including the Doctor and Seer.</p>
              </div>
            </div>
          </details>

          <div>
            <div className="fw-bold text-uppercase small mb-2 text-white-50">Phase Actions</div>
            <div className="narrator-phase-actions mb-3">
              <button
                type="button"
                className="btn phase-action-btn night-action"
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
                className="btn phase-action-btn day-action"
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

          <div className="narrator-manual-actions mb-3">
            <h3 className="h6 mb-2">Manual Actions</h3>
            <form onSubmit={(e) => { e.preventDefault(); handleEliminate(); }}>
              <div className="narrator-eliminate-control">
                <select id="kill-player" className="form-select" value={eliminateTarget} onChange={(e) => setEliminateTarget(e.target.value)} aria-label="Select a player to eliminate">
                  <option value="">Select a player...</option>
                  {allPlayers.filter(player => !eliminatedPlayers.includes(player)).map(player => <option key={player} value={player}>{player}</option>)}
                </select>
                <button type="submit" className="btn eliminate-action">Eliminate</button>
              </div>
            </form>
            <div className="narrator-voting-control mt-2">
              <span className={`voting-state ${phase.includes('Night') ? 'is-closed' : votingOpen ? 'is-open' : 'is-closed'}`}>{phase.includes('Night') ? 'Voting closed at night' : votingOpen ? 'Voting open' : 'Voting closed'}</span>
              {phase.includes('Day') && <button type="button" className={`btn voting-action ${votingOpen ? 'is-open' : ''}`} onClick={() => { const nextOpen = !votingOpen; setVotingOpen(nextOpen); notifier.broadcastEvent('setVotingOpen', { roomCode, votingOpen: nextOpen }); }}>{votingOpen ? 'Close Voting' : 'Open Voting'}</button>}
            </div>
            {eliminatedNotice && <div className="alert alert-danger py-2 px-3 small mt-2 mb-0" role="alert"><em>{eliminatedNotice}</em></div>}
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

        </section>
      )}

      {/* ALIVE PLAYER VOTING SECTION (Only visible during the Day) */}
      {!winner && !isNarrator && !isDead && phase.includes('Day') && (
        <section id="alive-view" className="card bg-dark text-light border-secondary shadow p-4 mb-4 game-panel">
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
            <div className="day-vote-options mb-2">
              <div className="day-vote-grid">
                {alivePlayers.map(player => (
                  <button 
                    key={player}
                    type="button" 
                    className="btn day-vote-card"
                    onClick={() => handleVote(player)}
                  >
                    <span className="day-vote-marker" aria-hidden="true">✦</span>
                    <span>{player}</span>
                  </button>
                ))}
              </div>
              <div className="day-vote-skip">
                <button 
                  type="button" 
                    className="btn day-vote-card skip-vote-card"
                  onClick={() => handleVote('Skip')}
                >
                  <span className="day-vote-marker" aria-hidden="true">—</span>
                  <span>Skip Vote</span>
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* SHARED LIVE TALLY BOARD (Visible to Everyone During Day) */}
      {!winner && phase.includes('Day') && (
        <div id="live-tally" className="card bg-dark text-light border-secondary shadow p-4 mb-4 game-panel">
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
      {!winner && !isNarrator && isDead && (
        <section id="dead-view" className="card bg-dark text-light border-danger shadow-lg p-4 p-md-5 mb-4 text-center game-panel">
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
