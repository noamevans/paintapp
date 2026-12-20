const { renderEach } = require('../../js/render-each');

describe('renderEach', () => {
  let consoleError;
  beforeEach(() => { consoleError = vi.spyOn(console, 'error').mockImplementation(() => {}); });
  afterEach(() => { consoleError.mockRestore(); delete globalThis.faro; });

  it('keeps rendering the views after one that throws, and reports the error', () => {
    const ran = [];
    const boom = new RangeError('date value is not finite');
    const report = vi.fn();
    renderEach([
      function renderJobs() { ran.push('jobs'); throw boom; },
      function renderStaff() { ran.push('staff'); },
      function renderQuotes() { ran.push('quotes'); }
    ], report);

    expect(ran).toEqual(['jobs', 'staff', 'quotes']);
    expect(report).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith(boom);
    expect(consoleError).toHaveBeenCalledWith('renderJobs failed:', boom);
  });

  it('sends caught errors to Faro by default', () => {
    const pushError = vi.fn();
    globalThis.faro = { api: { pushError } };
    const boom = new Error('broken view');
    renderEach([() => { throw boom; }, () => {}]);
    expect(pushError).toHaveBeenCalledWith(boom);
  });

  it('still renders the other views when Faro is missing or itself throws', () => {
    const ran = [];
    globalThis.faro = { api: { pushError() { throw new Error('faro down'); } } };
    renderEach([() => { throw new Error('x'); }, () => ran.push('next')]);
    delete globalThis.faro;
    renderEach([() => { throw new Error('y'); }, () => ran.push('again')]);
    expect(ran).toEqual(['next', 'again']);
  });
});
