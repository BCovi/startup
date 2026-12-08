# Nightfall Game Manager


This application is essentially a digital game manager for Mafia and Werewolf-style party games. It lets users play a fully functional in-person game with no cards at all. It will let users connect to the same digital room or lobby as one another. It also lets users pick their own set of cards or roles depending on player count, and then automatically deals those cards out, one to each player. It will also allow users to vote for specific players they want out each day cycle. The game has a typical day/night cycle, where roles are able to use their abilities every night, and the reveal happens during the day. Similarly, during the day, the town (group) has the ability to vote someone out who they think may be the killer(s). Ultimately, this application will make playing your favorite party game even more enjoyable.

[Full Deails on how the game is played](https://en.wikipedia.org/wiki/Mafia_(party_game))


### Elevator pitch

Gathering your friends together for an awesome night of social deduction and spooky party games should be exciting and simple, but manual card setup, confusing voting schemes, and night phases can stall the fun. The Nightfall Game Manager is the ultimate solution for the quickest, simplest, no-card mafia/werewolf game. It turns every player's phone into a more interactive controller. Users simply join a room and then receive their hidden role, execute night actions, and vote on a real-time player elimination with a click of their phone. The application manages the tedious setup, so everyone can focus on the scheming and fun.

### Design

![Design image](Images/FrontPage.png)![Design image](Images/MiddlePage.png)![Design image](Images/VotingPage.png)



### Key features

- Login and authentication over HTTPS
- Selectable game host/narrator option for one player
- Room creation and custom role configuration for game host/narrator
- Unique lobby join code generation for connecting mobile devices
- Secret, automated role distribution with hidden card reveal mechanics
- Synchronized real-time game loop across all connected devices
- Interactive daytime voting with live tallies and elimination results
- Storage of match history and user game statistics

### Technologies

I am going to use the required technologies in the following ways.

- **HTML** - Uses correct HTML structure across component views. Pages include a lobby page for entering room codes and names, a host setup page for configuring role/card counts, and a main gameplay page for role reveals, night actions, and day voting.
- **CSS** - Application styling that looks clean on mobile devices and desktop screens. Uses dark thematic styling with fitting colors, high contrast for night/day phases, and simple card reveal visual.
- **React** -  Provides the login screen, lobby setup, secret role display, and the voting page. I will use React for switching between these different screens and building the UI components.
- **Service** - Backend service with endpoints for:
    - Creating lobbies and generating unique room join codes
    - User login
    - Retrieving Game Phase Changes
    - Retrieving active voting tallies
    - Fetching custom, randomly generated player avatars using the [DiceBear API](https://www.dicebear.com/)
- **DB/Login** - Stores user profiles, match history, and player win/loss records. Passwords securely hashed and stored; users must be authenticated to join or host games.
- **WebSocket** - As players join lobbies, lock in day votes, or their player gets killed, their actions are broadcast in real time to all other connected devices to synchronize the game


## 🚀 Specification Deliverable


For this deliverable I did the following. I checked the box `[x]` and added a description for things I completed.

- [x] I completed the prerequisites for this deliverable (Git commit requirement) 
    - *Couldn't spread all of my commits across multiple days because I just figure out about that requirement today. I was still working on AWS setup before today, also wasn't sure if I was going to stay in the class.*
- [x] Proper use of Markdown
- [x] A concise and compelling elevator pitch
- [x] Description of key features
- [x] Description of how you will use each technology including your 3rd party API and use of WebSocket
- [x] One or more rough sketches of your application. Images must be embedded in this file using Markdown image references.

## 🚀 AWS deliverable

For this deliverable I did the following. I checked the box `[x]` and added a description for things I completed.

- [x] **Rented EC2 server** - I completed this part of the deliverable. (Rented through AWS, t3.micro)
- [x] **Leased domain name** - I completed this part of the deliverable (nightfallapp.click)
- [x] **Server accessible** from my domain: [https://nightfallapp.click](https://nightfallapp.click) - I completed this part of the deliverable, and the Server is secure.

## 🚀 HTML deliverable

For this deliverable I did the following. I checked the box `[x]` and added a description for things I completed.

- [x] I completed the prerequisites for this deliverable. I deployed simon to the production environment. I linked my github page prominently on the application home page. I documented what I added and modified with this deliverable below. I had many git commits across multiple days.
- [x] **HTML pages** - Created index.html, lobby.html, game.html, and about.html for application structure.
- [x] **Proper HTML element usage** - Used standard tags including body, nav, main, header, section, form, and footer across all pages.
- [x] **Links** - Built navigation menu linking all four pages. Navigation is available on every page.
- [x] **Text** - Added descriptions of the app and how to play it on about and index, along with text to help players move throughout pages.
- [x] **3rd party API placeholder** - Embedded an example of DiceBear avatar API call on the about page. Just a single call to show it, but it will be used on other pages when applied.
- [x] **Images** - Added a themed banner image on the index page, and game elimination skull icon on the game page. Also an image from DiceBear API on the about page.
- [x] **Login placeholder** - Created login form with username, password, buttons, and state note on the index page.
- [x] **DB data placeholder** - Created global leaderboard table populated with sample match statistics on the index page. (obviously not real data yet)
- [x] **WebSocket placeholder** - Added live player room list in lobby and live vote tally on game view on the lobby and game pages.

## 🚀 CSS deliverable

For this deliverable I did the following. I checked the box `[x]` and added a description for things I completed.

- [x] I completed the prerequisites for this deliverable - Deployed Simon CSS, linked my GitHub repository prominently in the footer (source), and maintained consistent Git commits.
- [x] **Visually appealing colors and layout. No overflowing elements.** - Applied a dark thematic palette fitting for a werewolf/mafia game. Elements do not overflow on smaller viewports, and table content scrolling is contained locally using responsive table containers.
- [x] **Use of a CSS framework** - Heavily integrated Bootstrap across all pages for navigation bars, cards, buttons, form inputs, and responsive grid layouts.
- [x] **All visual elements styled using CSS** - Every element across all four pages is styled using a combination of Bootstrap classes and custom CSS files (`main.css`, `lobby.css`, `game.css`, `about.css`).
- [x] **Responsive to window resizing using flexbox and/or grid display** - Layouts automatically flex, stack, and align cleanly across desktop and mobile screens using Bootstrap's built-in flexbox grid.
- [x] **Use of a imported font** - Imported two custom Google Fonts in `main.css` (`Creepster` for the brand logo and `Cinzel` for headings and navigation links).
- [x] **Use of different types of selectors including element, class, ID, and pseudo selectors** - Implemented all four selector types across stylesheets, with explicit coverage in `main.css`: element (`body`, `main`), class (`.card`, `.nav-link`), ID (`#main-nav`), and pseudo-class (`:hover`, `tr:nth-of-type(even)`).

## 🚀 React part 1: Routing deliverable

For this deliverable I did the following. I checked the box `[x]` and added a description for things I completed.

- [x] I completed the prerequisites for this deliverables, including committing regularly to GitHub, deploying Simon React P1, and github link.
- [x] **Bundled using Vite** - Installed Vite, set up build scripts in `package.json`, organized code into `src/` and `public/`, and deployed the bundle using `deployReact.sh`.
- [x] **Components** - Converted my static HTML pages into modular React components (`Home`, `Lobby`, `Game`, `About`) and wrapped them in a main layout with `App.jsx`.
- [x] **Router** - Implemented React Router (`BrowserRouter`, `Routes`, `Route`, `NavLink`, and `useNavigate`) in `App.jsx` so header navigation and form actions transition instantly without browser page reloads.

## 🚀 React part 2: Reactivity deliverable

For this deliverable I did the following. I checked the box `[x]` and added a description for things I completed.

- [x] I completed the prerequisites for this deliverables, including committing regularly to GitHub, deploying Simon React P2, and github link.
- [x] **All functionality implemented or mocked out** - Built the core interactive game loop including role assignment, card reveals, phase transitions, live vote tallying, narrator controls, and win/loss conditions.
- [x] **Hooks** - Utilized useState for dynamic UI states (phases, votes, roles, and eliminations) and useEffect for component lifecycle setup. I also used local storage to store the users login for now. Nothing else was super useful to bs used with local storage.

## 🚀 Service deliverable

For this deliverable I did the following. I checked the box `[x]` and added a description for things I completed.

- [x] I completed the prerequisites for this deliverable including commiting reuglarly to GitHub, deploying Simon, and having a github link on startup.
- [x] **Node.js/Express HTTP service** - Built an Express-based Node.js backend server listening on port 4000, configured with cookie parsing and JSON body support.
- [x] **Static middleware for frontend** - Configured Express static middleware (`express.static('public')`) along with a fallback handler to serve the built React frontend application in production.
- [x] **Calls to third party endpoints** - Integrated a third-party API fetch in the lobby view (once you create a lobby) to pull live quotes dynamically from the Advice Slip API. I also added the use of DiceBear API on the same page, but it doesn't use fetch.
- [x] **Backend service endpoints** - Created an Express Router (`/api`) providing modular backend endpoints for authentication and application data.
- [x] **Frontend calls service endpoints** - Used frontend `fetch` operations across React views to communicate asynchronously with local Express backend endpoints. (fetches live data to populate the leaderboard table; currently shows an empty state until match scores are submitted)
- [x] **Supports registration, login, logout, and restricted endpoint** - Implemented user registration (`/api/auth/create`), login (`/api/auth/login`), and logout (`/api/auth/logout`) using HTTP-only cookies (`token`), alongside a `verifyAuth` middleware protecting the POST `/api/stats` game leaderboard endpoint.
- [x] **Uses BCrypt to hash passwords** - Used the bcrypt library to securely scramble user passwords when creating new accounts so they are never saved in plain text, and safely checked them when users log back in.

## 🚀 DB deliverable

For this deliverable I did the following. I checked the box `[x]` and added a description for things I completed.

- [x] I completed the prerequisites for this deliverable (Simon deployed, GitHub link, Git commits)
- [x] **Stores data in MongoDB** - Persists game match outcomes and player statistics atomically via `/api/stats` using MongoDB collections and upsert operators. Stores the stats in a seperate "stats" path. Saving things like email, role wins, and total wins and losses. Used for the leaderboard stats on the main page.
- [x] **Stores credentials in MongoDB** - Handles secure user sign-up and authentication by storing bcrypt-hashed passwords and generated session tokens in MongoDB. Saved in a seperate "user" path. Sigin in checked against the data in MongoDB.

## 🚀 WebSocket deliverable

For this deliverable I did the following. I checked the box `[x]` and added a description for things I completed.

- [x] I completed the prerequisites for this deliverable (Simon deployed, GitHub link, Git commits) - Completed for the project.
- [x] **Backend listens for WebSocket connection** - The Express HTTP server is passed to `peerProxy` in `service/index.js`. `service/peerProxy.js` attaches a `ws` WebSocket server to it, so HTTP and WebSocket traffic use the same server.
- [x] **Frontend makes WebSocket connection** - `src/GameNotifier.js` connects to `/ws` on the app's current host, choosing `ws` for HTTP and `wss` for HTTPS. React views register message handlers and send JSON events through the shared notifier.
- [x] **Data sent over WebSocket connection** - The server keeps room state in memory, associates each connected socket with its room and player, and broadcasts game state only to clients in that room. Events cover creating and joining rooms, player and narrator actions, starting or returning from a game, phase changes, opening voting, casting votes, eliminating players, and reconnecting to a game. The server checks that narrator-only actions come from the narrator and accepts votes only from eligible players during open daytime voting.
- [x] **WebSocket data displayed** - Lobby and game components update their React state from server messages. This keeps the room's player list, role setup, phase, vote tally, locked-in votes, eliminations, winner banner, and reconnect snapshot synchronized across connected devices.
- [x] **Application is fully functional** - Players can host or join separate room codes, receive roles when the narrator starts a game, vote during the day, and see live room/game updates. The server tracks each room separately and preserves game state for reconnecting players while the room remains active.
