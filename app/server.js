const express = require('express');
const { createClient } = require('redis');

const app = express();

const mockDB = {
  '1': { id: 1, name: 'Kim', role: 'Backend Engineer' },
  '2': { id: 2, name: 'Lee', role: 'Frontend Engineer' },
  '3': { id: 3, name: 'Park', role: 'DevOps Engineer' },
};

const redis = createClient({
  socket: {
    host: process.env.REDIS_HOST || 'localhost',
    port: parseInt(process.env.REDIS_PORT || '6379'),
  },
});

redis.on('error', (err) => console.error('Redis error:', err));

async function start() {
  await redis.connect();
  console.log('Connected to Redis');

  app.get('/users/:id', async (req, res) => {
    const { id } = req.params;
    const cacheKey = `user:${id}`;

    const cached = await redis.get(cacheKey);
    if (cached) {
      console.log(`Cache Hit - load from Redis [key: ${cacheKey}]`);
      res.set('X-Cache', 'HIT');
      return res.json({ ...JSON.parse(cached), source: 'cache' });
    }

    console.log(`Cache Miss - load from Mock DB [key: ${cacheKey}]`);
    const user = mockDB[id];
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    await redis.set(cacheKey, JSON.stringify(user), { EX: 30 });
    res.set('X-Cache', 'MISS');
    return res.json({ ...user, source: 'db' });
  });

  app.listen(3000, () => console.log('API server running on port 3000'));
}

start();
