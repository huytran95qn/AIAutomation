import { describe, expect, it, vi } from 'vitest';
import { container } from '../../shared/DI';
import { AndroidDevicesUseCase } from './AndroidDevicesUseCase';
import { AndroidDeviceRepository } from '../../infrastructure/repositories/AndroidDeviceRepository';

function mockRepository(): AndroidDeviceRepository {
  return {
    isAvailable: vi.fn(() => true),
    listDevices: vi.fn(async () => [{ serial: 'emulator-5554', state: 'device', model: null }]),
    captureScreen: vi.fn(async () => 'data:image/png;base64,abcd'),
    analyzeScreen: vi.fn(async () => ({ completed: true, reason: 'Ready', action: null, observedFacts: {} })),
    planGoal: vi.fn(async () => ({
      title: 'Open app',
      summary: 'Open app',
      facts: [],
      tasks: [{ id: 'open', title: 'Open', instruction: 'Open app', devices: ['emulator-5554'],       dependsOn: [], ruleStep: '1', cleanup: false, expectedResult: null, expectedText: null, captureAs: null }],
    })),
          findTestRule: vi.fn(async () => null),
          draftTestRule: vi.fn(async () => ''),
          saveTestRule: vi.fn(),
    launchApp: vi.fn(async () => {}),
    foregroundPackage: vi.fn(async () => null),
    startMirror: vi.fn(async () => {}),
    resizeMirror: vi.fn(async () => {}),
    stopMirror: vi.fn(async () => {}),
    performAction: vi.fn(async () => {}),
  };
}

describe('AndroidDevicesUseCase', () => {
  it('resolves constructor injection with the repository token', async () => {
    const child = container.createChildContainer();
    const repo = mockRepository();
    child.registerInstance(AndroidDeviceRepository, repo);
    const useCase = child.resolve(AndroidDevicesUseCase);
    expect(useCase.isAvailable()).toBe(true);
    expect(await useCase.listDevices()).toHaveLength(1);
    expect(await useCase.captureScreen('emulator-5554')).toBe('data:image/png;base64,abcd');
    expect(repo.captureScreen).toHaveBeenCalledWith('emulator-5554');
    expect(child.resolve(AndroidDevicesUseCase)).not.toBe(useCase);
    child.clearInstances();
  });

  it('delegates AI analysis and Android actions', async () => {
    const repo = mockRepository();
    const useCase = new AndroidDevicesUseCase(repo);
    const input = {
      model: 'sonnet',
      goal: 'Open SmartThings',
      screenshot: 'data:image/png;base64,abcd',
      step: 1,
      history: [],
    };
    await useCase.analyzeScreen(input);
    await useCase.performAction('serial', { type: 'tap', x: 10, y: 20 });
    expect(repo.analyzeScreen).toHaveBeenCalledWith(input);
    expect(repo.performAction).toHaveBeenCalledWith('serial', { type: 'tap', x: 10, y: 20 });
  });

  it('rejects invalid screenshot results and propagates repository errors', async () => {
    const repo = mockRepository();
    const useCase = new AndroidDevicesUseCase(repo);
    vi.mocked(repo.captureScreen).mockResolvedValueOnce('invalid');
    await expect(useCase.captureScreen('serial')).rejects.toThrow('invalid PNG');
    vi.mocked(repo.captureScreen).mockRejectedValueOnce(new Error('offline'));
    await expect(useCase.captureScreen('serial')).rejects.toThrow('offline');
  });
});
