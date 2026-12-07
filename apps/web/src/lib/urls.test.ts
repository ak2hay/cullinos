import { describe, expect, it } from 'vitest';
import { planRegisterUrl } from './urls';

describe('planRegisterUrl', () => {
  it('adds plan and cycle to the register URL', () => {
    expect(planRegisterUrl('https://admin.cullinos.com/register', 'STARTER', 'yearly')).toBe(
      'https://admin.cullinos.com/register?plan=starter&cycle=yearly',
    );
  });

  it('keeps existing query params', () => {
    expect(planRegisterUrl('https://admin.cullinos.com/register?ref=x', 'qsr', 'monthly')).toBe(
      'https://admin.cullinos.com/register?ref=x&plan=qsr&cycle=monthly',
    );
  });
});
