const CORS = {"Access-Control-Allow-Origin":"*","Access-Control-Allow-Methods":"GET,POST,OPTIONS","Access-Control-Allow-Headers":"Content-Type,X-Verify-Signature"};
const json = (data,status=200) => new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8",...CORS}});
const hex = bytes => [...new Uint8Array(bytes)].map(v=>v.toString(16).padStart(2,"0")).join("");
async function sha256(value){return hex(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value)));}
async function hmac(secret,value){
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  return hex(await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(value)));
}
function randomHex(bytes=16){const a=new Uint8Array(bytes);crypto.getRandomValues(a);return [...a].map(v=>v.toString(16).padStart(2,"0")).join("").toUpperCase();}
function safeEqual(a,b){if(typeof a!=="string"||typeof b!=="string"||a.length!==b.length)return false;let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);return diff===0;}
export default {
 async fetch(request,env){
  if(request.method==="OPTIONS")return new Response(null,{headers:CORS});
  const url=new URL(request.url),path=url.pathname;
  if(path==="/api/health")return json({ok:true,service:"ANHDEPZAI getkey",durationDays:7});
  if(path==="/api/start"&&request.method==="GET"){
    if(!env.VERIFY_URL)return json({error:"Chủ website chưa cấu hình VERIFY_URL."},503);
    const flowId=randomHex(24),expires=Date.now()+15*60*1000;
    await env.KEYS.put("flow:"+flowId,JSON.stringify({createdAt:Date.now(),expiresAt:expires,verified:false,claimed:false}),{expirationTtl:900});
    const target=new URL(env.VERIFY_URL);
    target.searchParams.set("flow",flowId);
    target.searchParams.set("return",url.origin+"/");
    return json({flowId,verifyUrl:target.toString()});
  }
  // Webhook provider: POST JSON {flowId, verified:true, timestamp}
  // X-Verify-Signature must be HMAC-SHA256(VERIFY_SECRET, exact raw request body).
  if(path==="/api/provider-callback"&&request.method==="POST"){
    if(!env.VERIFY_SECRET)return json({error:"VERIFY_SECRET chưa được cấu hình."},503);
    const raw=await request.text(),signature=request.headers.get("X-Verify-Signature")||"";
    const expected=await hmac(env.VERIFY_SECRET,raw);
    if(!safeEqual(signature.toLowerCase(),expected))return json({error:"Chữ ký xác thực không hợp lệ."},401);
    let body;try{body=JSON.parse(raw)}catch{return json({error:"JSON không hợp lệ."},400)}
    if(body.verified!==true||typeof body.flowId!=="string"||!Number.isFinite(Number(body.timestamp))||Math.abs(Date.now()-Number(body.timestamp))>5*60*1000)
      return json({error:"Dữ liệu xác thực không hợp lệ hoặc đã quá hạn."},400);
    const key="flow:"+body.flowId,flow=await env.KEYS.get(key,"json");
    if(!flow||flow.expiresAt<Date.now()||flow.claimed)return json({error:"Phiên không tồn tại, đã hết hạn hoặc đã sử dụng."},400);
    flow.verified=true;flow.verifiedAt=Date.now();
    await env.KEYS.put(key,JSON.stringify(flow),{expirationTtl:Math.max(60,Math.ceil((flow.expiresAt-Date.now())/1000))});
    return json({ok:true});
  }
  if(path==="/api/claim"&&request.method==="POST"){
    let body;try{body=await request.json()}catch{return json({error:"Yêu cầu không hợp lệ."},400)}
    if(typeof body.flowId!=="string"||!/^[A-F0-9]{48}$/.test(body.flowId))return json({error:"Mã phiên không hợp lệ."},400);
    const flowKey="flow:"+body.flowId,flow=await env.KEYS.get(flowKey,"json");
    if(!flow||flow.expiresAt<Date.now())return json({error:"Phiên xác thực không tồn tại hoặc đã hết hạn."},401);
    if(!flow.verified)return json({error:"Bạn chưa hoàn thành xác thực link."},403);
    if(flow.claimed)return json({error:"Phiên này đã nhận KEY."},409);
    // Mark claimed before issuing key to prevent duplicate claims.
    flow.claimed=true;await env.KEYS.put(flowKey,JSON.stringify(flow),{expirationTtl:Math.max(60,Math.ceil((flow.expiresAt-Date.now())/1000))});
    const key="ADZ-VIP-"+randomHex(16),expiresAt=Date.now()+7*24*60*60*1000;
    await env.KEYS.put("key:"+await sha256(key),JSON.stringify({expiresAt,revoked:false,createdAt:Date.now()}),{expirationTtl:604800});
    return json({key,expiresAt});
  }
  if(path==="/api/check"&&request.method==="POST"){
    let body;try{body=await request.json()}catch{return json({error:"Yêu cầu không hợp lệ."},400)}
    if(typeof body.key!=="string"||body.key.length>100)return json({error:"KEY không hợp lệ."},400);
    const record=await env.KEYS.get("key:"+await sha256(body.key),"json");
    return json({valid:!!record&&!record.revoked&&record.expiresAt>Date.now(),expiresAt:record?.expiresAt||null});
  }
  return json({error:"Not found"},404);
 }
};