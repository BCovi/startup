import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import './home.css';

export function Home({ onAuthenticated, onLoggedOut }) {
  const navigate = useNavigate();
  // State for username/email input
  const [userNameInput, setUserNameInput] = useState('');
  // State for password input
  const [password, setPassword] = useState('');
  // State to track whether the user clicked Login or Create Account
  const [isCreatingAccount, setIsCreatingAccount] = useState(false);
  // State for error messages
  const [displayError, setDisplayError] = useState(null);
  // State for the currently authenticated user loaded from localStorage
  const [userName, setUserName] = useState(localStorage.getItem('userName') || '');

  // Start with an empty array so it proves the backend fetch is working
  const [leaderboardData, setLeaderboardData] = useState([]);

  // Hook into backend authentication endpoints
  const handleAuth = async (e) => {
    e.preventDefault();
    if (!userNameInput || !password) return;

    const endpoint = isCreatingAccount ? '/api/auth/create' : '/api/auth/login';
    
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: userNameInput, password: password }),
      });

      if (response.status === 200 || response.status === 201) {
        localStorage.setItem('userName', userNameInput);
        setUserName(userNameInput);
        onAuthenticated?.(userNameInput);
        setDisplayError(null);
      } else {
        const body = await response.json();
        setDisplayError(`⚠️ Error: ${body.msg}`);
      }
    } catch (err) {
      setDisplayError('⚠️ Network error connecting to backend.');
    }
  };

  // Hook into backend logout endpoint
  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'DELETE' });
    } catch (err) {
      // Ignore network errors on logout
    } finally {
      localStorage.removeItem('userName');
      setUserName('');
      onLoggedOut?.();
      setUserNameInput('');
      setPassword('');
    }
  };

  
  // Fetch leaderboard data from the backend service on load
  useEffect(() => {
  fetch('/api/stats')
    .then((res) => {
      if (!res.ok) {
        throw new Error('Failed to fetch leaderboard');
      }
      return res.json();
    })
    .then((data) => {
      setLeaderboardData(data);
    })
    .catch(() => {
      setDisplayError('⚠️ Unable to load leaderboard data from the server.');
    });
}, []);

  return (
    <main>
      {/* <!-- Login / Auth Section --> */}
      <section id="authentication" className="container my-5 d-flex justify-content-center">
        <div className={`card shadow-sm border-secondary p-4 text-center ${userName ? 'home-portal-card' : 'home-auth-card'}`}>
          {!userName && (
            <>
              <h1 className="auth-heading">Welcome to Nightfall</h1>
              <p className="auth-subtitle">Sign in or create an account to gather your players.</p>
            </>
          )}
          
          {displayError && <div className="alert alert-danger py-2">{displayError}</div>}

          {!userName ? (
            <form onSubmit={handleAuth}>
              <div className="mb-3 text-start">
                <label htmlFor="userName" className="form-label">Email / Username:</label>
                <input 
                  type="text" 
                  className="form-control"
                  id="userName" 
                  placeholder="your@email.com" 
                  value={userNameInput}
                  onChange={(e) => { setUserNameInput(e.target.value); setDisplayError(null); }} // <--- Added setDisplayError(null)
                  required 
                />
              </div>
              <div className="mb-3 text-start">
                <label htmlFor="password" className="form-label">Password:</label>
                <input 
                  type="password" 
                  className="form-control"
                  id="password" 
                  placeholder="password" 
                  value={password}
                  onChange={(e) => { setPassword(e.target.value); setDisplayError(null); }} // <--- Added setDisplayError(null)
                  required 
                />
              </div>
              <div className="d-flex gap-2 justify-content-center my-3 auth-actions">
                <button 
                  type="submit" 
                  className="btn btn-primary px-4"
                  onClick={() => setIsCreatingAccount(false)}
                >
                  Login
                </button>
                <button 
                  type="submit" 
                  className="btn btn-outline-secondary"
                  onClick={() => setIsCreatingAccount(true)}
                >
                  Create Account
                </button>
              </div>
            </form>
          ) : (
            <div className="home-portal-content">
              <h1 className="portal-heading">Welcome back</h1>
              <div className="portal-display-name">{userName.split('@')[0]}</div>
              <div className="portal-account">{userName}</div>
              <div className="portal-divider" />
              <p className="portal-message">Your table is waiting in the village.</p>
              <div className="d-grid gap-2 mt-4">
                <button className="btn btn-primary portal-lobby-button" onClick={() => navigate('/lobby')}>
                  Enter the Lobby
                </button>
                <button className="btn btn-link portal-logout-button" onClick={handleLogout}>
                  Sign out
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      <hr/>

      {/* <!-- Global Leaderboard Section --> */}
      <section id="global-leaderboard" className="container my-5">
        <div className="card shadow-sm border-secondary p-4 leaderboard-card">
          <h2 className="leaderboard-heading text-center">Global Leaderboard</h2>
          <p className="leaderboard-subtitle text-center mb-1">
            Top players across all hosted matches:
          </p>
          <p className="leaderboard-note small text-center mb-4">
            <i>(Pulled from Database)</i>
          </p>
          
          <div className="table-responsive">
            <table className="table table-dark table-striped table-hover align-middle text-nowrap mb-0 leaderboard-table">
              <thead className="table-dark">
                <tr>
                  <th scope="col">Rank</th>
                  <th scope="col">Player</th>
                  <th scope="col">Wins</th>
                  <th scope="col">Games</th>
                  <th scope="col">Win Rate</th>
                </tr>
              </thead>
              <tbody>
                {leaderboardData.length > 0 ? (
                  leaderboardData.map((row, index) => (
                    <tr key={index}>
                      <td>{row.rank || index + 1}</td>
                      <td>{row.username || (row.email ? row.email.split('@')[0] : 'Player')}</td>
                      <td>{row.wins || 0}</td>
                      <td>{row.gamesPlayed ?? ((row.wins || 0) + (row.losses || 0))}</td>
                      <td>{row.winRate !== undefined ? `${row.winRate}%` : 'N/A'}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan="5" className="text-center text-white-50 py-3">
                      No match stats recorded on the server yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </main>
  );
}
