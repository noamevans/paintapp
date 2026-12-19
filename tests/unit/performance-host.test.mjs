import { isProductionHost } from '../performance/host-guard.mjs';

describe('performance test production host guard', () => {
  it.each([
    'paintapp-kohl.vercel.app',
    'PAINTAPP-KOHL.VERCEL.APP.',
    'paintapp-git-main-noam-evans-projects.vercel.app',
    'PAINTAPP-GIT-MAIN-NOAM-EVANS-PROJECTS.VERCEL.APP.'
  ])('blocks production host %s', hostname => {
    expect(isProductionHost(hostname)).toBe(true);
  });

  it.each([
    'paintapp-git-feature-noam-evans-projects.vercel.app',
    'paintapp-preview.vercel.app'
  ])('allows preview host %s', hostname => {
    expect(isProductionHost(hostname)).toBe(false);
  });
});
