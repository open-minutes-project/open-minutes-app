# Skill mechanics

The skill-specific branch of [`writing-for-agents`](SKILL.md): what changes when the document is a skill (frontmatter, the invocation choice, and router skills). Everything else about writing it is the universal reference in `SKILL.md`.

## Invocation

Give each skill a `SKILL.md` with YAML frontmatter. Set `name` to its directory name and write a short `description` that explains when to use it.

- For skills an agent can select on its own, include the conditions that should trigger the skill. Other skills can refer to it by name.
- For skills the user must request, start the description with “Only on explicit request.” and summarize the task. This is an instruction to the reader. Discovery and enforcement vary by client.

## Splitting by invocation

Create a separate skill when a task needs its own trigger or another skill needs to refer to it independently. Put shared guidance in a linked reference file when several request-only skills need it.

## Router skills

A router skill helps users choose among related skills. List each skill by name and explain when to choose it. Let the user select a request-only skill before starting it.
