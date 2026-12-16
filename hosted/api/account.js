const crypto = require("node:crypto");
const {adminId,origin,configured,cookie,setCookie,encode,decode,identity,storageConfigured,sessionCookie,stateCookie} = require("../lib/account");

module.exports = async function account(req,res) {
  res.setHeader("Cache-Control","no-store");
  const action = req.query.action;
  const redirect = target => {res.status(303).setHeader("Location",target);return res.end();};
  if (req.method === "POST" && action === "logout" && req.headers.origin === origin) {
    res.setHeader("Set-Cookie",setCookie(sessionCookie,"",0));
    return res.status(200).json({ok:true});
  }
  if (req.method !== "GET") return res.status(405).json({error:"Unsupported method."});
  if (!action) return res.status(200).json({account:identity(req),enabled:configured(),storage:storageConfigured()});
  if (!configured()) return res.status(503).json({error:"GitHub sign-in is awaiting configuration."});
  const callback = origin+"/api/account?action=callback";
  if (action === "login") {
    const state = crypto.randomBytes(24).toString("base64url");
    const verifier = crypto.randomBytes(32).toString("base64url");
    const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
    res.setHeader("Set-Cookie",setCookie(stateCookie,encode({state,verifier},600),600));
    const params = new URLSearchParams({client_id:process.env.JARVISX_OAUTH_ID,redirect_uri:callback,state,
      code_challenge:challenge,code_challenge_method:"S256"});
    return redirect("https://github.com/login/oauth/authorize?"+params);
  }
  if (action !== "callback") return res.status(404).json({error:"Unknown account action."});
  const previous = decode(cookie(req,stateCookie));
  res.setHeader("Set-Cookie",setCookie(stateCookie,"",0));
  if (!previous || previous.state !== req.query.state || typeof req.query.code !== "string") {
    return redirect("/?signin=failed");
  }
  try {
    const exchange = await fetch("https://github.com/login/oauth/access_token",{
      method:"POST",headers:{Accept:"application/json"},
      body:new URLSearchParams({client_id:process.env.JARVISX_OAUTH_ID,client_secret:process.env.JARVISX_OAUTH_SECRET,
        code:req.query.code,redirect_uri:callback,code_verifier:previous.verifier}),
      signal:AbortSignal.timeout(8000)
    });
    const token = (await exchange.json()).access_token;
    if (!exchange.ok || !token) throw Error();
    const profile = await fetch("https://api.github.com/user",{
      headers:{Authorization:"Bearer "+token,Accept:"application/vnd.github+json"},signal:AbortSignal.timeout(8000)
    });
    const user = await profile.json();
    if (!profile.ok || !Number.isSafeInteger(user.id) || typeof user.login !== "string") throw Error();
    if (String(user.id) !== adminId) {
      res.setHeader("Set-Cookie",[setCookie(stateCookie,"",0),setCookie(sessionCookie,"",0)]);
      return redirect("/admin.html?signin=denied");
    }
    const lifetime = 7*86400;
    res.setHeader("Set-Cookie",[setCookie(stateCookie,"",0),setCookie(sessionCookie,encode({id:String(user.id),login:user.login},lifetime),lifetime)]);
    return redirect("/admin.html");
  } catch {
    return redirect("/?signin=failed");
  }
};
