import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const rules = mkdtempSync(join(tmpdir(), 'orbit-rules-'));
const RULE = '---\nid: sync\ntitle: Sync\nkeywords: dryer\n---\n## Steps\n- Open\n## PASS when\n- Shown\n';

describe('backend over stdio', () => {
  let server: ReturnType<typeof spawn>;
  const waiting = new Map<string, (response: any) => void>();
  let next = 0;

  beforeAll(() => {
    server = spawn(process.execPath, [join(__dirname, '../dist/main.js')], {
      env: { ...process.env, ORBIT_TEST_RULES_DIR: rules },
      stdio: ['pipe', 'pipe', 'inherit'],
    });
    createInterface({ input: server.stdout! }).on('line', line => {
      const response = JSON.parse(line);
      waiting.get(response.id)?.(response);
    });
  });

  afterAll(() => {
    server.kill();
    rmSync(rules, { recursive: true, force: true });
  });

  const call = (method: string, params: unknown) =>
    new Promise<any>(resolve => {
      const id = String(++next);
      waiting.set(id, resolve);
      server.stdin!.write(`${JSON.stringify({ id, method, params })}\n`);
    });

  it('saves and finds a rule', async () => {
    expect(await call('rules.find', { prompt: 'dryer rule:sync' })).toMatchObject({ ok: false });
    expect(await call('rules.save', { markdown: RULE })).toMatchObject({ ok: true, result: { id: 'sync' } });
    expect(await call('rules.find', { prompt: 'dryer' })).toMatchObject({ ok: true, result: null });
    expect(await call('rules.find', { prompt: 'rule:sync' })).toMatchObject({ result: { passCriteria: ['Shown'] } });
  });

  it('reports errors as messages', async () => {
    expect(await call('rules.save', { markdown: RULE })).toMatchObject({
      ok: false, error: 'A test rule with the id sync already exists',
    });
    expect(await call('nope', {})).toMatchObject({ ok: false, error: 'Unknown method nope' });
    expect(await call('rules.find', {})).toMatchObject({ ok: false, error: 'prompt must be a string' });
    expect(await call('ai.planGoal', { model: '', prompt: 'x', devices: [], ruleId: 'sync' })).toMatchObject({
      ok: false, error: 'Planning requires a model and at least one device',
    });
  });
});
