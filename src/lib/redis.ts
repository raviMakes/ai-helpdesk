import Redis from "ioredis";

class MemoryRedisMock {
  private store: Record<string, string> = {};

  async get(key: string): Promise<string | null> {
    return this.store[key] || null;
  }

  async set(key: string, value: string, mode?: string, duration?: number): Promise<"OK"> {
    this.store[key] = value;
    if (mode === "EX" && duration) {
      setTimeout(() => {
        delete this.store[key];
      }, duration * 1000);
    }
    return "OK";
  }

  async del(key: string): Promise<number> {
    if (key in this.store) {
      delete this.store[key];
      return 1;
    }
    return 0;
  }

  async keys(pattern: string): Promise<string[]> {
    const regex = new RegExp("^" + pattern.replace(/\*/g, ".*") + "$");
    return Object.keys(this.store).filter(key => regex.test(key));
  }
}

let redis: Redis | MemoryRedisMock;

if (process.env.REDIS_URL) {
  try {
    redis = new Redis(process.env.REDIS_URL, {
      maxRetriesPerRequest: 1,
      lazyConnect: true,
      retryStrategy(times) {
        if (times > 3) {
          console.warn("[Redis] Failed to connect after 3 attempts. Falling back to Memory Store.");
          return null; // stop retrying and fail connection
        }
        return Math.min(times * 100, 2000);
      }
    });

    redis.on("error", (err) => {
      console.warn("[Redis] Connection error, using memory fallback.", err.message);
      redis = new MemoryRedisMock();
    });
  } catch (error) {
    console.warn("[Redis] Creation failed, using memory fallback.", error);
    redis = new MemoryRedisMock();
  }
} else {
  console.log("[Redis] No REDIS_URL found. Using Memory Store.");
  redis = new MemoryRedisMock();
}

export default redis;
