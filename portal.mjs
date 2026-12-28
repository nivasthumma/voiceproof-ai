import {readFileSync} from 'node:fs';
import {isIP} from 'node:net';
const assets=new Map([
  ['/demo',['portal.html','text/html']],['/',['portal.html','text/html']],['/shared/view',['portal.html','text/html']],
  ['/shared/challenge.mjs',['challenge.mjs','text/javascript']],['/shared/client',['portal.mjs','text/javascript']],['/shared/metrics.mjs',['metrics.mjs','text/javascript']],['/shared/style',['style.css','text/css']],['/shared/practice',['practice.wav','audio/wav']]
]);
// Only trust the last X-Forwarded-For entry, which the adjacent proxy writes. Earlier entries are client-supplied.
function clientAddress(req,trustProxy){
  const forwarded=trustProxy?String(req.headers['x-forwarded-for']||'').split(',').at(-1).trim():'';
  return isIP(forwarded)?forwarded:req.socket.remoteAddress;
}
export function publicHandler(service,{trustProxy=false}={}){
  const limits=new Map();
  return async function portal(req,res){
    // Apps often add tracking text to shared links.
    const path=req.url.split('?')[0],reading=['GET','HEAD'].includes(req.method);
    const send=(code,data,type='application/json')=>{res.writeHead(code,{'Content-Type':type});res.end(type==='application/json'?JSON.stringify(data):data);};
    res.setHeader('Cache-Control','no-store');res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Permissions-Policy','microphone=(), camera=()');
    res.setHeader('Content-Security-Policy',"default-src 'self'; media-src 'self' blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    try{
      const asset=assets.get(path);
      if(reading&&asset)return send(200,readFileSync(new URL('./public/'+asset[0],import.meta.url)),asset[1]);
      if(reading&&path==='/health')return send(200,{ok:true});
      if(req.method!=='POST'||!['/shared/open','/shared/audio','/shared/answer','/shared/challenges','/shared/challenge-audio','/shared/challenge-answer'].includes(req.url))return send(404,{error:'Page unavailable.'});
      if(req.headers['content-type']!=='application/json'||!URL.canParse(req.headers.origin||'')||new URL(req.headers.origin).host!==req.headers.host)return send(403,{error:'Open the review link directly.'});
      const now=Date.now(),ip=clientAddress(req,trustProxy);
      if(limits.size>1000)for(const [key,r] of limits)if(r.until<=now)limits.delete(key);
      let r=limits.get(ip);if(!r||r.until<=now){r={n:0,until:now+60000};limits.set(ip,r);}
      if(++r.n>120)return send(429,{error:'Please try again in a minute.'});
      const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>2048)return send(413,{error:'Answer too long.'});chunks.push(chunk);}
      let body;try{body=JSON.parse(Buffer.concat(chunks));}catch{return send(400,{error:'Invalid request.'});}
      if(body&&req.url==='/shared/challenges')return send(200,service().challenges());
      if(body&&req.url==='/shared/challenge-audio')return Number.isInteger(body.index)?send(200,service().challengeAudio(body.id,body.index),'audio/wav'):send(400,{error:'Invalid recording.'});
      if(body&&req.url==='/shared/challenge-answer')return send(200,service().challengeAnswer(body.id,body.value));
      if(!body||typeof body.token!=='string')return send(400,{error:'Invalid invitation.'});
      if(req.url==='/shared/open')return send(200,service().read(body.token));
      if(req.url==='/shared/audio'){
        if(!Number.isInteger(body.index)||body.index<0||body.index>9)return send(400,{error:'Invalid recording.'});
        return send(200,service().audio(body.token,body.index),'audio/wav');
      }
      return send(200,service().answer(body.token,body));
    }catch(e){if(!res.headersSent)send(e.status||500,{error:e.status?'Link unavailable or already used.':'Service unavailable.'});}
  };
}
