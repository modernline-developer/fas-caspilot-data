# 2026-10-21T0822Z — #476 retro fix: parseTopic own keys only

- Branch cursor/grants-topic-own-key-cf30 (QA retro FAIL comment 6311435665).
- lib/grants/topics.ts: `parseTopic` uses `Object.hasOwn(TOPICS, v)`, so `?topic=constructor`, `toString` or `__proto__` means no filter instead of crashing /staff/grants/matches.
- lib/grants/topics.test.ts: covers constructor, toString, __proto__ and hasOwnProperty.
