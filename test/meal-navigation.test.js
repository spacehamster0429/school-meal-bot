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
const TODAY = '20261231';
const TOMORROW = '20270101';
const mealsFor = (date) => [{ mealType: '중식', menu: `메뉴 ${date}`, calories: '700 kcal' }];

const setup = (getMeals) => {
  let now = Date.parse('2026-12-31T14:55:00Z');
  let handleInteraction;
  const errors = [];
  const modules = {
    dotenv: { config() {} },
    'discord.js': {
      ...discord,
      Client: class {
        once() {}
        on(event, handler) {
          if (event === discord.Events.InteractionCreate) {
            handleInteraction = handler;
          }
        }
        login() {}
      },
    },
    './database': {
      getUser: () => ({ office_code: 'B10', school_code: '1234567', school_name: '테스트학교' }),
    },
    './health-server': {
      parseHealthPort: () => 3032,
      createHealthServer: () => ({ once() {}, listen() {} }),
    },
    './neis': { getMeals },
  };

  runInNewContext(source, {
    require: (name) => modules[name] ?? entryRequire(name),
    process: { env: { DISCORD_TOKEN: 'test' }, once() {} },
    console: { error: (...args) => errors.push(args) },
    Buffer,
    Date: class extends Date {
      constructor(...args) {
        super(...(args.length > 0 ? args : [now]));
      }
      static now() {
        return now;
      }
    },
  }, { filename: entryPath });

  const command = async (dateOption = null) => {
    let reply;
    await handleInteraction({
      user: { id: 'owner' },
      commandName: '급식',
      options: { getString: (name) => name === '날짜' ? dateOption : null },
      inGuild: () => true,
      isAutocomplete: () => false,
      isChatInputCommand: () => true,
      deferReply: async () => {},
      editReply: async (payload) => { reply = payload; },
    });
    return reply;
  };

  const click = async (customId, userId = 'owner') => {
    const result = {};
    await handleInteraction({
      customId,
      user: { id: userId },
      inGuild: () => true,
      isAutocomplete: () => false,
      isChatInputCommand: () => false,
      isStringSelectMenu: () => false,
      isButton: () => true,
      async deferUpdate() { this.deferred = true; },
      editReply: async (payload) => { result.edit = payload; },
      followUp: async (payload) => { result.followUp = payload; },
      reply: async (payload) => { result.reply = payload; },
    });
    return result;
  };

  return { command, click, errors, advanceTime: (ms) => { now += ms; } };
};

const button = (reply) => reply.components[0].toJSON().components[0];

test('default meal result can move back and forth across a year boundary', async () => {
  const lookups = [];
  const { command, click, advanceTime } = setup(async (office, school, date) => {
    lookups.push([office, school, date]);
    return mealsFor(date);
  });

  const today = await command();
  assert.match(today.content, /오늘 급식/);
  assert.equal(button(today).label, '내일 급식 보기');

  advanceTime(6 * 60 * 1000); // Cross midnight in Korea while the buttons are still active.
  const { edit: tomorrow } = await click(button(today).custom_id);
  assert.match(tomorrow.content, /내일 급식/);
  assert.equal(tomorrow.embeds[0].toJSON().fields[0].value, `메뉴 ${TOMORROW}`);
  assert.equal(button(tomorrow).label, '오늘 급식 보기');

  const { edit: back } = await click(button(tomorrow).custom_id);
  assert.match(back.content, /오늘 급식/);
  assert.equal(back.embeds[0].toJSON().fields[0].value, `메뉴 ${TODAY}`);
  assert.equal(button(back).label, '내일 급식 보기');

  const { edit: again } = await click(button(back).custom_id);
  assert.equal(button(again).label, '오늘 급식 보기');
  assert.deepEqual(lookups, [TODAY, TOMORROW, TODAY, TOMORROW].map(date => ['B10', '1234567', date]));
});

for (const emptyDate of [TODAY, TOMORROW]) {
  test(`navigation stays available when ${emptyDate} has no meal`, async () => {
    const { command, click } = setup(async (_office, _school, date) => {
      return date === emptyDate ? [] : mealsFor(date);
    });

    const today = await command();
    const { edit: tomorrow } = await click(button(today).custom_id);
    const { edit: back } = await click(button(tomorrow).custom_id);
    const empty = emptyDate === TODAY ? back : tomorrow;

    assert.match(empty.content, /급식 정보가 없습니다/);
    assert.equal(empty.embeds.length, 0);
    assert.equal(button(back).label, '내일 급식 보기');
  });
}

test('failed navigation leaves the current button usable for a retry', async () => {
  let fail = true;
  const { command, click, errors } = setup(async (_office, _school, date) => {
    if (date === TOMORROW && fail) {
      fail = false;
      throw new Error('NEIS unavailable');
    }
    return mealsFor(date);
  });

  const today = await command();
  const customId = button(today).custom_id;
  const failure = await click(customId);
  assert.equal(failure.edit, undefined);
  assert.match(failure.followUp.content, /다시 눌러주세요/);
  assert.equal(failure.followUp.flags, discord.MessageFlags.Ephemeral);
  assert.equal(errors[0][1], 'NEIS unavailable');

  const { edit: tomorrow } = await click(customId);
  assert.equal(button(tomorrow).label, '오늘 급식 보기');
});

test('duplicate clicks only update the meal message once', async () => {
  const lookupStarted = Promise.withResolvers();
  const lookupResult = Promise.withResolvers();
  let tomorrowLookups = 0;
  const { command, click } = setup(async (_office, _school, date) => {
    if (date === TODAY) return mealsFor(date);
    tomorrowLookups += 1;
    lookupStarted.resolve();
    return lookupResult.promise;
  });

  const today = await command();
  const customId = button(today).custom_id;
  const first = click(customId);
  await lookupStarted.promise;

  const duplicate = await click(customId);
  lookupResult.resolve(mealsFor(TOMORROW));
  const { edit: tomorrow } = await first;
  const stale = await click(customId);

  assert.equal(duplicate.edit, undefined);
  assert.equal(stale.edit, undefined);
  assert.equal(button(tomorrow).label, '오늘 급식 보기');
  assert.equal(tomorrowLookups, 1);
});

test('navigation remains limited to the command author and expires after ten minutes', async () => {
  const { command, click, advanceTime } = setup(async (_office, _school, date) => mealsFor(date));
  const today = await command('오늘');
  const { edit: tomorrow } = await click(button(today).custom_id);
  const customId = button(tomorrow).custom_id;

  const otherUser = await click(customId, 'other-user');
  assert.match(otherUser.reply.content, /명령어를 실행한 사용자만/);
  assert.equal(otherUser.reply.flags, discord.MessageFlags.Ephemeral);
  assert.equal(otherUser.edit, undefined);

  advanceTime(10 * 60 * 1000);
  const expired = await click(customId);
  assert.match(expired.reply.content, /만료되었습니다/);
  assert.equal(expired.edit, undefined);
});
