import React, { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import 'bootstrap/dist/css/bootstrap.min.css';
import './app.css';

import { Home } from './home/home';
import { Lobby } from './lobby/lobby';
import { Game } from './game/game';
import { About } from './about/about';

function RequireAuth({ children, isSignedIn }) {
  if (!isSignedIn) {
    return <Navigate to="/" replace />;
  }
  return children;
}

function RequireStartedGame({ children, isSignedIn }) {
  const location = useLocation();
  const hasStartedGame =
    Boolean(location.state?.roomCode) &&
    Array.isArray(location.state?.players) &&
    location.state.players.length > 0;

  if (!isSignedIn) {
    return <Navigate to="/" replace />;
  }
  if (!hasStartedGame) {
    return <Navigate to="/lobby" replace />;
  }
  return children;
}

export default function App() {
  const [authChecked, setAuthChecked] = useState(false);
  const [authenticatedEmail, setAuthenticatedEmail] = useState('');

  useEffect(() => {
    let isCurrent = true;

    fetch('/api/auth/me')
      .then(async (response) => {
        if (!response.ok) throw new Error('No valid server session');
        return response.json();
      })
      .then((user) => {
        if (!isCurrent || !user.email) return;
        localStorage.setItem('userName', user.email);
        setAuthenticatedEmail(user.email);
      })
      .catch(() => {
        if (!isCurrent) return;
        localStorage.removeItem('userName');
        setAuthenticatedEmail('');
      })
      .finally(() => {
        if (isCurrent) setAuthChecked(true);
      });

    return () => {
      isCurrent = false;
    };
  }, []);

  if (!authChecked) {
    return (
      <div className="app bg-dark text-light d-flex min-vh-100 align-items-center justify-content-center">
        <p className="text-white-50 mb-0" role="status">Checking your sign-in...</p>
      </div>
    );
  }

  return (
    <BrowserRouter>
      {/* 1. Added flexbox classes (d-flex flex-column min-vh-100) to force the footer to the bottom of the screen */}
      <div className="app bg-dark text-light d-flex flex-column min-vh-100">
        
      <header className="sticky-top">
        <nav id="main-nav" className="navbar navbar-expand-lg navbar-dark bg-dark px-3">
          <div className="container-fluid">
            {/* 1. Changed <a> to <NavLink> and href to 'to' */}
            <NavLink className="navbar-brand" to="/">Nightfall</NavLink>
          
            <div className="navbar-nav ms-auto flex-row gap-3">
              {/* 2. Removed the hardcoded 'active' class (NavLink adds it automatically when you are on that page!) */}
              <NavLink className="nav-link" to="/">Home</NavLink>
              <NavLink className="nav-link" to="about">About</NavLink>
            </div>
          </div>
        </nav>
      </header>

        <Routes>
          <Route
            path='/'
            element={
              <Home
                onAuthenticated={setAuthenticatedEmail}
                onLoggedOut={() => setAuthenticatedEmail('')}
              />
            }
            exact
          />
          <Route
            path='/lobby'
            element={
              <RequireAuth isSignedIn={Boolean(authenticatedEmail)}>
                <Lobby />
              </RequireAuth>
            }
          />
          <Route
            path='/game'
            element={
              <RequireStartedGame isSignedIn={Boolean(authenticatedEmail)}>
                <Game />
              </RequireStartedGame>
            }
          />
          <Route path='/about' element={<About />} />
          <Route path='*' element={<NotFound />} />
        </Routes>

        <footer className=" bg-dark text-white-50 py-3 mt-auto">
          <div className="container-fluid px-4 d-flex justify-content-between align-items-center">
            <span>Braden Covington</span>
            <a href="https://github.com/BCovi/startup" className="text-white-50 text-decoration-underline" target="_blank">
              Source
            </a>
          </div>
        </footer>
        
      </div>
    </BrowserRouter>
  );
}

function NotFound() {
  return <main className="container-fluid text-center flex-grow-1">404: Unknown Route</main>;
}
