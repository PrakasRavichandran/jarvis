const { timingSafeEqual, createHash } = require("node:crypto");

function equal(left,right) {
  const hash = value => createHash("sha256").update(value).digest();
  return timingSafeEqual(hash(left),hash(right));
}

module.exports = async function history(request,response) {
  response.setHeader("Cache-Control","no-store");
  const {JARVISX_GITHUB_REPO:repo,JARVISX_GITHUB_TOKEN:token,JARVISX_SYNC_KEY:key} = process.env;
  if (!/^[\w-]+\/[\w.-]+$/.test(repo || "") || !token || !key || key.length < 24) {
    return response.status(503).json({error:"Private GitHub backup is not configured. Chats and reminders are saved on this device."});
  }
  if (!["GET","PUT"].includes(request.method)) return response.status(405).json({error:"Unsupported method."});
  if (!equal(request.headers.authorization || "","Bearer "+key)) {
    return response.status(401).json({error:"The backup passphrase is incorrect."});
  }
  const endpoint = "https://api.github.com/repos/"+repo;
  const headers = {"Authorization":"Bearer "+token,"Accept":"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28"};
  const github = (url, options={}) => fetch(url,{...options,headers:{...headers,...options.headers},signal:AbortSignal.timeout(9000)});
  try {
    // Recheck privacy on every read and write, including after a visibility change.
    const metadata = await github(endpoint);
    if (!metadata.ok || (await metadata.json()).visibility !== "private") {
      return response.status(503).json({error:"The backup repository must be accessible and private."});
    }
    const resource = endpoint+"/contents/jarvisx-history.json";
    if (request.method === "GET") {
      const file = await github(resource);
      if (file.status === 404) return response.status(200).json({data:null,sha:null});
      if (!file.ok) throw Error();
      const item = await file.json();
      return response.status(200).json({data:JSON.parse(Buffer.from(item.content,"base64").toString("utf8")),sha:item.sha});
    }
    const {data,sha} = request.body || {};
    if (!Array.isArray(data?.chats) || !Array.isArray(data?.tasks) || typeof data.current !== "string" ||
        (sha !== null && !/^[a-f0-9]{40}$/i.test(sha || ""))) {
      return response.status(400).json({error:"Invalid backup data."});
    }
    const json = JSON.stringify(data);
    if (Buffer.byteLength(json) > 750000) return response.status(413).json({error:"History exceeds the current GitHub backup size limit."});
    const saved = await github(resource,{
      method:"PUT",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({message:"Update private JarvisX backup",content:Buffer.from(json).toString("base64"),...(sha ? {sha} : {})})
    });
    if ([409,422].includes(saved.status)) return response.status(409).json({error:"The backup changed. Sync again to merge the latest history."});
    if (!saved.ok) throw Error();
    return response.status(200).json({saved:true});
  } catch {
    return response.status(502).json({error:"Private GitHub backup is unavailable. Local history is still available."});
  }
};
