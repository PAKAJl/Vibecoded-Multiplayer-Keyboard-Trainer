const { test } = require('node:test');
const assert = require('node:assert/strict');
const RoundManager = require('../../server/rounds');

function createFakeIo() {
  const events = [];
  return {
    events,
    emit(event, payload) {
      events.push({ event, payload });
    },
    eventsByName(name) {
      return events.filter((e) => e.event === name);
    }
  };
}

function setup(t) {
  const io = createFakeIo();
  const rm = new RoundManager(io);
  t.after(() => rm._stopTicking());
  return { io, rm };
}

test('start() returns an active round and emits round:started once', (t) => {
  const { io, rm } = setup(t);

  const state = rm.start();
  assert.equal(state.active, true);
  assert.equal(state.totalChars, 0);
  assert.deepEqual(state.participants, []);
  assert.equal(typeof state.id, 'string');
  assert.ok(state.id.length > 0);
  assert.ok(state.startedAt instanceof Date || typeof state.startedAt === 'string');

  assert.equal(io.eventsByName('round:started').length, 1);

  // Second start is idempotent: same round, no new event
  const again = rm.start();
  assert.equal(again.id, state.id);
  assert.equal(io.eventsByName('round:started').length, 1);
});

test('addTyping() is ignored when no round is active or input is invalid', (t) => {
  const { io, rm } = setup(t);

  rm.addTyping({ userId: 'u1', alias: 'Ann', chars: 5, cpm: 100, accuracy: 100 });
  assert.equal(rm.current().totalChars, 0);

  rm.start();
  rm.addTyping({ userId: '', alias: 'Ann', chars: 5 });
  rm.addTyping({ userId: 'u1', alias: 'Ann', chars: 0 });
  rm.addTyping({ userId: 'u1', alias: 'Ann', chars: -3 });

  assert.equal(rm.current().totalChars, 0);
  assert.equal(rm.current().participants.length, 0);
  assert.equal(io.eventsByName('popup').length, 0);
});

test('addTyping() accumulates chars, updates participant fields and emits popup', (t) => {
  const { io, rm } = setup(t);
  rm.start();

  rm.addTyping({ userId: 'u1', alias: 'Ann', chars: 5, cpm: 120.4, accuracy: 96.6 });
  rm.addTyping({ userId: 'u1', alias: 'Аня', chars: 3, cpm: 130.6, accuracy: 95.2 });

  const state = rm.current();
  assert.equal(state.totalChars, 8);
  assert.equal(state.participants.length, 1);
  assert.deepEqual(state.participants[0], {
    userId: 'u1',
    alias: 'Аня',
    chars: 8,
    cpm: 131,
    accuracy: 95,
    share: 100
  });

  const popups = io.eventsByName('popup');
  assert.equal(popups.length, 2);
  assert.deepEqual(popups[0].payload, { alias: 'Ann', chars: 5 });
  assert.deepEqual(popups[1].payload, { alias: 'Аня', chars: 3 });
});

test('current() sorts participants by chars desc and computes rounded shares', (t) => {
  const { rm } = setup(t);
  rm.start();

  rm.addTyping({ userId: 'u1', alias: 'One', chars: 1, cpm: 60, accuracy: 100 });
  rm.addTyping({ userId: 'u2', alias: 'Two', chars: 2, cpm: 60, accuracy: 100 });
  rm.addTyping({ userId: 'u3', alias: 'Three', chars: 0, cpm: 60, accuracy: 100 });

  const state = rm.current();
  assert.deepEqual(
    state.participants.map((p) => p.alias),
    ['Two', 'One']
  );
  // 2/3 = 66.7%, 1/3 = 33.3%
  assert.equal(state.participants[0].share, 66.7);
  assert.equal(state.participants[1].share, 33.3);
  assert.equal(state.totalChars, 3);
});

test('finish() returns a snapshot, emits round:finished and resets the active round', (t) => {
  const { io, rm } = setup(t);
  const started = rm.start();

  rm.addTyping({ userId: 'u1', alias: 'Ann', chars: 10, cpm: 100, accuracy: 90 });
  rm.addTyping({ userId: 'u2', alias: 'Bob', chars: 20, cpm: 200, accuracy: 80 });
  rm.addTyping({ userId: 'u3', alias: 'Zero', chars: 0, cpm: 500, accuracy: 50 });

  const snapshot = rm.finish('2Б, урок 3');

  assert.equal(snapshot.label, '2Б, урок 3');
  assert.equal(snapshot.totalChars, 30);
  assert.equal(snapshot.participantsCount, 2);
  assert.equal(snapshot.avgCpm, 150);
  assert.equal(snapshot.avgAccuracy, 85);
  assert.ok(snapshot.startedAt instanceof Date);
  assert.ok(snapshot.finishedAt instanceof Date);
  assert.deepEqual(
    snapshot.participants.map((p) => p.alias),
    ['Bob', 'Ann']
  );
  assert.deepEqual(snapshot.participants[0], {
    alias: 'Bob',
    userId: 'u2',
    chars: 20,
    cpm: 200,
    accuracy: 80,
    share: 66.7
  });

  const finished = io.eventsByName('round:finished');
  assert.equal(finished.length, 1);
  assert.deepEqual(finished[0].payload, { id: started.id, label: '2Б, урок 3' });

  const after = rm.current();
  assert.equal(after.active, false);
  assert.equal(after.totalChars, 0);
  assert.deepEqual(after.participants, []);
  assert.equal(rm.finish('x'), null);
});

test('finish() on empty round returns zero averages', (t) => {
  const { rm } = setup(t);
  rm.start();

  const snapshot = rm.finish('empty');
  assert.equal(snapshot.totalChars, 0);
  assert.equal(snapshot.participantsCount, 0);
  assert.equal(snapshot.avgCpm, 0);
  assert.equal(snapshot.avgAccuracy, 0);
  assert.deepEqual(snapshot.participants, []);
});

test('tick payload has round metadata while active', (t) => {
  const { rm } = setup(t);
  const started = rm.start();
  rm.addTyping({ userId: 'u1', alias: 'Ann', chars: 4, cpm: 100, accuracy: 100 });

  const state = rm.current();
  assert.equal(state.active, true);
  assert.equal(state.id, started.id);
  assert.equal(state.startedAt, started.startedAt);
  assert.equal(state.totalChars, 4);
});
