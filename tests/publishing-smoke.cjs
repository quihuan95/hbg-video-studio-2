// Offline provider simulation. Never sends requests to a real social account.
const {app,safeStorage,dialog,BrowserWindow,shell,ipcMain}=require('electron');
const fs=require('node:fs/promises');
const path=require('node:path');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const root=path.resolve(__dirname,'..');
app.on('window-all-closed',()=>{});
const work=path.join(root,'.local','publishing-tests',randomUUID());
app.setPath('userData',path.join(work,'user-data'));
const {Publishing}=require('../dist-electron/electron/publishing');
const {createProject}=require('../dist-electron/shared/types');
const {PublishingAuth,responseJson}=require('../dist-electron/electron/publishing-auth');
let recovery;
let phase='youtube',calls=[],interrupted=false;
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
global.fetch=async(url,options={})=>{
  url=String(url);calls.push({url,options});
  if(url==='https://oauth2.googleapis.com/token')return json({access_token:'fixture-access',refresh_token:'fixture-refresh',expires_in:3600,scope:'https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly'});
  if(url==='https://open.tiktokapis.com/v2/oauth/token/')return json({access_token:'fixture-access',refresh_token:'fixture-refresh',expires_in:3600,scope:'user.info.basic,video.publish'});
  if(url.includes('/channels?'))return json({items:[{id:'fixture',snippet:{title:'Fixture youtube'},contentDetails:{relatedPlaylists:{uploads:'uploads'}}}]});
  if(url.includes('/playlistItems?'))return json({items:phase==='recover'?[{contentDetails:{videoId:'recovered'}}]:[]});
  if(url.includes('/videos?part=snippet,fileDetails'))return json({items:[{id:'recovered',snippet:{channelId:'fixture',title:recovery.title,publishedAt:recovery.attempts[0].createdAt},fileDetails:{fileSize:String(recovery.video.size)}}]});
  if(url.includes('/user/info/'))return json({data:{user:{open_id:'fixture',display_name:'Fixture tiktok'}},error:{code:'ok'}});
  if(url.includes('/videos?uploadType=resumable'))return new Response(null,{status:200,headers:{location:'https://www.googleapis.com/upload/session-fixture'}});
  if(url.includes('/upload/session-fixture')){
    assert.equal(options.redirect,'manual');
    if(phase==='partial'&&options.headers['Content-Range'].startsWith('bytes 0-'))return new Response(null,{status:308,headers:{range:'bytes=0-999'}});
    if(phase==='expired')return new Response(null,{status:410});
    if(phase==='interrupt'&&!interrupted){interrupted=true;throw new Error('simulated lost response');}
    if(options.headers['Content-Range'].startsWith('bytes */'))return json({id:'youtube_fixture'});
    return json({id:'youtube_fixture'});
  }
  if(url.includes('/videos?part=status'))return json({items:[{status:{uploadStatus:'processed'},processingDetails:{processingStatus:'succeeded'}}]});
  if(url.includes('/thumbnails/set'))return json({items:[{}]});
  if(url.includes('/creator_info/query/'))return json({data:{creator_nickname:'Fixture TikTok',creator_username:'fixture',privacy_level_options:['SELF_ONLY'],max_video_post_duration_sec:120,comment_disabled:true,duet_disabled:true,stitch_disabled:true},error:{code:'ok'}});
  if(url.endsWith('/video/init/'))return json({data:{publish_id:'tt-fixture',upload_url:'https://upload.tiktokapis.com/fixture'},error:{code:'ok'}});
  if(url==='https://upload.tiktokapis.com/fixture')return new Response(null,{status:201});
  if(url.includes('/status/fetch/'))return json({data:{status:'PUBLISH_COMPLETE',publicaly_available_post_id:['12345']},error:{code:'ok'}});
  throw new Error('Unexpected request: '+new URL(url).hostname);
};
app.whenReady().then(async()=>{
  await assert.rejects(responseJson(json({error:'invalid_request',error_description:'Invalid client_secret: confidential-fixture'}),'Đổi mã cấp quyền'),e=>e.message.includes('Client secret')&&!e.message.includes('confidential-fixture'));
  await fs.mkdir(work,{recursive:true});
  const video=path.join(work,'capcut-final.mp4'),cover=path.join(work,'cover.jpg');
  await fs.writeFile(video,Buffer.alloc(12345,1));await fs.writeFile(cover,Buffer.from('fixture cover'));
  const config={clientKey:'fixture',clientSecret:'fixture-only'};
  const dir=path.join(work,'publishing');await fs.mkdir(dir);
  const accounts=['youtube','tiktok'].map(platform=>({id:platform+':fixture',platform,name:'Fixture '+platform,config,access:'fixture-access',refresh:'fixture-refresh',expires:Date.now()+3600000}));
  await fs.writeFile(path.join(dir,'accounts.bin'),safeStorage.encryptString(JSON.stringify({configs:{youtube:config,tiktok:config},accounts})));
  const probe=async()=>({format:{duration:'60'},streams:[{codec_type:'video',width:1080,height:1920,codec_name:'h264',avg_frame_rate:'30/1'}]});
  let store=new Publishing(dir,p=>p,probe);
  // Folder scans retain hierarchy, preserve snapshots, reject ambiguous files and persist manual matches.
  const folderStore=new Publishing(path.join(work,'folder-publishing'),p=>p,probe);
  const fp=createProject();fp.title='Folder project';fp.postTitle='Folder title';fp.postDescription='Saved description';
  await folderStore.capture(fp,'unique-draft',cover);
  const folderPost=(await folderStore.list()).posts[0];
  const folderRoot=path.join(work,'exports'),nested=path.join(folderRoot,'2026','December');await fs.mkdir(nested,{recursive:true});
  const matchedFile=path.join(nested,folderPost.id.slice(0,8)+'.mp4');await fs.copyFile(video,matchedFile);
  const unmatchedFile=path.join(folderRoot,'unknown.mp4');await fs.copyFile(video,unmatchedFile);
  dialog.showOpenDialog=async()=>({canceled:false,filePaths:[folderRoot]});
  await folderStore.scanFolder(true);let folderState=await folderStore.list();
  assert.equal(folderState.library.videos.length,2);assert.equal(folderState.library.videos.find(v=>v.path===matchedFile).postId,folderPost.id);
  assert.equal(folderState.library.videos.find(v=>v.path===matchedFile).relativePath,path.join('2026','December',path.basename(matchedFile)));
  assert.equal(folderState.posts[0].description,'Saved description');assert.ok(folderState.posts[0].thumbnail);assert.equal((await fs.stat(matchedFile)).size,12345);
  await assert.rejects(folderStore.matchVideo(unmatchedFile,folderPost.id),/video khác/);
  await folderStore.capture(fp,'another-draft',cover);const manual=(await folderStore.list()).posts[0];
  await folderStore.matchVideo(unmatchedFile,manual.id);await folderStore.scanFolder(false);
  folderState=await new Publishing(path.join(work,'folder-publishing'),p=>p,probe).list();assert.equal(folderState.library.videos.find(v=>v.path===unmatchedFile).postId,manual.id);
  await folderStore.capture(fp,'ambiguous',cover);const ambiguous=(await folderStore.list()).posts[0];
  const standalone=path.join(folderRoot,'standalone-final.mp4');await fs.copyFile(video,standalone);await folderStore.scanFolder(false);
  const standaloneId=await folderStore.openVideo(standalone);assert.equal(await folderStore.openVideo(standalone),standaloneId);
  const standalonePost=(await folderStore.list()).posts.find(p=>p.id===standaloneId);assert.equal(standalonePost.title,'standalone-final');assert.equal(standalonePost.video.path,standalone);
  await assert.rejects(folderStore.openVideo(path.join(work,'outside.mp4')),/thư viện/);
  await fs.copyFile(video,path.join(folderRoot,ambiguous.id.slice(0,8)+'.mp4'));await fs.copyFile(video,path.join(nested,ambiguous.id.slice(0,8)+'.mp4'));
  await folderStore.scanFolder(false);folderState=await folderStore.list();assert.equal(folderState.posts.find(p=>p.id===ambiguous.id).video,undefined);assert.equal(folderState.library.videos.filter(v=>v.error?.includes('Nhiều video')).length,2);
  const p=createProject();p.title='Original';p.postTitle='Snapshot title';p.postDescription='Snapshot description';
  await store.capture(p,'draft-one',cover);p.postTitle='Changed project';await store.capture(p,'draft-two',cover);
  let state=await store.list();assert.equal(state.posts.length,2);assert.notEqual(state.posts[0].id,state.posts[1].id);assert.equal(state.posts[1].title,'Snapshot title');
  assert.ok(!JSON.stringify(state).includes('fixture-access'));assert.ok(!JSON.stringify(state).includes('fixture-refresh'));
  dialog.showOpenDialog=async()=>({canceled:false,filePaths:[video]});
  const id=state.posts[1].id;await store.choose(id,'video');
  const input={postId:id,accountId:'youtube:fixture',privacy:'private',consent:true,madeForKids:false,synthetic:false,comment:false,duet:false,stitch:false,ownBrand:false,paidBrand:false,coverMs:0};
  phase='partial';await store.send(input);state=await store.list();let item=state.posts.find(p=>p.id===id),a=item.attempts[0];
  assert.ok(calls.some(c=>c.options.headers?.['Content-Range']==='bytes 1000-12344/12345'));
  assert.equal(a.state,'processing');assert.equal(a.remoteId,'youtube_fixture');assert.equal(a.thumbnailState,'pending');assert.ok(!calls.some(c=>c.url.includes('/thumbnails/set')));
  await assert.rejects(store.send(input),/trùng/);await assert.rejects(store.edit(id,{title:'Changed',description:'',caption:''}),/phiên bản/);
  await store.refresh(id,a.id);item=(await store.list()).posts.find(p=>p.id===id);assert.equal(item.attempts[0].state,'published');assert.equal(item.attempts[0].thumbnailState,'applied');
  await store.send({...input,accountId:'tiktok:fixture',privacy:'SELF_ONLY',comment:true,duet:true,stitch:true});
  const init=calls.find(c=>c.url.endsWith('/video/init/'));const payload=JSON.parse(init.options.body);assert.equal(payload.post_info.disable_comment,true);assert.equal(payload.post_info.disable_duet,true);assert.equal(payload.post_info.disable_stitch,true);
  item=(await store.list()).posts.find(p=>p.id===id);await store.refresh(id,item.attempts[1].id);assert.equal((await store.list()).posts.find(p=>p.id===id).attempts[1].state,'published');
  const second=state.posts[0].id;await store.choose(second,'video');await assert.rejects(store.send({...input,postId:second}),/bài đăng khác/);
  await fs.writeFile(video,Buffer.alloc(12346,2));await assert.rejects(store.send({...input,postId:second}),/thay đổi/);
  await store.choose(second,'video');phase='interrupt';await assert.rejects(store.send({...input,postId:second}),/phản hồi/);
  store=new Publishing(dir,p=>p,probe);item=(await store.list()).posts.find(p=>p.id===second);assert.equal(item.attempts[0].state,'unknown');assert.ok(!('session' in item.attempts[0]));
  const before=calls.filter(c=>c.url.includes('/videos?uploadType=resumable')).length;
  phase='expired';await store.refresh(second,item.attempts[0].id);
  recovery=(await store.list()).posts.find(p=>p.id===second);
  assert.equal(recovery.attempts[0].state,'unknown');
  phase='recover';await store.refresh(second,item.attempts[0].id);
  const recovered=(await store.list()).posts.find(p=>p.id===second).attempts[0];
  assert.equal(recovered.remoteId,'recovered');assert.equal(recovered.state,'published');
  assert.equal(calls.filter(c=>c.url.includes('/videos?uploadType=resumable')).length,before);
  phase='youtube';
  // Verify the production React menu mounts, without live IPC or connected accounts.
  const win=new BrowserWindow({show:false,webPreferences:{contextIsolation:true,nodeIntegration:false}});
  await win.loadFile(path.join(root,'dist','index.html'));
  const result=await win.webContents.executeJavaScript(`new Promise(resolve=>{setTimeout(()=>{const button=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Đăng video'); if(!button)return resolve(false);button.click();setTimeout(()=>resolve(document.body.textContent.includes('Mở bản desktop để kết nối và đăng video.')),100);},200);})`);
  assert.equal(result,true);win.destroy();
  // OAuth callbacks use the real loopback listener; all provider responses are mocked.
  const authDir=path.join(work,'auth-flow');const auth=new PublishingAuth(authDir);await auth.load();
  const realOpen=shell.openExternal;
  let authorization;
  shell.openExternal=async raw=>{
    authorization=new URL(raw);
    const redirect=new URL(authorization.searchParams.get('redirect_uri'));
    const get=uri=>new Promise((resolve,reject)=>{require('node:http').get(uri,res=>{res.resume();res.on('end',()=>resolve(res.statusCode));}).on('error',reject);});
    redirect.search=new URLSearchParams({state:'wrong-state',code:'wrong-code'}).toString();assert.equal(await get(redirect),400);
    redirect.search=new URLSearchParams({state:authorization.searchParams.get('state'),code:'fixture-code'}).toString();assert.equal(await get(redirect),200);
  };
  for(const platform of ['youtube','tiktok']){
    await auth.configure(platform,config);await auth.connect(platform);
    const token=calls.filter(c=>c.url.endsWith('/token')||c.url.endsWith('/token/')).at(-1),form=token.options.body;
    assert.equal(form.get('code'),'fixture-code');
    assert.equal(token.options.headers['Content-Type'],'application/x-www-form-urlencoded');
    const expected=require('node:crypto').createHash('sha256').update(form.get('code_verifier')).digest(platform==='youtube'?'base64url':'hex');
    assert.equal(expected,authorization.searchParams.get('code_challenge'));
  }
  shell.openExternal=realOpen;assert.equal(auth.publicState().accounts.length,2);
  // Mount the complete publishing screen with an isolated preload and fixture IPC.
  ipcMain.handle('publishing-test:list',()=>store.list());
  const preload=path.join(work,'ui-preload.cjs');
  await fs.writeFile(preload,`const {contextBridge,ipcRenderer}=require('electron');contextBridge.exposeInMainWorld('studio',{
    brandDefaults:async()=>({}),sceneCatalog:async()=>({rows:[],groups:[]}),load:async()=>[],settings:async()=>({}),onProgress:()=>()=>{},
    publishing:{list:()=>ipcRenderer.invoke('publishing-test:list')}
  });`);
  const ui=new BrowserWindow({show:false,width:1540,height:980,webPreferences:{contextIsolation:true,nodeIntegration:false,preload,offscreen:true,backgroundThrottling:false}});
  await ui.loadFile(path.join(root,'dist','index.html'));
  await ui.webContents.executeJavaScript(`new Promise(resolve=>setTimeout(()=>{[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Đăng video').click();setTimeout(()=>{document.querySelector('.publishing-post')?.click();setTimeout(resolve,200);},200);},200))`);
  // Sent posts show their result first; opening another channel retains captured content.
  await ui.webContents.executeJavaScript(`new Promise(resolve=>{[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Đăng lên kênh khác')?.click();setTimeout(resolve,100);})`);
  assert.equal(await ui.webContents.executeJavaScript(`!!document.querySelector('.publishing-editor') && !!document.querySelector('option[value="tiktok:fixture"]') && !document.querySelector('option[value="youtube:fixture"]')`),true);
  assert.equal(await ui.webContents.executeJavaScript(`document.querySelector('.publishing-library')===null`),true);
  await new Promise(resolve=>setTimeout(resolve,500));
  await fs.writeFile(path.join(work,'publishing-ui.png'),(await ui.webContents.capturePage()).toPNG());
  await ui.webContents.executeJavaScript(`new Promise(resolve=>{document.querySelector('.publishing-back').click();setTimeout(resolve,150);})`);
  assert.equal(await ui.webContents.executeJavaScript(`!!document.querySelector('.publishing-video-grid') && !document.querySelector('.publishing-editor')`),true);
  ui.destroy();console.log('UI screenshot: '+path.join(work,'publishing-ui.png'));
  console.log('Publishing offline integration passed: export snapshots, account isolation, duplicates, changed files, interrupted upload, delayed thumbnail, TikTok settings, OAuth state/PKCE and production React screen.');app.exit(0);
}).catch(e=>{console.error(e);app.exit(1);});
setTimeout(()=>{console.error('Publishing integration timed out');app.exit(1);},60000).unref();
