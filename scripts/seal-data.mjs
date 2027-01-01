/* Seal game data at packaging time. Visitors' browsers open it with a key from the host (assets/js/pwa-data.js).
   RB_SEAL_KEY = {"epoch":"202701","key":"<base64url, 32 bytes>"}. Without it nothing is sealed. */
import {createCipheriv,createHash,createHmac} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {mkdir,readFile,rm,writeFile} from 'node:fs/promises';
import path from 'node:path';

const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
// Names and interface text stay readable: search engines and sign-in pages use them without a key.
export const isOpenData=name=>/^res\/v2\/(?:locales\/ui|names\/[\w-]+)\.json$/.test(name);
export const sealedName=name=>name.replace(/^res\/v2\//,'res/sealed/').replace(/\.json$/,'.bin');

export function sealKey(text) {
  if(!text)return null;
  const {epoch,key}=JSON.parse(text),bytes=Buffer.from(key,'base64url');
  if(!/^\d{6}$/.test(epoch) || bytes.length!==32)throw new Error('RB_SEAL_KEY is not valid');
  return {epoch,bytes};
}

/** Header: version, key name, nonce. The nonce follows the content, so unchanged files keep the same bytes. */
export function seal(name,plain,{epoch,bytes}) {
  const nonce=createHmac('sha256',bytes).update('nonce\0'+name+'\0').update(plain).digest().subarray(0,12);
  const cipher=createCipheriv('aes-256-gcm',bytes,nonce).setAAD(Buffer.from(name));
  return Buffer.concat([Buffer.from('RBG1'+epoch),nonce,cipher.update(gzipSync(plain,{level:9})),cipher.final(),cipher.getAuthTag()]);
}

/** Write the sealed copies and return {name:{hash,size}} keyed by the original name. */
export async function sealData(root,names,key) {
  await rm(path.join(root,'res/sealed'),{recursive:true,force:true});
  if(!key)return null;
  const files={};
  for(const name of names) {
    if(isOpenData(name))continue;
    const sealed=seal(name,await readFile(path.join(root,name)),key),target=path.join(root,sealedName(name));
    await mkdir(path.dirname(target),{recursive:true});
    await writeFile(target,sealed);
    files[name]={hash:hash(sealed),size:sealed.length};
  }
  return files;
}
