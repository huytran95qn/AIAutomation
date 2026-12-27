import { AndroidDeviceRepository } from '../../infrastructure/repositories/AndroidDeviceRepository';
import { Inject, Injectable } from '../../shared/Decorators';
import type { AnalyzeScreenInput, Device, DeviceAction, DraftRuleInput, MirrorBounds, PlanGoalInput, ScreenDecision, TaskPlan, TestRule } from '../../types/android';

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

  planGoal(input: PlanGoalInput): Promise<TaskPlan> {
    return this.repository.planGoal(input);
  }

  findTestRule(prompt: string): Promise<TestRule | null> {
    return this.repository.findTestRule(prompt);
  }

  draftTestRule(input: DraftRuleInput): Promise<string> {
    return this.repository.draftTestRule(input);
  }

  saveTestRule(markdown: string): Promise<TestRule> {
    return this.repository.saveTestRule(markdown);
  }

  launchApp(serial: string, packageName: string): Promise<void> {
    return this.repository.launchApp(serial, packageName);
  }

  foregroundPackage(serial: string): Promise<string | null> {
    return this.repository.foregroundPackage(serial);
  }

  startMirror(serial: string, id: number, bounds: MirrorBounds, onEvent: (error: string | null) => void): Promise<void> {
    return this.repository.startMirror(serial, id, bounds, onEvent);
  }

  resizeMirror(id: number, bounds: MirrorBounds): Promise<void> {
    return this.repository.resizeMirror(id, bounds);
  }

  stopMirror(id: number): Promise<void> {
    return this.repository.stopMirror(id);
  }

  performAction(serial: string, action: DeviceAction): Promise<void> {
    return this.repository.performAction(serial, action);
  }
}