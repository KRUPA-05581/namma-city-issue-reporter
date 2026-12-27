import { describe, it, expect } from 'vitest';
import { getAllowedOrigins } from '../src/config/env.js';
import { registerSchema } from '../src/utils/validation.js';

describe('Origin Allowance Helper', () => {
  it('allows configured frontend origin and its loopback counterpart in non-production', () => {
    const origins = getAllowedOrigins();
    expect(origins.has('http://localhost:3000')).toBe(true);
    expect(origins.has('http://127.0.0.1:3000')).toBe(true);
  });
});

describe('Citizen Registration Validation', () => {
  it('normalizes email and accepts valid citizen registration payloads', () => {
    const parsed = registerSchema.parse({
      email: '  Citizen.Test@Example.COM ',
      password: 'SecurePassword123!',
      fullName: '  Ramesh Kumar  ',
      phone: '+91 98450 12345',
      role: 'admin',
    });

    expect(parsed.email).toBe('citizen.test@example.com');
    expect(parsed.fullName).toBe('Ramesh Kumar');
    expect(parsed.phone).toBe('+91 98450 12345');
    expect('role' in parsed).toBe(false);
  });

  it('accepts formatted phone numbers and empty optional phone', () => {
    expect(
      registerSchema.parse({
        email: 'a@example.com',
        password: 'StrongPassword1!',
        fullName: 'Priya Nair',
        phone: '',
      }).phone
    ).toBe('');

    expect(
      registerSchema.parse({
        email: 'b@example.com',
        password: 'StrongPassword1!',
        fullName: 'Priya Nair',
        phone: '+91 (9845) 012-345',
      }).phone
    ).toBe('+91 (9845) 012-345');
  });

  it('rejects invalid email, short name, short password, and invalid phone with clear messages', () => {
    const res = registerSchema.safeParse({
      email: 'not-an-email',
      password: 'short',
      fullName: 'A',
      phone: '12345',
    });

    expect(res.success).toBe(false);
    if (!res.success) {
      const fields = res.error.flatten().fieldErrors;
      expect(fields.email?.[0]).toContain('valid email');
      expect(fields.password?.[0]).toContain('at least 10 characters');
      expect(fields.fullName?.[0]).toContain('at least 2 characters');
      expect(fields.phone?.[0]).toContain('8–15 digits');
    }
  });
});
