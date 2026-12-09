import { randomBytes, randomInt } from 'node:crypto';

export const newId = (prefix: string) => `${prefix}_${randomBytes(6).toString('hex')}`;
export const newToken = () => randomBytes(32).toString('hex');

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const newTicketCode = () =>
  Array.from({ length: 8 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
