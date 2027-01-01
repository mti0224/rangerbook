import {execFileSync} from 'node:child_process';
import {readdir} from 'node:fs/promises';
import path from 'node:path';

const blockedRoots=['backend/','ops/','deploy/systemd/','docs/','records/','runbooks/'];
const blockedFiles=new Set(['res/resource_asset_manifest.json','tests/test_popular_pages.py','tests/test_game_binding.py','tests/test_player_equipment_values.py']);
const root=process.cwd();
const violations=[];
async function walk(dir='') {
  for(const item of await readdir(path.join(root,dir),{withFileTypes:true})) {
    if(item.name==='.git' || item.name==='node_modules' || item.name==='_site')continue;
    const name=path.posix.join(dir,item.name);
    if(item.isDirectory()){await walk(name);continue;}
    const privateAws=name.startsWith('deploy/aws/') &&
      name!=='deploy/aws/v2/locales/ui.json';
    if(blockedRoots.some(p=>name.startsWith(p)) || blockedFiles.has(name) || privateAws)violations.push(name);
  }
}
await walk();
// Game data may be present while building, but not in the repository itself.
const openRes=new Set(['res/更新日誌.json','res/ranger_stats_config.json','res/data-version.json']);
const tracked=execFileSync('git',['-c','core.quotePath=false','ls-files','res'],{encoding:'utf8'}).split('\n').filter(Boolean);
violations.push(...tracked.filter(name=>!openRes.has(name)));
if(violations.length)throw new Error('Private maintenance files in public source:\n'+violations.join('\n'));
console.log('PUBLIC_BOUNDARY_OK private maintenance source excluded; authored JSON retained');
