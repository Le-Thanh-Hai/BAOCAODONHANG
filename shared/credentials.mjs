import {argon2idAsync} from '@noble/hashes/argon2.js'
import {timingSafeEqual, randomBytes} from 'node:crypto'
import {Buffer} from 'node:buffer'

const parameters = { t: 2, m: 19456, p: 1, dkLen: 32 }
export async function passwordHash(password, pepper, salt = randomBytes(16)) {
  if (typeof pepper !== 'string' || pepper.length < 32) throw new Error('AUTH_PEPPER phải dài ít nhất 32 ký tự.')
  const input = new TextEncoder().encode(JSON.stringify([password, pepper]))
  const hash = await argon2idAsync(input, salt, parameters)
  return 'argon2id$1$' + Buffer.from(salt).toString('base64url') + '$' + Buffer.from(hash).toString('base64url')
}
export async function verifyPassword(password, pepper, stored) {
  const [, , salt, expected] = stored.split('$')
  const actual = (await passwordHash(password, pepper, Buffer.from(salt, 'base64url'))).split('$')[3]
  return timingSafeEqual(Buffer.from(actual, 'base64url'), Buffer.from(expected, 'base64url'))
}
