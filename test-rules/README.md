# Test rules

Each `.md` file in this folder is one test rule (`README.md` itself is ignored). A rule applies only when the prompt contains `rule:<id>`; the plan must then follow that rule exactly.

## Format

```markdown
---
id: rule-name
title: Test case name
keywords: keyword 1, keyword 2
---

## Preconditions
- ...

## Steps
1. [A,B] A step both devices perform
2. [A] A step only device A performs

## PASS when
- ...

## Forbidden
- ...

## Cleanup
- [A] ...
```

- `id`: lowercase letters, digits and `-`.
- `title`, `keywords`, `Steps` and `PASS when` are required. The other sections are optional.
- `[A,B]` are device roles: A is the first device `@`-mentioned in the prompt, B is the second. A step without roles applies to every device.
- Section headings must be spelled as shown (case does not matter). A badly formatted file is reported as an error, not skipped.

## Choosing a rule

Add `rule:<id>` to the prompt. Without it, the app checks no rule and builds the plan directly from the request. To write a new rule, click "Draft a new rule instead" on the plan review screen.

## What code enforces and what the AI judges

- **Enforced by code:** every step is in the plan, on the right devices, in the right order, with no steps outside the rule.
- **Judged by the AI from screenshots:** whether each step is done, the `PASS when` criteria, and whether the `Forbidden` section is respected.

Set the `ORBIT_TEST_RULES_DIR` environment variable to use a different folder.
