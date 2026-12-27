export type RuleStep = {
  id: string;
  /** Device roles (A, B, ...); empty means every device. */
  roles: string[];
  text: string;
};

export type TestRule = {
  id: string;
  title: string;
  keywords: string[];
  preconditions: string[];
  steps: RuleStep[];
  passCriteria: string[];
  forbidden: string[];
  cleanup: RuleStep[];
};
