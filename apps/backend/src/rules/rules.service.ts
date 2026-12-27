import { Injectable } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { existsSync, statSync } from 'node:fs';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { findRule, parseRule } from './rule-format';
import type { TestRule } from './rule.types';

@Injectable()
export class RulesService {
  /** A broken file is an error rather than skipped, so a mandatory rule cannot silently vanish. */
  async load(): Promise<TestRule[]> {
    const dir = rulesDir();
    const names = await readdir(dir).catch(() => [] as string[]);
    const rules: TestRule[] = [];
    for (const name of names.sort()) {
      if (!name.endsWith('.md') || name.toLowerCase() === 'readme.md') continue;
      const content = await readFile(join(dir, name), 'utf8').catch(() => {
        throw new RpcException(`Unable to read test rule ${name}`);
      });
      let rule: TestRule;
      try {
        rule = parseRule(content);
      } catch (error) {
        throw new RpcException(`Test rule ${name}: ${(error as Error).message}`);
      }
      if (rules.some(other => other.id === rule.id)) {
        throw new RpcException(`Test rule ${name}: duplicate id ${rule.id}`);
      }
      rules.push(rule);
    }
    return rules.sort((a, b) => (a.id < b.id ? -1 : 1));
  }

  async find(prompt: string): Promise<TestRule | null> {
    // A request that names no rule must not fail because of a broken rule file.
    if (!prompt.toLowerCase().includes('rule:')) return null;
    return findRule(await this.load(), prompt);
  }

  /** Creates `<id>.md`; an existing rule is never overwritten. */
  async save(markdown: string): Promise<TestRule> {
    const rule = parseRule(markdown);
    if ((await this.load()).some(other => other.id === rule.id)) {
      throw new RpcException(`A test rule with the id ${rule.id} already exists`);
    }
    const dir = rulesDir();
    await mkdir(dir, { recursive: true }).catch(() => {
      throw new RpcException('Unable to create the test-rules folder');
    });
    await writeFile(join(dir, `${rule.id}.md`), markdown, { flag: 'wx' }).catch(() => {
      throw new RpcException(`Unable to create ${rule.id}.md`);
    });
    return rule;
  }
}

function rulesDir(): string {
  const configured = process.env.ORBIT_TEST_RULES_DIR;
  if (configured) return configured;
  for (const start of [__dirname, process.cwd()]) {
    for (let dir = start; ; dir = dirname(dir)) {
      const candidate = join(dir, 'test-rules');
      if (existsSync(candidate) && statSync(candidate).isDirectory()) return candidate;
      if (dirname(dir) === dir) break;
    }
  }
  return join(process.cwd(), 'test-rules');
}
