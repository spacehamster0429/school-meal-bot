'use strict';

// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 우주햄찌

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { createRequire } = require('node:module');
const test = require('node:test');
const { runInNewContext } = require('node:vm');
const discord = require('discord.js');

const entryPath = require.resolve('../index');
const source = readFileSync(entryPath, 'utf8');
const entryRequire = createRequire(entryPath);

test('bot configures initial presence and reapplies it on ready, shard resume, shard ready, and interval', () => {
  let clientOptions = null;
  const onceHandlers = new Map();
  const onHandlers = new Map();
  const presenceCalls = [];
  const intervals = [];

  const mockUser = {
    tag: 'SchoolMealBot#0001',
    setPresence(data) {
      presenceCalls.push(data);
    },
  };

  let clientInstance = null;
  const modules = {
    dotenv: { config() {} },
    'discord.js': {
      ...discord,
      Client: class {
        constructor(options) {
          clientOptions = options;
          this.user = mockUser;
          clientInstance = this;
        }
        isReady() {
          return true;
        }
        once(event, handler) {
          onceHandlers.set(event, handler);
        }
        on(event, handler) {
          onHandlers.set(event, handler);
        }
        login() {}
        destroy() {}
      },
    },
    './database': {
      db: { open: true, prepare: () => ({ get: () => ({ ready: 1 }) }) },
      closeDatabase() {},
    },
    './health-server': {
      parseHealthPort: () => 3032,
      createHealthServer: () => ({ once() {}, listen() {} }),
      closeHealthServer: async () => {},
    },
    './neis': {},
  };

  runInNewContext(source, {
    require: (name) => modules[name] ?? entryRequire(name),
    process: { env: { DISCORD_TOKEN: 'test' }, once() {}, exit() {} },
    console: { log() {}, warn() {}, error() {} },
    Buffer,
    setInterval: (fn, ms) => {
      const handle = { fn, ms, unref() {} };
      intervals.push(handle);
      return handle;
    },
    clearInterval() {},
    setTimeout,
    clearTimeout,
  }, { filename: entryPath });

  assert.equal(clientOptions.presence.status, 'online');
  assert.deepEqual(JSON.parse(JSON.stringify(clientOptions.presence.activities)), [{
    name: 'Custom Status',
    state: '맛있는 급식이 나오길 비는중..',
    type: discord.ActivityType.Custom,
  }]);

  onceHandlers.get(discord.Events.ClientReady)(clientInstance);
  assert.equal(presenceCalls.length, 1);

  onHandlers.get(discord.Events.ShardReady)();
  assert.equal(presenceCalls.length, 2);

  onHandlers.get(discord.Events.ShardResume)();
  assert.equal(presenceCalls.length, 3);

  assert.equal(intervals.length, 1);
  assert.equal(intervals[0].ms, 30 * 60 * 1000);
  intervals[0].fn();
  assert.equal(presenceCalls.length, 4);
  assert.deepEqual(
    JSON.parse(JSON.stringify(presenceCalls[3])),
    JSON.parse(JSON.stringify(clientOptions.presence)),
  );
});
