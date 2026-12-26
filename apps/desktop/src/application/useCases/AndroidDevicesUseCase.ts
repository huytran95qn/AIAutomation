import { AndroidDeviceRepository } from '../../infrastructure/repositories/AndroidDeviceRepository';
import { Inject, Injectable } from '../../shared/Decorators';
import type { AnalyzeScreenInput, Device, DeviceAction, ScreenDecision } from '../../types/android';

@Injectable()
export class AndroidDevicesUseCase {
  constructor(
    @Inject(AndroidDeviceRepository) private readonly repository: AndroidDeviceRepository,
  ) {}

  isAvailable(): boolean {
    return this.repository.isAvailable();
  }

  listDevices(): Promise<Device[]> {
    return this.repository.listDevices();
  }

  async captureScreen(serial: string): Promise<string> {
    const url = await this.repository.captureScreen(serial);
    if (typeof url !== 'string' || !url.startsWith('data:image/png;base64,')) {
      throw new Error('The device returned an invalid PNG data URL.');
    }
    return url;
  }

  analyzeScreen(input: AnalyzeScreenInput): Promise<ScreenDecision> {
    return this.repository.analyzeScreen(input);
  }

  performAction(serial: string, action: DeviceAction): Promise<void> {
    return this.repository.performAction(serial, action);
  }
}