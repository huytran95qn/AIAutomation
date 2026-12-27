export const DEFAULT_FILE_NAME = 'open-smartthings.yaml';

export const SAMPLE_SCRIPT = `name: Open SmartThings
steps:
  - key: HOME
  - launch: com.samsung.android.oneconnect
  - waitForForeground:
      package: com.samsung.android.oneconnect
      timeoutMs: 15000
`;
