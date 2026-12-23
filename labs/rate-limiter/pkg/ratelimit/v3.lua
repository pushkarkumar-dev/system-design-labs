-- The window of v2 as one hash in Redis: second -> requests in that second.
-- Redis runs a script in one go. Nobody else gets in between the question
-- "is there a place left?" and the counting.
local limit = tonumber(ARGV[1])
local time = redis.call('TIME') -- one clock for all servers
local second = tonumber(time[1])

local used, oldest = 0, second
local counts = redis.call('HGETALL', KEYS[1])
for i = 1, #counts, 2 do
  local counted = tonumber(counts[i])
  if second - counted > 60 then
    redis.call('HDEL', KEYS[1], counts[i])
  else
    used = used + tonumber(counts[i + 1])
    oldest = math.min(oldest, counted)
  end
end

if used >= limit then
  local now = second * 1000 + math.floor(tonumber(time[2]) / 1000)
  return {0, (oldest + 61) * 1000 - now} -- how many ms to wait
end
redis.call('HINCRBY', KEYS[1], time[1], 1)
redis.call('EXPIRE', KEYS[1], 61) -- a caller who stays away is forgotten
return {1, limit - used - 1}
