import { describe, expect, it, vi } from 'vitest';
import { container } from '../../shared/DI';
import { AndroidDevicesUseCase } from './AndroidDevicesUseCase';
import { AndroidDeviceRepository } from '../../infrastructure/repositories/AndroidDeviceRepository';

function mockRepository(): AndroidDeviceRepository {
  return {
    isAvailable: vi.fn(() => true),
    listDevices: vi.fn(async () => [{ serial: 'emulator-5554', state: 'device', model: null }]),
    captureScreen: vi.fn(async () => 'data:image/png;base64,abcd'),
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

  it('rejects invalid screenshot results and propagates repository errors', async () => {
    const repo = mockRepository();
    const useCase = new AndroidDevicesUseCase(repo);
    vi.mocked(repo.captureScreen).mockResolvedValueOnce('invalid');
    await expect(useCase.captureScreen('serial')).rejects.toThrow('invalid PNG');
    vi.mocked(repo.captureScreen).mockRejectedValueOnce(new Error('offline'));
    await expect(useCase.captureScreen('serial')).rejects.toThrow('offline');
  });
});
