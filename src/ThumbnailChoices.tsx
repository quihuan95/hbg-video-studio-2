import React,{useEffect,useState} from "react";
import type {Project} from "../shared/types";
import type {CoverScene} from "../shared/thumbnail-scenes";
import type {SceneChoices} from "./thumbnail-chat";

export function ThumbnailChoices({project,choices,choose}:{
  project:Project;choices:SceneChoices;choose:(frame:CoverScene)=>void;
}){
  const [limit,setLimit]=useState(4);
  const [images,setImages]=useState<Record<number,string>>({});
  const frames=choices.frames;
  useEffect(()=>{
    let active=true;
    async function preview(){
      for(const [i,frame] of frames.slice(0,limit).entries()){
        if(!active)return;
        if(images[i]!==undefined)continue;
        const {file,seconds}=frame;
        const image=await window.studio!.thumbnailBackground(project,undefined,{file,seconds}).catch(()=>"");
        if(active)setImages(prev=>({...prev,[i]:image}));
      }
    }
    void preview();
    return ()=>{active=false;};
  },[frames,limit,project]);
  return <div className="thumb-choices">
    {frames.slice(0,limit).map((frame,i)=><button type="button" key={i} onClick={()=>choose(frame)} title={frame.name}>
      {images[i]?<img src={"hbg-media://local/"+encodeURIComponent(images[i])} alt=""/>:
        <span>{images[i]===undefined?"Đang tải…":"Xem cảnh"}</span>}
      <strong>{frame.scene?"Cảnh "+frame.scene+(frame.angle>1?" · Góc "+frame.angle:""):frame.name}</strong>
      <small>{frame.description}</small>
    </button>)}
    {frames.length>limit&&<button type="button" onClick={()=>setLimit(n=>n+4)}>Xem thêm</button>}
  </div>;
}
