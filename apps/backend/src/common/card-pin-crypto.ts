import { BadRequestException, InternalServerErrorException } from '@nestjs/common';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

function encryptionKey() {
  const secret = process.env.CARD_PIN_ENCRYPTION_KEY?.trim() || process.env.JWT_SECRET?.trim();
  if (!secret) throw new InternalServerErrorException('Clave de cifrado no configurada');
  return createHash('sha256')
    .update('iwm-card-pin-vault:v1:' + secret)
    .digest();
}

export function encryptCardPin(pin: string): string {
  if (typeof pin !== 'string' || !/^\d{4,6}$/.test(pin)) {
    throw new BadRequestException('El PIN debe contener entre 4 y 6 dígitos');
  }
  const key = encryptionKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(pin, 'utf8'), cipher.final()]);
  return `v1:${iv.toString('base64')}:${cipher.getAuthTag().toString('base64')}:${ciphertext.toString('base64')}`;
}

export function decryptCardPin(payload: string): string {
  const key = encryptionKey();
  try {
    if (typeof payload !== 'string') throw new Error('Invalid payload');
    const parts = payload.split(':');
    if (parts.length !== 4 || parts[0] !== 'v1') throw new Error('Invalid version');
    const buffers = parts.slice(1).map((part) => {
      const buffer = Buffer.from(part, 'base64');
      if (!part || buffer.toString('base64') !== part) throw new Error('Invalid base64');
      return buffer;
    });
    const [iv, tag, ciphertext] = buffers;
    if (iv.length !== 12 || tag.length !== 16 || ciphertext.length < 4 || ciphertext.length > 6) {
      throw new Error('Invalid lengths');
    }
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const pin = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    if (!/^\d{4,6}$/.test(pin)) throw new Error('Invalid PIN');
    return pin;
  } catch {
    throw new BadRequestException('El PIN cifrado es inválido');
  }
}
