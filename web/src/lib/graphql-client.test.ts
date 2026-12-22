import { describe, expect, it } from 'vitest';
import { GraphQLRequestError } from './graphql-client';

describe('GraphQLRequestError', () => {
  it('explains a missing permission', () => {
    const error = new GraphQLRequestError([
      { message: 'Exception while fetching data (/users) : Forbidden\r\n\r\nForbiddenException: Forbidden' },
    ]);
    expect(error.message).toBe('Tu cuenta no tiene permiso para hacer esto.');
  });

  it('keeps the first line of any other error', () => {
    const error = new GraphQLRequestError([{ message: 'Exception while fetching data (/x) : Boom\n\tat y' }]);
    expect(error.message).toBe('Boom');
  });
});
