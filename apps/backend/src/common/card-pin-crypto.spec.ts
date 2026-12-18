import { BadRequestException, InternalServerErrorException } from '@nestjs/common';
import { decryptCardPin, encryptCardPin } from './card-pin-crypto';

describe('card PIN encryption', () => {
  const originalKey = process.env.CARD_PIN_ENCRYPTION_KEY;
  const originalJwt = process.env.JWT_SECRET;

  beforeEach(() => {
    process.env.CARD_PIN_ENCRYPTION_KEY = 'test-only-card-key';
    process.env.JWT_SECRET = 'test-only-jwt-key';
  });

  afterEach(() => {
    if (originalKey === undefined) delete process.env.CARD_PIN_ENCRYPTION_KEY;
    else process.env.CARD_PIN_ENCRYPTION_KEY = originalKey;
    if (originalJwt === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalJwt;
  });

  it.each(['0123', '12345', '987654'])('roundtrips %s', (pin) => {
    const encrypted = encryptCardPin(pin);
    expect(encrypted).toMatch(/^v1:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$/);
    expect(decryptCardPin(encrypted)).toBe(pin);
  });

  it('uses a fresh 12 byte IV on every write', () => {
    const first = encryptCardPin('1234');
    const second = encryptCardPin('1234');
    expect(first).not.toBe(second);
    expect(first.split(':')[1]).not.toBe(second.split(':')[1]);
    expect(Buffer.from(first.split(':')[1], 'base64')).toHaveLength(12);
  });

  it.each([1, 2, 3])('rejects tampering with part %s', (index) => {
    const parts = encryptCardPin('1234').split(':');
    const bytes = Buffer.from(parts[index], 'base64');
    bytes[0] ^= 1;
    parts[index] = bytes.toString('base64');
    expect(() => decryptCardPin(parts.join(':'))).toThrow(BadRequestException);
  });

  it.each(['', '123', '1234567', '12a4', ' 1234', '1234\n', '１２３４'])(
    'rejects invalid PIN %j',
    (pin) => {
      expect(() => encryptCardPin(pin)).toThrow(BadRequestException);
    },
  );

  it.each(['', 'v2:a:b:c', 'v1:a:b:c', 'v1::::', 'v1:AAAA:AAAA:AAAA'])(
    'rejects malformed payload %j',
    (value) => {
      expect(() => decryptCardPin(value)).toThrow(BadRequestException);
    },
  );

  it('rejects noncanonical base64 and additional fields', () => {
    const payload = encryptCardPin('1234');
    expect(() => decryptCardPin(payload + ':extra')).toThrow(BadRequestException);
    expect(() => decryptCardPin(payload.replace('v1:', 'v1: '))).toThrow(BadRequestException);
  });

  it('falls back to trimmed JWT secret when the dedicated key is blank', () => {
    process.env.CARD_PIN_ENCRYPTION_KEY = ' ';
    process.env.JWT_SECRET = ' test-fallback ';
    const payload = encryptCardPin('1234');
    process.env.JWT_SECRET = 'test-fallback';
    expect(decryptCardPin(payload)).toBe('1234');
  });

  it('fails closed if no encryption secret is configured', () => {
    const payload = encryptCardPin('1234');
    delete process.env.CARD_PIN_ENCRYPTION_KEY;
    process.env.JWT_SECRET = ' ';
    expect(() => encryptCardPin('1234')).toThrow(InternalServerErrorException);
    expect(() => decryptCardPin(payload)).toThrow(InternalServerErrorException);
  });
});
