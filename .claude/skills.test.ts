import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The skills are meant to be lifted into other repositories, so they must hang together
// without help and must not carry this repository's details.
const dir = '.claude/skills';
const names = readdirSync(dir).filter((name) => existsSync(`${dir}/${name}/SKILL.md`));
const skillFile = (name: string) => readFileSync(`${dir}/${name}/SKILL.md`, 'utf8');
/** The one step of each use case that the reader replaces with their own lives in its own file. */
const yours: Record<string, string> = {
  'build-behind-a-flag': 'build.md',
  'release-a-flag': 'confirm-it-is-deployed.md',
  'validate-a-release': 'read-the-metrics.md',
};
/** Everything an agent reads when it runs the skill. */
const read = (name: string) => skillFile(name) + (yours[name] ? `\n${readFileSync(`${dir}/${name}/${yours[name]}`, 'utf8')}` : '');
const rules = readFileSync('.claude/rules/feature-flags.md', 'utf8');
const readme = readFileSync('README.md', 'utf8');
const projectTable = rules.slice(rules.indexOf('## This project'), rules.indexOf('## Skills'));

describe('flag skills', () => {
  it.each(names)('%s has valid frontmatter and is named after its folder', (name) => {
    const front = /^---\n([\s\S]*?)\n---\n/.exec(read(name))?.[1] ?? '';
    expect(front).toContain(`name: ${name}\n`);
    const description = /^description: (.*)$/m.exec(front)?.[1] ?? '';
    expect(description.length).toBeGreaterThan(20);
    // An unquoted ": " inside a YAML value ends it early.
    expect(description).not.toContain(': ');
  });

  it.each(names)('%s only runs skills that exist', (name) => {
    for (const [, other] of read(name).matchAll(/`\/?((?:flag|build|check|release|clean|validate|demo)-[a-z-]+)[ `]/g)) {
      expect(names, `${name} mentions ${other}`).toContain(other);
    }
  });

  it.each(names)('%s carries no project details', (name) => {
    expect(read(name)).not.toMatch(/app\/|scripts\/|npm |FLAGS|isEnabled|`main`|`production`|checkout|Guarded/);
  });

  it.each(names)('%s uses only names the project table defines', (name) => {
    const defined = [...projectTable.matchAll(/^\| ([A-Z][^|]+?) \|/gm)].map((m) => m[1]!.toLowerCase());
    for (const [, term] of read(name).matchAll(/\*\*([a-z][a-z ]+)\*\*/g)) {
      expect(defined, `${name} uses **${term}**`).toContain(term!.replace(/^the /, ''));
    }
  });

  it('there are three use cases, the gate, and the demo workflow that joins them', () => {
    expect([...names].sort()).toEqual(['build-behind-a-flag', 'check-flag-coverage', 'demo-workflow', 'release-a-flag', 'validate-a-release']);
  });

  it.each(names)('%s has the sections a reader expects', (name) => {
    const sections = name === 'check-flag-coverage' ? ['Steps', 'Result', 'Slot it in'] : name === 'demo-workflow' ? ['Steps', 'Result', 'Make it real'] : ['Steps', 'Result', 'The step that is yours', 'Checkpoints', 'Slot it in'];
    for (const section of sections) expect(read(name), `${name} has "${section}"`).toContain(`\n## ${section}\n`);
  });

  it.each(Object.entries(yours))('%s keeps the step that is yours in %s, and nothing else beside the skill', (name, file) => {
    expect(readdirSync(`${dir}/${name}`).sort()).toEqual(['SKILL.md', file].sort());
    expect(skillFile(name)).toMatch(new RegExp(`^\\d+\\. \\*\\*.+\\*\\* Read \`${file}\` in this skill's folder`, 'm'));
    expect(readFileSync(`${dir}/${name}/${file}`, 'utf8')).toContain('This step is yours.');
  });

  it('every skill is listed in the rules and the README', () => {
    for (const name of names) {
      expect(readme, name).toContain(name);
      expect(rules, name).toContain(`/${name}`);
    }
    expect(existsSync('.mcp.json')).toBe(true);
  });
});
