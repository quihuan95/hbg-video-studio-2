import { promises as fs, constants } from "node:fs";
import path from "node:path";

export function configuredRoot(text:string) {
  const value=text.replace(/^\uFEFF/,"").match(/^[ \t]*currentCustomDraftPath[ \t]*=[ \t]*(.*)$/im)?.[1].trim();
  if(!value) return "";
  return value.replace(/^"|"$/g,"").replace(/\\\\/g,"\\")
    .replace(/\\x([0-9a-f]{4})/gi,(_,hex)=>String.fromCharCode(parseInt(hex,16)));
}

export async function validRoot(folder:string):Promise<boolean>{
  if (!path.isAbsolute(folder)) return false;
  try {
    if (!(await fs.stat(folder)).isDirectory()) return false;
    await fs.access(folder,constants.W_OK | constants.R_OK);
    const index=path.join(folder,"root_meta_info.json");
    try {
      const meta=JSON.parse(await fs.readFile(index,"utf8"));
      if(!Array.isArray(meta?.all_draft_store))return false;
      await fs.access(index,constants.W_OK);
      return true;
    } catch(e) {
      if((e as NodeJS.ErrnoException).code!=="ENOENT") return false;
    }
    // A newly initialised CapCut library can be empty.
    return path.basename(folder).toLowerCase()==="com.lveditor.draft" && (await fs.readdir(folder)).length===0;
  } catch {return false;}
}

export async function detectRoot(userData:string, remembered="") {
  const config=await fs.readFile(path.join(userData,"Config","globalSetting"),"utf8").catch(()=>"");
  const custom=configuredRoot(config);
  const standard=path.join(userData,"Projects","com.lveditor.draft");
  // Never silently export to an abandoned default library when a custom drive is offline.
  for(const folder of [custom,remembered,...(custom?[]:[standard])]){
    if(folder && await validRoot(folder)) return path.resolve(folder);
  }
}
