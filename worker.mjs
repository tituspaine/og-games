import {player} from './player.mjs';
// Refresh the branch cache when shipping a catalog change with the Worker.
// Routine catalog-only merges still flow through the branch URL.
const config='https://raw.githubusercontent.com/tituspaine/og-games/main/community.json?release=3f73a099ccce7c74';
const starScript="'sha256-XPnxaMF6uyAWCm6E1KkD+F6CRXz2WtOq0eOmKGRQC/8='";
const common="default-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; connect-src 'self'; ";
// Keep the checked-in release playable through an upstream outage or a stale
// GitHub edge. Reject only specific obsolete snapshots, so future catalog edits,
// including removals, are picked up without a Worker deploy.
const stale=new Set(["053fc8a27f8b0b6447430127f5f400937e33e35439424c74c6e87b02d23be2c5","1273506d93eb4c3893843fdd50155a3f866c1a708f066a0c0895a8f4f460f4a9","5166e0752ab8281323efc185d596f30d1b50786b4460da21a367f5a54e965b3b", "ca8185d0381b47a22aab677046332f783154170632897cc188f4d08e0330569a", "d593e3882cafb971296e432fd112f1b7e6eb3d7ae4ad7ddabf71a2eff1d30fd6"]);
async function catalog(request,env){
 const headers={'Cache-Control':'no-cache, must-revalidate','X-Content-Type-Options':'nosniff','X-OG-Catalog':'github'};
 try{
  const r=await fetch(config,{cf:{cacheEverything:true,cacheTtl:90},signal:AbortSignal.timeout(1900)});
  if(!r.ok||Number(r.headers.get('content-length'))>512000)throw Error();
  const body=await r.text();
  if(body.length>512000)throw Error();
  const data=JSON.parse(body);
  if(!Array.isArray(data))throw Error();
  const bytes=new TextEncoder().encode(JSON.stringify(data));
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  const hash=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
  if(stale.has(hash))throw Error();
  return Response.json(data,{headers});
 }catch{
  try{
   const backup=await env.ASSETS.fetch(new Request(new URL('/community.json',request.url)));
   if(!backup.ok)throw Error();
   const data=await backup.json();
   if(!Array.isArray(data))throw Error();
   return Response.json(data,{headers:{...headers,'X-OG-Catalog':'release'}});
  }catch{return Response.json([],{headers:{'Cache-Control':'no-store','X-OG-Catalog':'fallback'}})}
 }
}
export default {
 async fetch(request,env){
  const u=new URL(request.url),p=u.pathname;
  const release=p.match(/^\/api\/releases\/(wildroot|relic|twin-tides|cinderline|orbit-salvage|honeyfield|switchyard|glassworks|harbor-kitchen|summit-siege|deep-drill|cloudcap|inkbound|fairwind|velvet-break|snowline|pressroom|clean-sheet|lunar-cradle|windlass|parcel-parade|mossbound|lantern-fox|arc-court|wordloom|ember-court|rail-sentinel|moss-links|firefly-waltz|night-wires|saltwing|icehouse|coral-market|reef-relief|copper-current|brass-lanes|steamstead|moonwell|bastion-bell|cutback|paw-academy|dusk-crossing|sable-sprint|spin-club|moonlift|northern-glass|frost-ferry|sand-volley|second-glance|tin-scout|moth-circuit|kite-drift|starlit-scribe|patchwork-port|rookery-run|highwater|frost-mixer|candlewatch|meteor-loom|haulpin|greenhouse-seven|slipvault|cave-courier|summit-grip|midnight-audit|atlas-bloom|mirror-armada|crease|letter-lagoon|brassbound|marsh-marshal|switchpin|signal-grove|rope-isles|rift-anchor|tide-rod|midway-mogul|turntable-town|obsidian-oath|shuttle-rise|orbit-nursery|firefly-abbey|northstar-dispatch|granite-bay|butterfly-bureau|polar-relay|sporefall|runway-nine|candle-courier|featherweight|vault-rat|disc-trail|lost-caption|pebble-rite|ember-bucket|whirltrack|bento-bench|kiln-creek|night-orchard|vaultline|penny-arcade|wind-cipher|solar-harpoon|reedwater|mask-parade|borderlight|sandglass-steps|rivet-yard|foam-foundry|sumstream|beacon-warden|breakpoint-billiards|sky-ranch|foxglove-keep|skyhook-express|trailblazer|rhyme-relay|opal-vault|nova-swarm|aerial-silk|last-broadcast|bannerfall)$/);
  if(release){
    if(request.method!=='GET')return new Response(null,{status:405});
    try{
      const upstream=await fetch('https://og-'+release[1]+'.tituspainework.workers.dev/source/index.html',
        {redirect:'error',signal:AbortSignal.timeout(8000)});
      if(!upstream.ok||!upstream.headers.get('Content-Type')?.startsWith('text/plain'))throw Error();
      const html=await upstream.text();
      if(html.length>1000000||!html.startsWith('<!doctype html>'))throw Error();
      return new Response(html,{headers:{'Content-Type':'text/plain;charset=utf-8','Content-Security-Policy':"default-src 'none'; sandbox",'X-Content-Type-Options':'nosniff','Cache-Control':'public, max-age=180'}});
    }catch{return new Response('Unavailable',{status:503})}
  }
  if(p.startsWith('/api/'))return player(request,env);
  if(!['HEAD','GET'].includes(request.method))return new Response(null,{status:405});
  if(p==='/community.json')return catalog(request,env);
  if(['/studio','/star-skipper'].includes(p))return Response.redirect(u.origin+p+'/',308);
  if(!/^\/[a-zA-Z0-9.\-\/]*$/.test(p)||p.includes('//'))return new Response('Not found',{status:404});
  const original=p.endsWith('/')?p+'index.html':p;
  const asset=await env.ASSETS.fetch(new Request(u.origin+original,{method:request.method}));
  const response=new Response(asset.body,asset),h=response.headers;
  h.set('X-Content-Type-Options','nosniff');
  h.set('Referrer-Policy','no-referrer');
  h.set('Permissions-Policy','camera=(), microphone=(), geolocation=(), payment=()');
  h.set('Cache-Control',p.startsWith('/assets/')?'public, max-age=86400':'no-cache');
  h.set('X-Frame-Options','DENY');
  let policy=common+"script-src 'self'; style-src 'self'; frame-src 'self'; img-src 'self' data: https://raw.githubusercontent.com";
  if(original==='/studio/preview.html'){
    h.delete('X-Frame-Options');
    policy="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; img-src data: blob:; media-src data: blob:; font-src data:; frame-ancestors 'self'; sandbox allow-scripts";
  }else if(original==='/star-skipper/index.html'){
    policy=common+"script-src "+starScript+"; worker-src 'self'; style-src 'unsafe-inline'; img-src 'self' data:";
  }
  if(original==='/studio/index.html')policy=policy.replace("connect-src 'self';","connect-src 'self' https://api.github.com;");
  h.set('Content-Security-Policy',policy);
  return response;
 }
};
