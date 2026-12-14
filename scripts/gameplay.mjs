import { execFileSync, spawn } from 'node:child_process';
import { randomBytes, createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';

process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const spatial=process.argv.includes('--spatial');
const home = spatial?'.data/spatial-lab':'.data/gameplay';
mkdirSync(home, { recursive: true });
const secrets = home + '/local.json';
const name = spatial?'everdoor-spatial-lab-db':'everdoor-gameplay-db';
const key = () => randomBytes(32).toString('hex');
const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8', windowsHide: true }).trim();
const db = (...args) => docker('exec', name, ...args);
const sql = (database, query) => db('psql','-U','guide','-d',database,'-At','-v','ON_ERROR_STOP=1','-c',query);
if (!existsSync(secrets)) {
  if (docker('volume','ls','-q').split(/\s/).includes(name)) throw Error('Restore local.json before restarting');
  writeFileSync(secrets, JSON.stringify({password:key(),session:key()}), {flag:'wx',mode:0o600});
}
const {password,session} = JSON.parse(readFileSync(secrets,'utf8'));
process.env.POSTGRES_PASSWORD = password;
if (!docker('ps','-a','--format','{{.Names}}').split(/\s/).includes(name)) {
  docker('run','-d','--name',name,'-p',spatial?'127.0.0.1:35515:5432':'127.0.0.1:35465:5432','-v',name+':/var/lib/postgresql/data',
    '-e','POSTGRES_USER=guide','-e','POSTGRES_PASSWORD','-e','POSTGRES_DB=game','postgres:16-alpine');
} else docker('start',name);
for(let attempt=0;;attempt++){
  try {
    if(db('pg_isready','-h','127.0.0.1','-U','guide','-d','game').includes('accepting connections')) break;
  } catch {
    if(attempt>45) throw Error('Postgres unavailable');
  }
  await sleep(1000);
}
const origin=spatial?'http://127.0.0.1:35513':'http://127.0.0.1:35463';
const env={...process.env,NODE_ENV:'development',HOST:'127.0.0.1',PORT:spatial?'35514':'35464',WEB_ORIGIN:origin,
  DATABASE_URL:'postgres://guide:'+password+'@127.0.0.1:'+(spatial?'35515':'35465')+'/game',SESSION_SECRET:session,
  UPLOAD_DIR:home+'/uploads',API_PROXY_TARGET:spatial?'http://127.0.0.1:35514':'http://127.0.0.1:35464',NRI_HTTP_REQUESTS_PER_MINUTE:'360'};
const server={cwd:'apps/server',env,stdio:'inherit'};
const journal=JSON.parse(readFileSync('apps/server/drizzle/meta/_journal.json','utf8')).entries;
if(sql('game',"SELECT count(*) FROM pg_tables WHERE schemaname IN ('public','drizzle')")==='0'){
  const id='initial_'+Date.now();
  const archive=home+'/'+id+'.dump';
  db('pg_dump','-U','guide','-Fc','game','-f','/tmp/'+id);
  docker('cp',name+':/tmp/'+id,archive);
  const hash=createHash('sha256').update(readFileSync(archive)).digest('hex');
  if(db('sha256sum','/tmp/'+id).split(' ')[0]!==hash) throw Error('Backup mismatch');
  db('createdb','-U','guide',id);
  db('pg_restore','-U','guide','-e','-d',id,'/tmp/'+id);
  if(sql(id,"SELECT count(*) FROM pg_tables WHERE schemaname='public'")!=='0') throw Error('Restore mismatch');
  console.log('Restored initial snapshot',archive,hash);
  execFileSync(process.execPath,['dist/migrate.js'],server);
}
// Never migrate an existing game on startup. Verify every receipt, including both 0048/0054 pairs.
const receipts=sql('game','SELECT created_at,hash FROM drizzle.__drizzle_migrations ORDER BY created_at').split('\n');
if(receipts.length!==journal.length || journal.some(({when,tag},index)=>{
  const source=readFileSync('apps/server/drizzle/'+tag+'.sql','utf8').replace(/\r\n/g,'\n');
  return ![source,source.replaceAll('\n','\r\n')].some(text=>
    when+'|'+createHash('sha256').update(text).digest('hex')===receipts[index]);
})) throw Error('Schema changed. Back up and verify PostgreSQL and uploads before upgrading.');
if(process.argv.includes('--prepare')) process.exit(0);
if(spatial&&process.argv.includes('--check')){
const {runLab}=await import('./spatial-playtest.mjs')
await runLab(env,home)
process.exit(0)
}
if(spatial&&existsSync(home+'/demo.json'))env.SPATIAL_DEMO_CAMPAIGN_ID=JSON.parse(readFileSync(home+'/demo.json','utf8')).campaignId
const api=spawn(process.execPath,['dist/index.js'],server);
const web=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview',...(spatial?['--outDir','../../.data/spatial-lab/web']:[]),'--host','127.0.0.1','--port',spatial?'35513':'35463','--strictPort'],{...server,cwd:'apps/web'});
let closing=false;
function stop(code){
  if(closing)return;
  closing=true;
  api.kill(); web.kill();
  process.exitCode=code;
}
for(const child of [web,api]) child.on('exit',code=>stop(code??1));
process.on('SIGINT',()=>stop(0));
process.on('SIGTERM',()=>stop(0));
console.log(origin);
