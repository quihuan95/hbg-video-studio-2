const {execFileSync}=require('node:child_process');
const fs=require('node:fs');const os=require('node:os');const path=require('node:path');const assert=require('node:assert/strict');const {createHash}=require('node:crypto');
const {renderTikTokCover}=require('../dist-electron/electron/tiktok-cover');
const ff=require.resolve('@ffmpeg-installer/win32-x64/ffmpeg.exe'),fp=require.resolve('@ffprobe-installer/win32-x64/ffprobe.exe');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hbg-cover-test-'));
const run=args=>execFileSync(ff,args,{stdio:['ignore','pipe','pipe']});
const probe=async file=>JSON.parse(execFileSync(fp,['-v','error','-show_streams','-show_format','-of','json',file]));
(async()=>{
 const image=path.join(dir,'red.png');run(['-v','error','-f','lavfi','-i','color=red:s=360x640','-frames:v','1',image]);
 for(const audio of [false,true]){
  const source=path.join(dir,`source-${audio}.mp4`),out=path.join(dir,`output-${audio}.mp4`);
  run(['-v','error','-f','lavfi','-i','color=blue:s=360x640:r=30',...(audio?['-f','lavfi','-i','sine=frequency=440:sample_rate=48000']:[]),'-t','2','-c:v','libx264','-pix_fmt','yuv420p',...(audio?['-c:a','aac']:[]),source]);
  const bytes=fs.readFileSync(source),hash=createHash('sha256').update(bytes).digest('hex'),st=fs.statSync(source);
  const video={path:source,size:st.size,mtimeMs:st.mtimeMs,duration:2,width:360,height:640,hash,fps:30,codec:'h264'};
  const result=await renderTikTokCover(video,image,out,probe,async args=>run(args));
  assert.ok(Math.abs(result.duration-2.5)<0.1);assert.equal(result.path,out);assert.deepEqual(fs.readFileSync(source),bytes);
  const info=await probe(out);assert.equal(info.streams.some(s=>s.codec_type==='audio'),audio);
  const pixel=t=>run(['-v','error','-ss',String(t),'-i',out,'-frames:v','1','-vf','scale=1:1','-f','rawvideo','-pix_fmt','rgb24','pipe:1']);
  assert.ok(pixel(0.1)[0]>200,'cover is red');assert.ok(pixel(0.8)[2]>200,'main video remains blue');
  if(audio){const pcm=run(['-v','error','-i',out,'-vn','-ac','1','-ar','48000','-f','s16le','pipe:1']);const peak=(start,end)=>{let m=0;for(let i=start*48000;i<end*48000;i++)m=Math.max(m,Math.abs(pcm.readInt16LE(Math.floor(i)*2)));return m;};assert.ok(peak(0.1,0.35)<50,'intro silent');assert.ok(peak(0.7,1)>1000,'source audio follows intro');}
 }
 console.log('TikTok cover: audio/no-audio, first frame, timing and original preservation passed.');
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(dir,{recursive:true,force:true}));
