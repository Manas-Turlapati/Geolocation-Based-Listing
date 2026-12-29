let createClient;
try {
  ({ createClient } = require("redis"));
} catch (error) {
  if (error.code !== "MODULE_NOT_FOUND") throw error;
}

const redisUrl = process.env.REDIS_URL;
let client;
let connecting;

if (redisUrl && createClient) {
  client = createClient({ url: redisUrl });
  client.on("error", (error) => {
    console.error("Redis connection error:", error.message);
  });
}

async function connect() {
  if (!client || client.isReady) return client;
  if (!connecting) {
    connecting = client.connect().catch((error) => {
      connecting = null;
      throw error;
    });
  }
  await connecting;
  return client;
}

async function getOrSet(key, ttlSeconds, fetchData) {
  if (!client) return fetchData();

  let redis;
  try {
    redis = await connect();
    const cached = await redis.get(key);
    if (cached !== null) return JSON.parse(cached);
  } catch (error) {
    console.error("Redis cache read/write failed:", error.message);
    return fetchData();
  }

  const data = await fetchData();
  try {
    await redis.set(key, JSON.stringify(data), { EX: ttlSeconds });
  } catch (error) {
    console.error("Redis cache write failed:", error.message);
  }
  return data;
}

async function invalidateListingCache(listingId) {
  if (!client) return;

  try {
    const redis = await connect();
    const keys = [];
    for await (const key of redis.scanIterator({ MATCH: "listings:*", COUNT: 100 })) {
      keys.push(key);
    }
    if (keys.length) await redis.del(keys);
    if (listingId) await redis.del(`listing:${listingId}`);
  } catch (error) {
    console.error("Redis cache invalidation failed:", error.message);
  }
}

module.exports = { getOrSet, invalidateListingCache };
