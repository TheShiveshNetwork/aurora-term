import { describe, expect, it } from 'vitest';
import { extractField, findEnvelope, readEnvelope } from '../src/runs/envelope';

describe('findEnvelope', () => {
  it('finds an envelope in prose and in a code fence', () => {
    const json = '{"status":"completed","message":"a } b \\" {"}';
    const expected = { status: 'completed', message: 'a } b " {' };
    expect(findEnvelope(`Sure {ok}:\n\`\`\`json\n${json}\n\`\`\``)).toEqual(expected);
    expect(findEnvelope(json)).toEqual(expected);
  });

  it('takes the last one', () => {
    expect(findEnvelope('{"status":"executing","command":"a"} {"status":"error","message":"b"}')?.message).toBe('b');
  });

  it('accepts null for a field and an unknown status', () => {
    expect(findEnvelope('{"status":"done","message":"m","command":null}')).toEqual({ status: 'completed', message: 'm' });
  });

  it('is fast for a broken answer', () => {
    const startedAt = Date.now();
    findEnvelope('{'.repeat(50_000));
    expect(Date.now() - startedAt).toBeLessThan(2000);
  });

  it('ignores other and incomplete JSON', () => {
    expect(findEnvelope('{"a":1}')).toBeNull();
    expect(findEnvelope('{"status":"completed","message":"')).toBeNull();
  });
});

describe('readEnvelope', () => {
  it('recovers JSON with line breaks in a string', () => {
    expect(readEnvelope('{"status":"completed","message":"one\ntwo \\"x\\""}')).toEqual({
      status: 'completed',
      message: 'one\ntwo "x"',
    });
  });

  it('keeps an answer that has JSON in it', () => {
    const answer = 'The server sends:\n```json\n{"status":"ok"}\n```';
    expect(readEnvelope(answer)).toEqual({ status: 'completed', message: answer });
  });

  it('does not show broken JSON to the user', () => {
    expect(readEnvelope('{"foo": ')).toMatchObject({ status: 'error' });
    expect(readEnvelope('```json\n{"foo": \n```')).toMatchObject({ status: 'error' });
    expect(readEnvelope('  ')).toMatchObject({ status: 'error' });
  });
});

it('reads fields from JSON that is still written', () => {
  expect(extractField('{"planning":"I look","message":"Th', 'planning')).toEqual(['I look']);
  expect(extractField('{"planning":"I look","message":"Th', 'message')).toEqual([]);
});
