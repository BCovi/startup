const { MongoClient } = require('mongodb');
const config = require('./dbConfig.json');

const url = `mongodb+srv://${config.userName}:${config.password}@${config.hostname}`;
const client = new MongoClient(url);
const db = client.db('nightfall');
const userCollection = db.collection('user');
const statsCollection = db.collection('stats');

// This will asynchronously test the connection and exit the process if it fails
(async function testConnection() {
  try {
    await db.command({ ping: 1 });
    console.log(`Connect to database`);
  } catch {
    console.error('Unable to connect to MongoDB. Check the database configuration and network access.');
    process.exit(1);
  }
})();

function getUser(email) {
  return userCollection.findOne({ email: email });
}

function getUserByToken(token) {
  return userCollection.findOne({ token: token });
}

async function addUser(user) {
  await userCollection.insertOne(user);
}

async function updateUser(user) {
  await userCollection.updateOne({ email: user.email }, { $set: user });
}

async function updateUserRemoveAuth(user) {
  await userCollection.updateOne({ email: user.email }, { $unset: { token: 1 } });
}

async function recordGameResult(email, won, role) {
  if (!email || typeof won !== 'boolean') {
    return;
  }

  const incFields = {
    [won ? 'wins' : 'losses']: 1,
  };
  if (role && typeof role === 'string') {
    const normalizedRole = role.trim().toLowerCase();
    const roleKeys = {
      werewolf: 'werewolf',
      mafia: 'werewolf',
      doctor: 'doctor',
      seer: 'seer',
      detective: 'seer',
      villager: 'villager',
    };
    const roleKey = roleKeys[normalizedRole];

    if (roleKey) {
      // Keep the existing play-count field and add per-role results. Existing
      // documents gain these counters gradually as new matches are recorded.
      incFields[`roles.${normalizedRole}`] = 1;
      incFields[`roleStats.${roleKey}.games`] = 1;
      if (won) {
        incFields[`roleStats.${roleKey}.wins`] = 1;
      }
    }
  }

  await statsCollection.updateOne(
    { email: email },
    { $inc: incFields },
    { upsert: true }
  );
  console.log('Successfully updated stats in MongoDB!');
}

async function getLeaderboard() {
  const stats = await statsCollection.find().toArray();

  return stats
    .map((p) => {
      const wins = p.wins || 0;
      const losses = p.losses || 0;
      const gamesPlayed = wins + losses;
      const winRate = gamesPlayed > 0 ? Number(((wins / gamesPlayed) * 100).toFixed(1)) : 0;
      const username = p.email ? p.email.split('@')[0] : 'Player';

      return {
        username,
        wins,
        gamesPlayed,
        winRate,
        sortScore: (wins + 1.5) / (gamesPlayed + 3),
      };
    })
    .sort((a, b) => b.sortScore - a.sortScore)
    .slice(0, 10)
    .map(({ sortScore, ...publicStats }) => publicStats);
}

module.exports = {
  getUser,
  getUserByToken,
  addUser,
  updateUser,
  updateUserRemoveAuth,
  recordGameResult,
  getLeaderboard,
};
