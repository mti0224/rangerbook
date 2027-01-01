/* Put the game data into res/. It is kept outside this public repository.

   GitHub Actions: the host sends it after GitHub has signed which repository is running, so no secret is stored here.
   A release of main also gets this month's sealing key (RB_SEAL_KEY).
   Elsewhere: copied from a checkout of the private data repository, ../rangerbook-data or RB_DATA_DIR. */
import {execFileSync} from 'node:child_process';
import {access,appendFile,cp,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url)),HOST='https://pvp-data.warmycat.com/';
const {ACTIONS_ID_TOKEN_REQUEST_URL:address,ACTIONS_ID_TOKEN_REQUEST_TOKEN:token,GITHUB_ACTIONS,GITHUB_ENV}=process.env;

async function get(url,options) {
  for(let attempt=1;;attempt++) {
    try {
      const response=await fetch(url,{...options,signal:AbortSignal.timeout(30000)});
      if(!response.ok)throw new Error('HTTP '+response.status+' from '+new URL(url).host+new URL(url).pathname);
      return Buffer.from(await response.arrayBuffer());
    } catch(error) {
      if(attempt===4)throw error;
      await new Promise(resolve=>setTimeout(resolve,attempt*5000));
    }
  }
}

if(GITHUB_ACTIONS) {
  if(!address)throw new Error('This job needs "id-token: write" to read the game data. Pull requests from forks cannot read it.');
  const identity=JSON.parse(await get(address+'&audience=rangerbook-data',{headers:{Authorization:'Bearer '+token}})).value;
  const answer=JSON.parse(await get(HOST+'access/github',{method:'POST',headers:{Authorization:'Bearer '+identity}}));
  console.log('::add-mask::'+answer.pass);
  const temp=await mkdtemp(path.join(tmpdir(),'rb-data-'));
  for(const name of ['v1','v2']) {
    const file=path.join(temp,name+'.tar.xz');
    await writeFile(file,await get(HOST+'game/'+name+'.tar.xz',{headers:{'X-RB-Pass':answer.pass}}));
    execFileSync('tar',['-xJf',file,'-C',root,'res'],{stdio:'inherit'});
  }
  await rm(temp,{recursive:true});
  if(answer.seal) {
    console.log('::add-mask::'+answer.seal.key);
    await appendFile(GITHUB_ENV,'RB_SEAL_KEY='+JSON.stringify(answer.seal)+'\n');
    console.log('Sealing key '+answer.seal.epoch+' received');
  }
} else {
  const source=path.join(path.resolve(root,process.env.RB_DATA_DIR || '../rangerbook-data'),'res');
  await access(source).catch(()=>{throw new Error('No game data at '+source+'. Clone the private repository mti0224/rangerbook-data next to this one.');});
  await cp(source,path.join(root,'res'),{recursive:true});
}
await access(path.join(root,'res/v2/rangers.json'));
console.log('Game data is in res/');
