import {
  analyzeScreen,
  captureScreen,
  draftTestRule,
  findTestRule,
  foregroundPackage,
  inputDeviceText,
  isAndroidDevicesAvailable,
  launchApp,
  listDevices,
  planGoal,
  saveTestRule,
  sendDeviceKey,
  startMirror,
  resizeMirror,
  stopMirror,
  swipeDevice,
  tapDevice,
} from '../../services/androidDevices';
import { Injectable } from '../../shared/Decorators';
import type { AnalyzeScreenInput, Device, DeviceAction, DraftRuleInput, MirrorBounds, PlanGoalInput, ScreenDecision, TaskPlan, TestRule } from '../../types/android';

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

  planGoal(input: PlanGoalInput): Promise<TaskPlan> {
    return planGoal(input);
  }

  findTestRule(prompt: string): Promise<TestRule | null> {
    return findTestRule(prompt);
  }

  draftTestRule(input: DraftRuleInput): Promise<string> {
    return draftTestRule(input);
  }

  saveTestRule(markdown: string): Promise<TestRule> {
    return saveTestRule(markdown);
  }

  launchApp(serial: string, packageName: string): Promise<void> {
    return launchApp(serial, packageName);
  }

  foregroundPackage(serial: string): Promise<string | null> {
    return foregroundPackage(serial);
  }

  startMirror(serial: string, id: number, bounds: MirrorBounds, onEvent: (error: string | null) => void): Promise<void> {
    return startMirror(serial, id, bounds, onEvent);
  }

  resizeMirror(id: number, bounds: MirrorBounds): Promise<void> {
    return resizeMirror(id, bounds);
  }

  stopMirror(id: number): Promise<void> {
    return stopMirror(id);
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