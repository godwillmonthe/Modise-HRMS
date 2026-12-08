import { describe, expect, it } from 'vitest';
import { developmentOrigin } from '../src/main/policy';

describe('development renderer', () => {
  it('accepts the local Vite server', () => {
    expect(developmentOrigin('http://127.0.0.1:5173/')).toBe('http://127.0.0.1:5173');
  });
  it.each(['https://example.invalid', 'http://localhost.example.invalid',
    'file:///other.html', 'http://user@localhost', 'http://localhost/other'])(
    'rejects %s', value => expect(() => developmentOrigin(value)).toThrow()
  );
});
