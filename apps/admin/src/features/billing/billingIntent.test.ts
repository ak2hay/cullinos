import { describe, expect, it } from 'vitest';
import { parseBillingIntent } from './billingIntent';

describe('parseBillingIntent', () => {
  it('reads plan and cycle from the marketing CTA', () => {
    expect(parseBillingIntent('?plan=starter&cycle=yearly')).toEqual({ plan: 'starter', cycle: 'yearly' });
  });

  it('drops unknown cycles and junk slugs', () => {
    expect(parseBillingIntent('?plan=<script>&cycle=weekly')).toEqual({});
    expect(parseBillingIntent('?cycle=monthly')).toEqual({ cycle: 'monthly' });
  });
});
