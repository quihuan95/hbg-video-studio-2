import {test} from "node:test";
import assert from "node:assert/strict";
import {tiktokChunks,validateSend,sendSchema,type PublishPost,type PublishAccount,type SendPost,type CreatorInfo} from "../shared/publishing";
const account:PublishAccount={id:"tiktok:1",name:"Channel",platform:"tiktok"};
const post:PublishPost={id:"abcbbe4d-9a11-4569-aec3-9ef82dba580e",projectId:"project",projectName:"First export",createdAt:"",draftPath:"",title:"Title",description:"Description",caption:"Caption",attempts:[],video:{path:"file.mp4",size:100,mtimeMs:0,duration:60,width:1080,height:1920,hash:"fixture",fps:30,codec:"h264"}};
const input:SendPost={postId:post.id,accountId:account.id,privacy:"SELF_ONLY",consent:true,madeForKids:false,synthetic:false,comment:false,duet:false,stitch:false,ownBrand:false,paidBrand:false,coverMs:0};
const creator:CreatorInfo={creator_nickname:"Channel",creator_username:"channel",privacy_level_options:["SELF_ONLY"],max_video_post_duration_sec:60,comment_disabled:true,duet_disabled:true,stitch_disabled:true};
test("TikTok chunk ranges cover the entire video, with no tiny trailing chunk",()=>{
  for(const size of [1,4*1024*1024,32*1024*1024,64*1024*1024+123,4_000_000_000]){
    const {ranges,chunk,count}=tiktokChunks(size);assert.equal(ranges.length,count);assert.equal(ranges[0].start,0);assert.equal(ranges.at(-1)!.end,size-1);
    ranges.forEach((r,i)=>{if(i)assert.equal(r.start,ranges[i-1].end+1);if(i<count-1)assert.equal(r.end-r.start+1,chunk);assert.ok(r.end-r.start+1<=64*1024*1024);});
  }
  assert.throws(()=>tiktokChunks(4_000_000_001));assert.throws(()=>tiktokChunks(0));
});
test("posting requires an explicit consent and current creator privacy, duration and cover bounds",()=>{
  assert.throws(()=>sendSchema.parse({...input,consent:false}));
  assert.doesNotThrow(()=>validateSend(post,account,input,creator));
  assert.throws(()=>validateSend(post,account,{...input,privacy:"PUBLIC_TO_EVERYONE"},creator),/riêng tư/);
  assert.throws(()=>validateSend(post,account,input,{...creator,max_video_post_duration_sec:59}),/dài/);
  assert.throws(()=>validateSend(post,account,{...input,coverMs:60000},creator),/bìa/);
  assert.throws(()=>validateSend(post,account,{...input,paidBrand:true},creator),/trả phí/);
  assert.throws(()=>validateSend({...post,video:{...post.video!,fps:120}},account,input,creator),/fps/);
});
test("unknown, processing and completed attempts block duplicates but a confirmed failure can retry",()=>{
  for(const state of ["unknown","uploading","processing","published"] as const){
    const withAttempt={...post,attempts:[{id:"x",accountId:account.id,platform:account.platform,accountName:account.name,createdAt:"",state,progress:0}]};
    assert.throws(()=>validateSend(withAttempt,account,input,creator),/trùng/);
    assert.doesNotThrow(()=>validateSend({...withAttempt,attempts:[{...withAttempt.attempts[0],state:"failed"}]},account,input,creator));
  }
});
