import { isValidNic, maskSensitive, nicBirthDate, normalizePhone, splitName } from './sri-lanka';
import { similarNames } from './learners.service';

describe('NIC helpers', () => {
  it('reads the birth date from a new 12-digit NIC (Feb counted as 29 days)', () => {
    // From the school's sample form: 200931000749 → 5 Nov 2009.
    expect(nicBirthDate('200931000749')).toBe('2009-11-05');
  });

  it('reads old 9-digit NICs and the +500 offset for women', () => {
    expect(nicBirthDate('853400937V')).toBe('1985-12-05');
    expect(nicBirthDate('858400937v')).toBe('1985-12-05');
  });

  it('rejects malformed numbers and impossible days', () => {
    expect(isValidNic('12345')).toBe(false);
    expect(isValidNic('200999900749')).toBe(false);
    expect(isValidNic('200106000749')).toBe(false); // 29 Feb 2001
    expect(isValidNic(' 2009 3100 0749 ')).toBe(true);
  });
});

describe('other helpers', () => {
  it('normalises Sri Lankan phone numbers', () => {
    expect(normalizePhone('+94 77 499 0788')).toBe('0774990788');
    expect(normalizePhone('077-499 0788')).toBe('0774990788');
  });

  it('masks all but the last 4 characters', () => {
    expect(maskSensitive('200931000749')).toBe('••••••••0749');
    expect(maskSensitive(null)).toBeNull();
  });

  it('splits a name with initials', () => {
    expect(splitName('N.M. Kasun Karunarathna')).toEqual({ firstName: 'N.M. Kasun', lastName: 'Karunarathna' });
  });

  it('compares names by shared words', () => {
    expect(similarNames('Kasun Tharuka Karunarathna', 'Karunarathna Kasun')).toBe(true);
    expect(similarNames('Kasun Perera', 'Nimal Perera')).toBe(false);
  });
});
