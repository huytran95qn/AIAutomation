import {
  analyzeScreen,
  captureScreen,
  draftTestRule,
  findTestRule,
  inputDeviceText,
  isAndroidDevicesAvailable,
  listDevices,
  planGoal,
  saveTestRule,
  sendDeviceKey,
  swipeDevice,
  tapDevice,
} from '../../services/androidDevices';
import { Injectable } from '../../shared/Decorators';
import type { AnalyzeScreenInput, Device, DeviceAction, DraftRuleInput, PlanGoalInput, ScreenDecision, TaskPlan, TestRule } from '../../types/android';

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