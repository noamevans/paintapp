const { isUuid } = require('../../api/_lib/validate');

describe('isUuid', () => {
  it('accepts canonical uuids in either case', () => {
    expect(isUuid('20000000-0000-4000-8000-000000000001')).toBe(true);
    expect(isUuid('3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b')).toBe(true);
    expect(isUuid('3F2B8C1E-9A4D-4E6F-8B7A-1C2D3E4F5A6B')).toBe(true);
  });

  it('rejects legacy localStorage ids and other strings Postgres would refuse', () => {
    for (const value of [
      'mxqgk2dkao9e6', // the id behind the PATCH /api/jobs/:id 500s
      '',
      'undefined',
      'null',
      '3f2b8c1e9a4d4e6f8b7a1c2d3e4f5a6b', // Postgres accepts this, but we never send it
      '{3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b}',
      ' 3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b',
      '3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b\n',
      '3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6g',
      "3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b' or '1'='1"
    ]) {
      expect(isUuid(value), JSON.stringify(value)).toBe(false);
    }
  });

  it('rejects non-strings, including repeated query parameters', () => {
    for (const value of [undefined, null, 0, 123, true, {}, ['3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b']]) {
      expect(isUuid(value)).toBe(false);
    }
  });
});
