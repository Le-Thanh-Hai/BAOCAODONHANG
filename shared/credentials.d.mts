export function passwordHash(password:string,pepper:string,salt?:Uint8Array):Promise<string>
export function verifyPassword(password:string,pepper:string,stored:string):Promise<boolean>
