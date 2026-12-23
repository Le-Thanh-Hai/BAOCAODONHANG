import {argon2id,argon2idAsync} from '@noble/hashes/argon2.js'
import {timingSafeEqual, randomBytes} from 'node:crypto'
import {Buffer} from 'node:buffer'

const parameters = { t: 2, m: 19456, p: 1, dkLen: 32 }
export async function passwordHash(password, pepper, salt = randomBytes(16), vaultId) {
  if (typeof pepper !== 'string' || pepper.length < 32) throw new Error('AUTH_PEPPER phải dài ít nhất 32 ký tự.')
  const input = new TextEncoder().encode(JSON.stringify([password, pepper]))
  const hash = vaultId ? argon2id(input, salt, parameters) : await argon2idAsync(input, salt, parameters)
  const prefix = vaultId ? 'argon2id$2$' + vaultId + '$' : 'argon2id$1$'
  return prefix + Buffer.from(salt).toString('base64url') + '$' + Buffer.from(hash).toString('base64url')
}
const hashFormat = /^argon2id\$(?:1\$|2\$([a-f0-9]{32})\$)([A-Za-z0-9_-]{22})\$([A-Za-z0-9_-]{43})$/
export function passwordVaultId(stored) {
  return hashFormat.exec(stored)?.[1]
}
export async function verifyPassword(password, pepper, stored) {
  const record = hashFormat.exec(stored)
  if (!record) return false
  const [, vaultId, salt, expected] = record
  const actual = (await passwordHash(password, pepper, Buffer.from(salt, 'base64url'), vaultId)).split('$').at(-1)
  return timingSafeEqual(Buffer.from(actual, 'base64url'), Buffer.from(expected, 'base64url'))
}
