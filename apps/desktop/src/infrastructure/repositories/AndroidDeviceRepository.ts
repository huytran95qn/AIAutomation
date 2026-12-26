import {
  analyzeScreen,
  captureScreen,
  inputDeviceText,
  isAndroidDevicesAvailable,
  listDevices,
  sendDeviceKey,
  swipeDevice,
  tapDevice,
} from '../../services/androidDevices';
import { Injectable } from '../../shared/Decorators';
import type { AnalyzeScreenInput, Device, DeviceAction, ScreenDecision } from '../../types/android';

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

  analyzeScreen(input: AnalyzeScreenInput): Promise<ScreenDecision> {
    return analyzeScreen(input);
  }

  performAction(serial: string, action: DeviceAction): Promise<void> {
    switch (action.type) {
      case 'tap':
        return tapDevice(serial, action.x, action.y);
      case 'swipe':
        return swipeDevice(serial, action.x1, action.y1, action.x2, action.y2, action.durationMs);
      case 'input_text':
        return inputDeviceText(serial, action.text);
      case 'key_event':
        return sendDeviceKey(serial, action.key);
    }
  }
}