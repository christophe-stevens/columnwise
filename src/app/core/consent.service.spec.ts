import { afterEach, describe, expect, it } from 'vitest';
import { ConsentService } from './consent.service';

describe('ConsentService', () => {
  afterEach(() => {
    localStorage.clear();
  });

  it('starts undecided when nothing is stored', () => {
    expect(new ConsentService().choice()).toBeNull();
  });

  it('grant() sets and persists "granted"', () => {
    const svc = new ConsentService();
    svc.grant();
    expect(svc.choice()).toBe('granted');
    expect(new ConsentService().choice()).toBe('granted');
  });

  it('decline() sets and persists "denied"', () => {
    const svc = new ConsentService();
    svc.decline();
    expect(svc.choice()).toBe('denied');
    expect(new ConsentService().choice()).toBe('denied');
  });

  it('reset() clears the choice back to undecided, including in storage', () => {
    const svc = new ConsentService();
    svc.grant();
    svc.reset();
    expect(svc.choice()).toBeNull();
    expect(new ConsentService().choice()).toBeNull();
  });
});
