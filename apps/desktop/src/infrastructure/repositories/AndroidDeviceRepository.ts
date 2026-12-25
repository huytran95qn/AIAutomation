import { captureScreen, isAndroidDevicesAvailable, listDevices } from '../../services/androidDevices';
import { Injectable } from '../../shared/Decorators';
import type { Device } from '../../types/android';

@Injectable()
export class AndroidDeviceRepository {
  isAvailable(): boolean {
    return isAndroidDevicesAvailable();
  }

  listDevices(): Promise<Device[]> {
    return listDevices();
  }

  captureScreen(serial: string): Promise<string> {
    return captureScreen(serial);
  }
}