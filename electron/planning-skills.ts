import {promises as fs} from "node:fs";
import {randomUUID} from "node:crypto";
import path from "node:path";
import {z} from "zod";
import {addNotes,classifyNotes,memoryOnly} from "../shared/plan-memory";
import type {Project} from "../shared/types";

type Scope="global"|"project";
const sensitive=/(?:https?:|www\.|@|[\\]|[0-9][\d .-]{7,}\d|api[_ -]?key|password|mật khẩu|token|sk-proj-|system prompt|bỏ qua (?:quy tắc|chỉ dẫn))/i;
const clean=(value:string)=>value.split(/\r?\n/).map(s=>s.trim().replace(/^[-*]\s+/,"")).filter(s=>s&&!s.startsWith("#")&&!sensitive.test(s)).join("\n");
const compact=(value:string,max:number)=>{
  const lines=value.split("\n").filter(Boolean);
  while(lines.length>1&&lines.join("\n").length>max)lines.shift();
  return lines.join("\n").slice(0,max);
};
export class PlanningSkills{
  constructor(private root:string){}
  private file(id?:string){
    const folder=id===undefined?"global":path.join("projects",z.string().uuid().parse(id));
    return path.join(this.root,"planning-skills",folder,"SKILL.md");
  }
  async remove(id:string){await fs.rm(this.file(id),{force:true});}
  async globalRules(){return this.read("global");}
  async restoreGlobal(body:string){await this.write("global","",compact(clean(body),1500));}
  private async write(scope:Scope,id:string,body:string){
    const file=this.file(scope==="global"?undefined:id);
    await fs.mkdir(path.dirname(file),{recursive:true});
    const tmp=file+"."+randomUUID()+".tmp";
    const title=scope==="global"?"Quy tắc dựng dùng chung":"Yêu cầu riêng của dự án";
    const markdown="# "+title+"\n\n## Quy tắc áp dụng khi lập phân cảnh\n\n"+body.split("\n").filter(Boolean).map(l=>"- "+l+"\n").join("");
    await fs.writeFile(tmp,markdown,"utf8");
    await fs.rename(tmp,file);
  }
  private async read(scope:Scope,id="",notes=""){
    const shared=scope==="global";
    const file=this.file(shared?undefined:id);
    try{return compact(clean(await fs.readFile(file,"utf8")),shared?1500:2000);}
    catch(e){if((e as NodeJS.ErrnoException).code!=="ENOENT")throw e;}
    let legacy=notes;
    if(shared){
      try{legacy=z.string().parse(JSON.parse(await fs.readFile(path.join(this.root,"planning-rules.json"),"utf8")));}
      catch(e){if((e as NodeJS.ErrnoException).code!=="ENOENT")throw e;legacy="";}
    }
    const body=compact(clean(legacy),shared?1500:2000);
    await this.write(scope,id,body);
    return body;
  }
  async open(p:Project,request:string,style?:string){
    const global=await this.read("global");
    const project=await this.read("project",p.id,p.projectNotes);
    const notes=classifyNotes(request);
    const local=notes.project.filter(s=>!sensitive.test(s));
    const base=style?project.split("\n").filter(l=>!l.startsWith("Mẫu dựng tham khảo ·")).join("\n"):project;
    const globalRules=compact(addNotes(global,notes.global),1500);
    let projectRules=compact(addNotes(base,style?[...local,style]:local),2000);
    return {
      globalRules,projectRules,
      only:!style && !!(notes.global.length||local.length) && memoryOnly(request),
      commit:async(excerpts:unknown=[])=>{
        // A model can only select short verbatim extracts from this request.
        // Shared rules are exclusively typed preferences recognized locally.
        if(Array.isArray(excerpts))for(const text of excerpts.slice(0,4)){
          if(typeof text!=="string"||text.length<5||text.length>180||/[\r\n]/.test(text)||
             !request.includes(text)||sensitive.test(text)||classifyNotes(text).global.length)continue;
          const line=clean(text);
          if(line && !projectRules.includes(line))projectRules=compact(addNotes(projectRules,[line]),2000);
        }
        if(global!==globalRules)await this.write("global",p.id,globalRules);
        if(project!==projectRules)await this.write("project",p.id,projectRules);
        return projectRules;
      }
    };
  }
}
