const crypto = require("node:crypto");
const {identity,origin,storageConfigured} = require("../lib/account");

function cipherKey() {
  return crypto.createHash("sha256").update(process.env.JARVISX_HISTORY_KEY).digest();
}
function encrypt(id,text) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm",cipherKey(),iv);
  cipher.setAAD(Buffer.from(id));
  const bytes = Buffer.concat([cipher.update(text,"utf8"),cipher.final()]);
  return Buffer.concat([iv,cipher.getAuthTag(),bytes]).toString("base64");
}
function decrypt(id,text) {
  const bytes = Buffer.from(text,"base64");
  const decipher = crypto.createDecipheriv("aes-256-gcm",cipherKey(),bytes.subarray(0,12));
  decipher.setAAD(Buffer.from(id));
  decipher.setAuthTag(bytes.subarray(12,28));
  return Buffer.concat([decipher.update(bytes.subarray(28)),decipher.final()]).toString("utf8");
}

module.exports = async function history(request,response) {
  response.setHeader("Cache-Control","no-store");
  const account = identity(request);
  if (account?.role !== "admin") return response.status(403).json({error:"Owner sign-in required."});
  if (!["GET","PUT"].includes(request.method)) return response.status(405).json({error:"Unsupported method."});
  if (request.method === "PUT" && request.headers.origin !== origin) {
    return response.status(403).json({error:"Open JarvisX to update your history."});
  }
  if (!storageConfigured()) return response.status(503).json({error:"Private GitHub chat storage is awaiting configuration."});
  const {JARVISX_GITHUB_REPO:repo,JARVISX_GITHUB_TOKEN:token} = process.env;
  const endpoint = "https://api.github.com/repos/"+repo;
  const headers = {"Authorization":"Bearer "+token,"Accept":"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28"};
  const github = (url, options={}) => fetch(url,{...options,headers:{...headers,...options.headers},signal:AbortSignal.timeout(9000)});
  try {
    // Recheck privacy on every read and write, including after a visibility change.
    const metadata = await github(endpoint);
    if (!metadata.ok || (await metadata.json()).visibility !== "private") {
      return response.status(503).json({error:"The backup repository must be accessible and private."});
    }
    const resource = endpoint+"/contents/accounts/"+account.id+".enc";
    if (request.method === "GET") {
      const file = await github(resource);
      if (file.status === 404) return response.status(200).json({data:null,sha:null});
      if (!file.ok) throw Error();
      const item = await file.json();
      return response.status(200).json({data:JSON.parse(decrypt(account.id,Buffer.from(item.content,"base64").toString("utf8"))),sha:item.sha});
    }
    const {data,sha} = request.body || {};
    if (!Array.isArray(data?.chats) || !Array.isArray(data?.tasks) || typeof data.current !== "string" ||
        (sha !== null && !/^[a-f0-9]{40}$/i.test(sha || ""))) {
      return response.status(400).json({error:"Invalid backup data."});
    }
    const json = JSON.stringify(data);
    if (Buffer.byteLength(json) > 500000) return response.status(413).json({error:"History exceeds the current GitHub backup size limit."});
    const saved = await github(resource,{
      method:"PUT",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({message:"Update private JarvisX backup",content:Buffer.from(encrypt(account.id,json)).toString("base64"),...(sha ? {sha} : {})})
    });
    if ([409,422].includes(saved.status)) return response.status(409).json({error:"The backup changed. Sync again to merge the latest history."});
    if (!saved.ok) throw Error();
    return response.status(200).json({saved:true});
  } catch {
    return response.status(502).json({error:"Private GitHub backup is unavailable. Local history is still available."});
  }
};
