const crypto = require("node:crypto");

const origin = "https://jarvisx.vercel.app";
const adminId = "85834102";
const sessionCookie = "__Host-jarvisx";
const stateCookie = "__Host-jarvisx-oauth";

function configured() {
  return Boolean(process.env.JARVISX_OAUTH_ID && process.env.JARVISX_OAUTH_SECRET &&
    process.env.JARVISX_SESSION_SECRET?.length >= 32);
}
function cookie(req,name) {
  return (req.headers.cookie || "").split(/;\s*/).find(part=>part.startsWith(name+"="))?.slice(name.length+1);
}
function setCookie(name,value,maxAge) {
  return name+"="+value+"; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age="+maxAge;
}
function signature(payload) {
  return crypto.createHmac("sha256",process.env.JARVISX_SESSION_SECRET).update(payload).digest("base64url");
}
function encode(value,maxAge) {
  const payload = Buffer.from(JSON.stringify({...value,expires:Date.now()+maxAge*1000})).toString("base64url");
  return payload+"."+signature(payload);
}
function decode(value) {
  if (!configured() || !value) return null;
  const [payload,tag,extra] = value.split(".");
  if (!payload || !tag || extra !== undefined) return null;
  const expected = Buffer.from(signature(payload));
  const actual = Buffer.from(tag);
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual,expected)) return null;
  try {
    const decoded = JSON.parse(Buffer.from(payload,"base64url").toString());
    return decoded.expires > Date.now() ? decoded : null;
  } catch { return null; }
}
function identity(req) {
  const session = decode(cookie(req,sessionCookie));
  if (!session || !/^\d{1,20}$/.test(session.id) || typeof session.login !== "string") return null;
  return {id:session.id,login:session.login,role:session.id === adminId ? "admin" : "user"};
}
function storageConfigured() {
  return Boolean(/^[\w-]+\/[\w.-]+$/.test(process.env.JARVISX_GITHUB_REPO || "") &&
    process.env.JARVISX_GITHUB_REPO.toLowerCase() !== "prakasravichandran/jarvis" &&
    process.env.JARVISX_GITHUB_TOKEN && process.env.JARVISX_HISTORY_KEY?.length >= 32);
}
module.exports = {origin,configured,cookie,setCookie,encode,decode,identity,storageConfigured,sessionCookie,stateCookie};
