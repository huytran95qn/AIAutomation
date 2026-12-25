// Run with Node 22.18+ / 24+: node --test apps/desktop/src/simulator.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { scheduleSimulation, simulatedDevices, simulatedScreenshot } from './simulator.ts';

test('simulation schedules identical staged progress for both fake devices', context => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const events = [];
  const serials = simulatedDevices.map(device => device.serial);
  const cancel = scheduleSimulation('sim-1', serials, event => events.push(event));
  assert.equal(new Set(serials).size, 2);
  assert.ok(serials.every(serial => serial.startsWith('SIMULATED-')));
  context.mock.timers.tick(500);
  assert.deepEqual(events.map(event => event.serial), serials);
  assert.ok(events.every(event => event.kind === 'progress' && event.message.includes('Bước mô phỏng 1/3')));
  context.mock.timers.tick(3000);
  assert.equal(events.length, 8);
  assert.deepEqual(events.map(event => event.kind), ['progress', 'progress', 'progress', 'progress', 'progress', 'progress', 'completed', 'completed']);
  assert.ok(events.slice(-2).every(event => event.message === 'Mô phỏng hoàn tất (không phải kết quả test thực tế)'));
  cancel();
});

test('cancellation stops all remaining device stages and completion', context => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const events = [];
  const cancel = scheduleSimulation('sim-2', simulatedDevices.map(device => device.serial), event => events.push(event));
  context.mock.timers.tick(500);
  cancel();
  context.mock.timers.tick(5000);
  assert.equal(events.length, 2);
  assert.ok(events.every(event => event.kind === 'progress'));
});

test('cancellation before the first stage emits nothing', context => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const events = [];
  const cancel = scheduleSimulation('sim-3', simulatedDevices.map(device => device.serial), event => events.push(event));
  cancel();
  cancel();
  context.mock.timers.tick(5000);
  assert.deepEqual(events, []);
});

test('cancellation during delivery prevents further events in that stage', context => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const events = [];
  const cancel = scheduleSimulation('sim-4', simulatedDevices.map(device => device.serial), event => { events.push(event); cancel(); });
  context.mock.timers.tick(5000);
  assert.equal(events.length, 1);
});

test('screenshot uses local canvas PNG data and rejects unknown devices', () => {
  const png = 'data:image/png;base64,iVBORw0KGgo=';
  const calls = [];
  const drawing = { fillRect: (...args) => calls.push(['rect', ...args]), fillText: (...args) => calls.push(['text', ...args]) };
  const canvas = { getContext: type => type === '2d' ? drawing : null, toDataURL: type => { assert.equal(type, 'image/png'); return png; } };
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement: tag => { assert.equal(tag, 'canvas'); return canvas; } } });
  try {
    assert.equal(simulatedScreenshot(simulatedDevices[0].serial), png);
    assert.equal(canvas.width, 360);
    assert.equal(canvas.height, 640);
    assert.ok(calls.some(call => call[0] === 'text' && call[1].includes('MÔ PHỎNG')));
    assert.throws(() => simulatedScreenshot('real-device'), /không hợp lệ/);
  } finally {
    if (previous) Object.defineProperty(globalThis, 'document', previous);
    else delete globalThis.document;
  }
});