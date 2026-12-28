import {test} from 'node:test';
import assert from 'node:assert/strict';
import {progress,classify} from './studio/eligibility.js';
import {assess} from './check-platform.mjs';
const games=Array.from({length:6},(_,i)=>({id:'g'+i,source:'https://github.com/game/repo'+i,play:'https://game.example/'+i}));
const credits=games.map(({id:game,source,play},i)=>({game,source,login:'player',reviewed:true,githubId:82,...(i?{type:'improvement',pull:i,merged:true}:{type:'publication',creator:true,playtested:true,play})}));
const edit=[{filename:'store.js'}],pr={user:{id:82},changed_files:1};
test('both milestones are required and repeated contributions count once',()=>{
 assert.ok(progress(82,credits,games).eligible);
 for(const c of [credits.slice(1),credits.slice(0,5).concat(credits[1]),[...credits.slice(1),{...credits[0],playtested:false}],[...credits.slice(1),{...credits[0],play:'https://new.example'}],[...credits.slice(0,5),{...credits[5],reviewed:false}],[...credits.slice(0,5),{...credits[5],merged:false}]])assert.ok(!progress(82,c,games).eligible);
 assert.ok(!progress(82,credits,games.slice(1)).eligible);
 assert.ok(!progress(6,credits,games).eligible);
 assert.ok(!progress(82,[...credits.slice(0,5),{...credits[5],game:'g0',source:games[0].source}],games).eligible);
});
test('scope covers mixed changes and file renames',()=>{
 assert.equal(classify([{filename:'community.json'}],1),'games');
 assert.equal(classify([{filename:'star-skipper/index.html'}],1),'games');
 assert.equal(classify([{filename:'community.json',previous_filename:'worker.mjs'}],1),'platform');
 assert.equal(classify([{filename:'community.json'},...edit],2),'platform');
 assert.equal(classify([{filename:'community.json'}],2),'platform');
 assert.equal(classify([{filename:'studio/credits.json'}],1),'maintainer');
});
test('PR author must also own five confirmed merged improvements',async()=>{
 const proof=async repo=>({user:{id:82},merged:true,base:{repo:{full_name:repo}}});
 assert.equal(await assess(pr,edit,credits,games,1,proof),'qualified');
 assert.equal(await assess(pr,edit,credits,games,1,async repo=>({...await proof(repo),user:{id:81}})),'ineligible');
 assert.equal(await assess(pr,edit,credits,games,1,async repo=>({...await proof(repo),merged:false})),'ineligible');
 assert.equal(await assess(pr,edit,[],games,1,proof),'ineligible');
 assert.equal(await assess(pr,edit,[],games,82,proof),'owner');
 assert.equal(await assess(pr,[{filename:'studio/credits.json'}],credits,games,1,proof),'reserved');
});
test('five separate arcade games count independently and the base branch must match',async()=>{
 const source=i=>'https://github.com/tituspaine/og-arcade/tree/game-g'+i;
 const list=games.map((x,i)=>i?{...x,source:source(i)}:x);
 const ledger=credits.map((x,i)=>({...x,source:list[i].source}));
 const proof=async (repo,i)=>({user:{id:82},merged:true,base:{ref:'game-g'+i,repo:{full_name:repo}}});
 assert.equal(await assess(pr,edit,ledger,list,1,proof),'qualified');
 assert.equal(await assess(pr,edit,ledger,list,1,repo=>proof(repo,1)),'ineligible');
});

import {review} from './check-platform.mjs';
function mockApi(paths,author=82,change=false){
 const events=[];
 const api=async(path,method='GET',body)=>{
  if(method!=='GET'){events.push([path,method,body]);return {}}
  if(path.includes('/files?')){
   const page=Number(path.split('page=').at(-1));
   return paths.slice((page-1)*100,page*100).map(filename=>({filename}));
  }
  return {user:{id:author},state:'open',head:{sha:change?String(Math.random()):'head'},changed_files:paths.length,
    base:{sha:'base',ref:'main',repo:{owner:{id:1},full_name:'tituspaine/og-games'}}};
 };
 return {api,events};
}
test('uncredited platform author is closed only during enforcement',async()=>{
 const {api,events}=mockApi(['studio/studio.js'],-9);
 assert.equal(await review(api,14),'ineligible');
 assert.deepEqual(events,[]);
 assert.equal(await review(api,14,true),'ineligible');
 assert.deepEqual(events,[['/repos/tituspaine/og-games/pulls/14','PATCH',{state:'closed'}]]);
});
test('game submissions stay open and reserved files are identified on later pages',async()=>{
 const game=mockApi(['community.json']);
 assert.equal(await review(game.api,13,true),'games');
 assert.deepEqual(game.events,[]);
 const mixed=mockApi([...Array(100).fill('star-skipper/icon.svg'),'studio/credits.json']);
 assert.equal(await review(mixed.api,12,true),'reserved');
 assert.equal(mixed.events.length,1);
});
test('a changed head cancels the write, and the maintainer can release',async()=>{
 const race=mockApi(['worker.mjs'],82,true);
 await assert.rejects(review(race.api,11,true),/Review changed/);
 assert.deepEqual(race.events,[]);
 const owner=mockApi(['worker.mjs'],1);
 assert.equal(await review(owner.api,12,true),'owner');
 assert.deepEqual(owner.events,[]);
});
