import React, {useState} from "react";
import type {Asset,Project} from "../shared/types";

interface Props { autoOpen?:boolean; asset?: Pick<Asset,"path"|"name"|"kind"|"error">; start:number; duration:number; ratio?:Project["ratio"]; fill?:Project["backgroundFill"] }

export function ScenePreview(props:Props) {
  if (!props.asset || props.asset.error) return null;
  return <Player key={JSON.stringify([props.asset.path,props.start,props.duration,props.ratio,props.fill])} {...props} asset={props.asset} />;
}

function Player({autoOpen,asset,start,duration,ratio,fill}:Props & {asset:NonNullable<Props["asset"]>}) {
  const [clip,setClip] = useState<{file:string;durationMs:number}>();
  const [loading,setLoading] = useState(false);
  const [error,setError] = useState("");
  async function open() {
    setError("");
    setLoading(true);
    try {
      if (asset.kind === "image") setClip({file:asset.path,durationMs:duration});
      else {
        // A running Electron main process can outlive a renderer update.
        const result: string | {file:string; durationMs:number} = await window.studio!.scenePreview({file:asset.path,startMs:start,durationMs:duration,ratio,fill});
        if (typeof result === "string") setClip({file:result,durationMs:duration});
        else if (result?.file) setClip(result);
        else throw new Error("Ứng dụng chưa trả về file xem trước.");
      }
    } catch(e) { setError((e as Error).message.replace(/^Error invoking remote method '[^']+': Error: /,"")); }
    finally { setLoading(false); }
  }
  const started=React.useRef(false);
  React.useEffect(()=>{if(autoOpen && !started.current){started.current=true;void open();}},[autoOpen]);
  const url = clip && "hbg-media://local/"+encodeURIComponent(clip.file);
  return <div className="scene-player">
    {(!autoOpen || error) && <button type="button" className="secondary" disabled={loading} onClick={clip ? ()=>{setClip(undefined);setError("");} : open}>
      {loading ? "Đang chuẩn bị…" : clip ? "Đóng xem trước" : error ? "Thử xem lại" : "Xem đoạn"}
    </button>}
    {autoOpen && loading && <p role="status">Đang chuẩn bị video…</p>}
    {error && <p role="alert">{error}</p>}
    {clip && url && (asset.kind === "image" ? <img src={url} alt={asset.name}/> :
      <video src={url} controls autoPlay playsInline aria-label={asset.name} onError={()=>{setClip(undefined);setError("Không phát được video xem trước.");}} />)}
    {clip && clip.durationMs < duration && <p>Đoạn nguồn còn {(clip.durationMs/1000).toFixed(3)} giây. Cảnh trên timeline dài {(duration/1000).toFixed(3)} giây.</p>}
  </div>;
}
