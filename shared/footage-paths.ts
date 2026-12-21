export interface PathScan {
  id:string;
  files:string[];
  sources:{input:string;resolved?:string;count:number;warning?:string}[];
}

export function parseProjectSources(input: string) {
  const links = new Set<string>();
  const withoutLinks = input.replace(/https:\/\/[^\s<>"“”]+/gi, raw => {
    const link = raw.replace(/[),.;!?]+$/u, "");
    links.add(link);
    return raw.slice(link.length);
  });
  return {...parseFootageMessage(withoutLinks), links:[...links]};
}

// A quoted path can be embedded in a sentence. An unquoted folder with spaces
// runs to the end of its line, as in Windows Explorer's Copy as path.
export function parseFootageMessage(message:string){
  const paths=new Map<string,string>();
  const text=message.split(/\r?\n/).map(line=>{
    const cleaned=line.replace(/["“]([A-Za-z]:[\\/][^"”\r\n]*)["”]|(?<![\p{L}\d])[A-Za-z]:[\\/][^"“”\r\n]*?(?=\s+[A-Za-z]:[\\/]|["“]|$)/gu,(raw,quoted)=>{
      const value=String(quoted??raw).trim().replace(/\//g,"\\").replace(/\\+$/,"");
      if(value.length>2)paths.set(value.toLowerCase(),value);
      return "";
    }).trim().replace(/^[\s\\,;•–—-]+$/u,"");
    return cleaned;
  }).join("\n").replace(/\n{3,}/g,"\n\n").trim();
  return {paths:[...paths.values()],text};
}
