// Run only from the trusted default branch. Never import code from the proposed change.
import {progress,classify} from './studio/eligibility.js';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
const read=f=>JSON.parse(readFileSync(new URL(f,import.meta.url)));
export async function assess(pr,files,ledger,games,owner,fetchPull){
 const type=classify(files,pr.changed_files);
 if(pr.user.id===owner)return 'owner';
 if(type==='games')return 'games';
 if(type==='maintainer')return 'reserved';
 const result=progress(pr.user.id,ledger,games);
 if(!result.eligible)return 'ineligible';
 let verified=0;
 for(const item of result.edits) {
  const [repo,branch]=item.source.slice('https://github.com/'.length).split('/tree/');
  const evidence=await fetchPull(repo,item.pull);
  if((!branch||evidence?.base?.ref===branch) && evidence?.merged===true && evidence.user?.id===pr.user.id &&
     evidence.base?.repo?.full_name?.toLowerCase()===repo.toLowerCase() && ++verified>=5)return 'qualified';
 }
 return 'ineligible';
}
async function run(){
 const slug='tituspaine/og-games';
 const num=Number(process.argv[2]);
 if(!Number.isSafeInteger(num)||num<1)throw Error('Pass a pull request number');
 const enforce=process.argv.includes('--enforce') && process.env.GITHUB_REPOSITORY===slug && process.env.GITHUB_EVENT_NAME==='pull_request_target';
 const headers={Accept:'application/vnd.github+json','User-Agent':'OG-Games-Credit-Check'};
 if(process.env.GITHUB_TOKEN)headers.Authorization='Bearer '+process.env.GITHUB_TOKEN;
 async function api(path,method='GET',data){
  const r=await fetch('https://api.github.com'+path,{method,headers,redirect:'error',body:JSON.stringify(data)});
  if(!r.ok)throw Error('GitHub check unavailable ('+r.status+')');
  return r.json();
 }
 const verdict=await review(api,num,enforce);
 if(verdict==='closed')return;
 console.log('Contributor review',verdict);
 if(!['qualified','games','owner'].includes(verdict))process.exitCode=1;
}
export async function review(api,num,enforce=false){
 const slug='tituspaine/og-games',root='/repos/'+slug;
 const path=root+'/pulls/'+num;
 const pr=await api(path);
 if(pr.state!=='open')return 'closed';
 if(pr.base.repo.full_name!==slug||pr.base.ref!=='main')throw Error('Unexpected target');
 const files=[];
 if(!Number.isSafeInteger(pr.changed_files)||pr.changed_files<1||pr.changed_files>3000)throw Error('Complete file review required');
 for(let page=1;files.length<pr.changed_files;page++){
  const batch=await api(path+'/files?per_page=100&page='+page);
  if(!Array.isArray(batch)||!batch.length)throw Error('Incomplete review');
  files.push(...batch);
 }
 if(files.length!==pr.changed_files)throw Error('Review changed');
 const games=read('community.json').concat([
   {id:'star-skipper',source:'https://github.com/tituspaine/og-arcade/tree/game-star-skipper',play:'/star-skipper/'},
   {id:'cow-mobile',source:'https://github.com/tituspaine/COW',play:'https://cow-mobile.tituspainework.workers.dev/'},
   {id:'biker-lite',source:'https://github.com/tituspaine/LiteBike',play:'https://bikerlite.com/'}
 ]);
 const status=await assess(pr,files,read('studio/credits.json'),games,pr.base.repo.owner.id,(repo,n)=>api('/repos/'+repo+'/pulls/'+n));

 const eligible=['qualified','games','owner'].includes(status);
 if(enforce){
  const current=await api(path);
  if(current.state!=='open'||current.head.sha!==pr.head.sha||current.base.sha!==pr.base.sha)throw Error('Review changed');
  if(!eligible)await api(path,'PATCH',{state:'closed'});
 }
 return status;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await run();
