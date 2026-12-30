import "@fontsource/be-vietnam-pro/900.css";
import {headlineLayout,type Thumbnail} from "../shared/thumbnail";

const font=(size:number)=>"900 "+size+'px "Be Vietnam Pro", "Noto Sans", Arial, sans-serif';
function paint(canvas:HTMLCanvasElement,image:HTMLImageElement,headline:string,style?:Thumbnail["style"]){
  const ctx=canvas.getContext("2d")!;
  const layout=headlineLayout(headline,(line,n)=>{ctx.font=font(n);return ctx.measureText(line).width;});
  const {lines}=layout;
  const size=Math.min(layout.size,Math.round(100*(style?.scale??1)));
  ctx.drawImage(image,0,0,1080,1920);
  const shade=ctx.createLinearGradient(0,430,0,1400);
  shade.addColorStop(0,"#08183800");shade.addColorStop(.36,"#071736b8");
  shade.addColorStop(.72,"#071736bf");shade.addColorStop(1,"#08183800");
  ctx.fillStyle=shade;ctx.fillRect(0,430,1080,970);
  const safe=ctx.createRadialGradient(0,240,20,0,240,480);
  safe.addColorStop(0,"#0b1a4254");safe.addColorStop(1,"#0b1a4200");
  ctx.fillStyle=safe;ctx.fillRect(0,0,480,720);
  ctx.textAlign="center";ctx.textBaseline="middle";
  ctx.shadowColor="#0009";ctx.shadowBlur=16;ctx.shadowOffsetY=5;
  const gap=size*1.38;
  lines.forEach((line,i)=>{
    ctx.fillStyle=style?.color??(i===0?"#FFD34D":"#FFFFFF");
    ctx.font=font(i===0?size*1.1:size);
    ctx.fillText(line,540,907+(i-(lines.length-1)/2)*gap);
  });
  ctx.shadowBlur=0;ctx.shadowOffsetY=0;
}
async function png(canvas:HTMLCanvasElement){
  const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error("Không tạo được PNG.")),"image/png"));
  return new Uint8Array(await blob.arrayBuffer());
}
export async function renderThumbnail(id:string,background:string,headline:string,style?:Thumbnail["style"],logo?:string){
  const api=window.studio!;
  const image=new Image();
  image.src=await api.thumbnailData(id,background);
  await Promise.all([image.decode(),document.fonts.load(font(100),headline.normalize("NFC"))]);
  const canvas=document.createElement("canvas");
  canvas.width=1080;canvas.height=1920;
  paint(canvas,image,headline,style);
  if(logo){
    const frame=new Image();
    frame.src=await api.thumbnailLogo(logo);
    await frame.decode();
    const ctx=canvas.getContext("2d")!;
    // Only transparent portrait frames can cover the entire canvas.
    const sample=document.createElement("canvas");
    sample.width=sample.height=32;
    const check=sample.getContext("2d")!;
    check.drawImage(frame,0,0,32,32);
    const transparent=check.getImageData(0,0,32,32).data.some((value,i)=>i%4===3&&value<128);
    if(transparent&&Math.abs(frame.width/frame.height-9/16)<.01){
      ctx.drawImage(frame,0,0,1080,1920);
    }else{
      const scale=Math.min(324/frame.width,384/frame.height);
      ctx.drawImage(frame,24,192,frame.width*scale,frame.height*scale);
    }
  }
  return api.saveThumbnail(id,await png(canvas));
}
