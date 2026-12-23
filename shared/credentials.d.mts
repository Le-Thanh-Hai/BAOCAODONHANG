export function passwordHash(password:string,pepper:string,salt?:Uint8Array,vaultId?:string):Promise<string>
export function passwordVaultId(stored:string):string|undefined
export function verifyPassword(password:string,pepper:string,stored:string):Promise<boolean>
