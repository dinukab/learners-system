import { newPasswordSchema } from './auth.schemas';

describe('newPasswordSchema', () => {
  it.each(['Password123', 'a1b2c3d4', 'Long passphrase 2026'])('accepts %s', (pw) => {
    expect(newPasswordSchema.safeParse(pw).success).toBe(true);
  });

  it.each(['short1', 'onlyletters', '12345678', 'x'.repeat(129) + '1'])('rejects %s', (pw) => {
    expect(newPasswordSchema.safeParse(pw).success).toBe(false);
  });
});
