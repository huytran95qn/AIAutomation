import { describe, expect, it } from 'vitest';
import { describeAction, isRepeatedActionLimitReached, mentionedDeviceSerials } from './useConversation';

describe('conversation action descriptions', () => {
  it('formats each supported Android action for the activity log', () => {
    expect(describeAction({ type: 'tap', x: 12, y: 34 })).toBe('Tap (12, 34)');
    expect(describeAction({
      type: 'swipe',
      x1: 10,
      y1: 20,
      x2: 30,
      y2: 40,
      durationMs: 250,
    })).toBe('Swipe (10, 20) → (30, 40)');
    expect(describeAction({ type: 'input_text', text: 'SmartThings' })).toBe('Input text: SmartThings');
    expect(describeAction({ type: 'key_event', key: 'HOME' })).toBe('Press HOME');
  });

  it('stops after the configured number of identical actions', () => {
    const action = { type: 'tap' as const, x: 12, y: 34 };
    expect(isRepeatedActionLimitReached(action, 2, 3)).toBe(false);
    expect(isRepeatedActionLimitReached(action, 3, 3)).toBe(true);
  });

  it('gets target devices from prompt mentions and removes duplicates', () => {
    expect(mentionedDeviceSerials('@emulator-5554 and @emulator-5556 then @emulator-5554'))
      .toEqual(['emulator-5554', 'emulator-5556']);
  });
});
