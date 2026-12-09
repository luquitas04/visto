import { EVENTS } from './events';
import { PATTERNS } from './patterns';
import { QUEUES } from './queues';

const RPC_PATTERN_FORMAT = /^[a-z]+\.[a-z]+(-[a-z]+)*$/;
const EVENT_FORMAT = /^[a-z]+\.[a-z]+(-[a-z]+)*$/;

const allPatterns = Object.values(PATTERNS).flatMap((group) => Object.values(group));

describe('contracts', () => {
  it('has unique RPC patterns', () => {
    expect(new Set(allPatterns).size).toBe(allPatterns.length);
  });

  it('formats RPC patterns as <service>.<action> in kebab-case', () => {
    allPatterns.forEach((pattern) => expect(pattern).toMatch(RPC_PATTERN_FORMAT));
  });

  it('prefixes each pattern group with its service name', () => {
    Object.entries(PATTERNS).forEach(([service, group]) => {
      Object.values(group).forEach((pattern) =>
        expect(pattern.startsWith(`${service.toLowerCase()}.`)).toBe(true),
      );
    });
  });

  it('has unique events named <entity>.<past-tense> in kebab-case', () => {
    const events = Object.values(EVENTS);
    expect(new Set(events).size).toBe(events.length);
    events.forEach((event) => expect(event).toMatch(EVENT_FORMAT));
  });

  it('never reuses an event name as an RPC pattern', () => {
    Object.values(EVENTS).forEach((event) => expect(allPatterns).not.toContain(event));
  });

  it('has one unique queue per service', () => {
    const queues = Object.values(QUEUES);
    expect(new Set(queues).size).toBe(Object.keys(PATTERNS).length);
  });
});
