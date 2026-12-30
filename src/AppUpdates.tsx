import React,{useEffect,useState} from "react";
import type {StudioApi,UpdateState} from "../shared/types";
import {Download,FolderOpen,RefreshCw} from "lucide-react";

let initialCheck:Promise<UpdateState>|undefined;
export function AppUpdates({startup=false,checkDrive,advanced=false}:{startup?:boolean;checkDrive?:()=>Promise<void>;advanced?:boolean}){
  const [checked,setChecked]=useState("");
  const [hidden,setHidden]=useState(false);
  const [state,setState]=useState<UpdateState>();
  const [pending,setPending]=useState("");
  const [error,setError]=useState("");
  async function run(action:Parameters<StudioApi["updateApp"]>[0]){
    if(!window.studio?.updateApp)return;
    if(action==="install"&&!window.confirm("Cập nhật lên "+state?.available+"? Hãy lưu dự án và cài đặt trước. Bản cài đặt sẽ đóng ứng dụng sau khi xác minh file."))return;
    setError("");setChecked("");setPending(action);
    try{
      const [app,drive]=await Promise.allSettled([
        window.studio.updateApp(action,state?.available),
        action==="check"&&!startup?checkDrive?.():undefined,
      ]);
      if(app.status==="rejected")throw app.reason;
      if(drive.status==="rejected")throw drive.reason;
      const result=app.value;
      setState(result);
      if(action==="check")setChecked(new Date().toLocaleTimeString("vi-VN"));
      if(action==="clear")setState(await window.studio.updateApp("check"));
    }catch(e){setError((e as Error).message.replace(/^Error invoking remote method '[^']+': Error: /,""));}
    finally{setPending("");}
  }
  useEffect(()=>{
    if(!startup){void run("status");return;}
    if(!window.studio?.updateApp)return;
    let active=true;
    initialCheck??=window.studio.updateApp("check");
    initialCheck.then(result=>{if(active&&result.available)setState(result);}).catch(()=>{ /* Offline startup is allowed. */ });
    return ()=>{active=false;};
  },[]);
  if(startup&&(hidden||!state))return null;
  if(!state&&!error)return null;
  return <section className="config-transfer">
    <strong>{startup&&state?.available?"Đã có HBG Shorts Studio "+state.available:"Cập nhật ứng dụng · "+state?.current} {state?.kind==="Portable"?" · Portable":""}</strong>
    {(startup||advanced||state?.folder)&&<p className="muted">{state?.folder?"Nguồn cập nhật · "+state.folder:"GitHub Releases"}</p>}
    {!startup&&checkDrive&&<small>Kiểm tra phiên bản và nhận cấu hình mới từ Drive.</small>}
    <div className="brief-tools">
      {!startup&&<>
        <button type="button" disabled={!!pending} className="primary" onClick={()=>run("check")}><RefreshCw size={16}/>{pending==="check"?"Đang kiểm tra…":"Kiểm tra cập nhật"}</button>
        {advanced&&<button type="button" disabled={!!pending} className="secondary" onClick={()=>run("choose")}><FolderOpen size={16}/>{state?.folder?"Đổi thư mục":"Chọn thư mục NAS"}</button>}
        {advanced&&state?.folder&&<button type="button" disabled={!!pending} className="secondary" onClick={()=>run("clear")}>Dùng GitHub Releases</button>}
      </>}
      {startup&&<button type="button" disabled={!!pending} className="secondary" onClick={()=>setHidden(true)}>Để sau</button>}
      {!pending&&!error&&state?.available&&<button type="button" className="primary" onClick={()=>run("install")}><Download size={16}/>{state.kind==="Portable"?"Tải bản Portable":"Tải và cài"} {state.available} · {Math.ceil(state.size!/1048576)} MB</button>}
    </div>
    {error?<p role="alert">{error}</p>:<p role="status">{checked&&("Đã kiểm tra lúc "+checked+" · ")}{checked&&state?.available&&("Có phiên bản mới "+state.available)}{pending?(pending==="install"?"Đang tải và xác minh…":"Đang kiểm tra…"):state?.notice}</p>}
  </section>;
}
