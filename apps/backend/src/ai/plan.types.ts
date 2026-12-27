export type PlanFact = { key: string; value: string };

export type PlannedTask = {
  id: string;
  title: string;
  instruction: string;
  devices: string[];
  dependsOn: string[];
  ruleStep: string;
  /** Set from the rule, not by the planner. */
  cleanup: boolean;
  expectedResult: string | null;
  expectedText: string | null;
  captureAs: string | null;
};

export type TaskPlan = {
  title: string;
  summary: string;
  facts: PlanFact[];
  tasks: PlannedTask[];
};
