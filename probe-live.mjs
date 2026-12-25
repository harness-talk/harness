const B='https://harness.talk';
const get=async(p)=>{const t=Date.now();const r=await fetch(B+p,{redirect:'manual'});const b=await r.text();return {p,s:r.status,ms:Date.now()-t,ct:r.headers.get('content-type'),len:b.length,b}};
for (const p of ['/robots.txt','/sitemap.xml','/llms.txt','/.well-known/harness.json','/agents/tools.json','/openapi.json']) {
  const r=await get(p); console.log(`\n== ${p} ${r.s} ${r.ms}ms ${r.ct} ${r.len}b`);
  if(p==='/robots.txt') console.log(r.b);
  if(p==='/sitemap.xml'){const locs=[...r.b.matchAll(/<loc>([^<]+)/g)].map(m=>m[1]);console.log('urls',locs.length);const kinds={};for(const u of locs){const k=new URL(u).pathname.split('/').slice(0,2).join('/')||'/';kinds[k]=(kinds[k]||0)+1}console.log(kinds)}
  if(p==='/llms.txt') console.log(r.b.slice(0,1500));
}
console.log('\n== searches');
for (const q of ['love thy neighbour','what does the bible say about forgiveness','for god so loved the world','John 3:16','w','shepherd psalm','faith hope charity','favoritism']) {
  const r=await get('/api/v1/search?q='+encodeURIComponent(q)+'&limit=3');let j;try{j=JSON.parse(r.b)}catch{j=null}
  const hits=j?.results??j?.data??j?.hits??[];
  console.log(`[${r.s} ${r.ms}ms] "${q}" total=${j?.total??j?.count??'?'} keys=${j?Object.keys(j).join(','):r.b.slice(0,120)}`);
  for(const h of (Array.isArray(hits)?hits:[]).slice(0,3)) console.log('   ',h.ref??h.address??h.id, (h.text??'').slice(0,80));
}
console.log('\n== docs search');
for (const q of ['how do I get a verse','mcp','hash verify','cross references']) {
  const r=await get('/api/v1/docs/search?q='+encodeURIComponent(q));let j;try{j=JSON.parse(r.b)}catch{}
  const hits=j?.results??j?.hits??[];console.log(`[${r.s}] "${q}" ->`,(Array.isArray(hits)?hits:[]).slice(0,3).map(h=>h.url??h.path??h.title).join(' | ')||r.b.slice(0,150));
}
