const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
const {version}=require("../package.json");
const {key}=require("../shared/release-key.json");
async function sign(){
  const pem=fs.readFileSync(process.env.HBG_UPDATE_KEY_FILE||path.join(process.env.LOCALAPPDATA,"HBG-Studio-Release","update-key.pem"));
  if(crypto.createPublicKey(pem).export({format:"pem",type:"spki"})!==key)throw Error("Sai khóa phát hành");
  const release={version};
  for(const kind of ["Setup","Portable"]){
    const name="HBG-Studio-"+kind+"-"+version+".exe";
    const file=path.join(__dirname,"../release",name);
    const hash=crypto.createHash("sha256");
    for await(const chunk of fs.createReadStream(file))hash.update(chunk);
    release[kind]={size:fs.statSync(file).size,sha256:hash.digest("hex")};
  }
  const payload=JSON.stringify(release);
  const signature=crypto.sign(null,Buffer.from(payload),pem).toString("base64");
  const target=path.join(__dirname,"../release/hbg-update.json");
  fs.writeFileSync(target+".tmp",JSON.stringify({payload,signature}));
  fs.renameSync(target+".tmp",target);
  console.log("Signed release",version);
}
sign().catch(e=>{console.error(e.message);process.exitCode=1});
