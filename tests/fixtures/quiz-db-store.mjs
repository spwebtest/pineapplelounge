/** Disposable CI database adapter: synthetic data and trusted worker ONLY.
 * Uses psql solely to avoid adding a production package/dependency.
 * Never wire this fixture to a network route or live Supabase database. */
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {createTestQuizController} from '../../components/server/quiz-host-controller.mjs';
const validId=id=>typeof id==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(id);
const validHash=h=>typeof h==='string'&&/^[a-f0-9]{64}$/.test(h);
export function fixtureSql(sql){
  if(process.env.PINE_QUIZ_FIXTURE_DB!=='1'||process.env.PGDATABASE!=='pineapple_fixture'||
     process.env.PGHOST!=='127.0.0.1'||process.env.PGUSER!=='postgres')throw new Error('Disposable CI database only');
  return new Promise((resolve,reject)=>{
    const p=spawn('psql',['-X','-qAt','-v','ON_ERROR_STOP=1'],{stdio:['pipe','pipe','pipe']});
    let out='',err='';
    p.stdout.on('data',d=>out+=d);p.stderr.on('data',d=>err+=d);
    p.on('error',reject);
    p.stdin.on('error',reject);
    p.on('close',code=>code===0?resolve(out.trim()):reject(new Error('Fixture SQL failed: '+err.trim())));
    p.stdin.end(sql+'\n');
  });
}
export function quizSetup(config){
  if(config?.environment!=='isolated-test')throw new Error('Isolated test only');
  const cfg=structuredClone({presetId:config.presetId,rounds:config.rounds,roster:config.roster,
    teams:config.teams??null,doubleRounds:config.doubleRounds??[],testGroupId:config.testGroupId});
  return {config:{...config,...cfg,recovery:null},hash:createHash('sha256').update(JSON.stringify(cfg)).digest('hex')};
}
export function createDbQuizFixture({id,config,onConflict=()=>{},beforeCommit=async()=>{}}){
  if(!validId(id))throw new Error('Invalid fixture session');
  const setup=quizSetup(config);
  if(!validHash(setup.hash))throw new Error('Invalid setup hash');
  const scope="'"+id+"'::uuid,'"+setup.hash+"'";
  const worker=statement=>fixtureSql('set role pine_quiz_fixture_worker; '+statement);
  async function load(){
    const raw=await worker('select pine_quiz_fixture.load_checkpoint('+scope+');');
    if(!raw)throw new Error('Fixture session or setup not found');
    const data=JSON.parse(raw);
    if(!Number.isSafeInteger(data.revision)||data.revision<0)throw new Error('Invalid revision');
    return data;
  }
  async function transact(fn){
    for(let attempt=0;attempt<8;attempt++){
      const {revision,checkpoint}=await load();
      const controller=createTestQuizController({...setup.config,recovery:checkpoint});
      const result=await fn(controller);
      const json=JSON.stringify(controller.checkpoint());
      if(Buffer.byteLength(json)>24000000)throw new Error('Checkpoint too large');
      // Only fixed validated IDs/hash, numeric revision and hex-encoded JSON interpolate into SQL.
      const hex=Buffer.from(json).toString('hex');
      await beforeCommit({attempt,revision});
      const committed=await worker('select pine_quiz_fixture.commit_checkpoint('+scope+','+revision+
        ",convert_from(decode('"+hex+"','hex'),'UTF8')::jsonb);");
      if(committed!==''){
        if(Number(committed)!==revision+1)throw new Error('Unexpected committed revision');
        return result;
      }
      onConflict({attempt,revision}); // Replay only against the newly committed state.
    }
    throw new Error('Fixture contention limit exceeded; retry later');
  }
  return Object.freeze({publicView:()=>transact(c=>c.publicView()),
    hostAction:(principal,command)=>transact(c=>c.hostAction(principal,command)),
    intake:(update,verification)=>transact(c=>c.intake(update,verification))});
}
