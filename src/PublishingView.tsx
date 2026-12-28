import {useEffect,useRef,useState} from "react";
import {Upload,Link,RefreshCw,Film,FolderOpen,Settings2,Youtube,Music2,ArrowLeft,X} from "lucide-react";
import type {PublishingApi,PublishingState,PublishPost,PublishAccount,Platform,CreatorInfo,SendPost} from "../shared/publishing";
import {TIKTOK_COVER_SECONDS} from "../shared/publishing";

const media=(file:string)=>"hbg-media://local/"+encodeURIComponent(file);
const states={uploading:"Đang tải",processing:"Đang xử lý",published:"Hoàn tất",failed:"Thất bại",unknown:"Cần kiểm tra"};
const privacyNames:Record<string,string>={private:"Riêng tư",unlisted:"Không công khai",public:"Công khai",SELF_ONLY:"Chỉ mình tôi",PUBLIC_TO_EVERYONE:"Mọi người",MUTUAL_FOLLOW_FRIENDS:"Bạn bè",FOLLOWER_OF_CREATOR:"Người theo dõi"};

export function PublishingView(){
  const api=window.studio?.publishing;
  const [state,setState]=useState<PublishingState>(),[selected,setSelected]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false),[config,setConfig]=useState(false);
  const [key,setKey]=useState(""),[secret,setSecret]=useState("");
  const [browse,setBrowse]=useState(true);
  const channelDialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const dialog=channelDialog.current;if(!dialog)return;if(config&&!dialog.open)dialog.showModal();else if(!config&&dialog.open)dialog.close();},[config]);
  async function reload(){if(api)setState(await api.list());}
  useEffect(()=>{reload().catch(e=>setError(e.message));},[]);
  async function run(work:()=>Promise<unknown>){setBusy(true);setError("");try{await work();}catch(e){setError((e as Error).message);}finally{await reload().catch(e=>setError(e.message));setBusy(false);}}
  if(!api)return <div className="info-note">Mở bản desktop để kết nối và đăng video.</div>;
  const post=state?.posts.find(p=>p.id===selected);
  const open=(url:string)=>run(()=>api.openLink(url));
  return <div className="publishing-view">
    <div className="page-heading"><div><h1>Đăng video</h1></div><button className="secondary" onClick={()=>setConfig(true)}><Settings2 size={16}/>Quản lý kênh</button></div>
    {error&&!config&&<div role="alert" className="publishing-error">{error}</div>}
    <dialog ref={channelDialog} className="publishing-channel-dialog" aria-labelledby="channel-dialog-title" onCancel={e=>{e.preventDefault();if(!busy)setConfig(false);}} onClose={()=>{setConfig(false);setSecret("");}}>
      <div className="publishing-channel-heading"><div><h2 id="channel-dialog-title">Quản lý kênh</h2><p>Kết nối và quản lý tài khoản YouTube, TikTok.</p></div><button type="button" className="secondary" aria-label="Đóng quản lý kênh" disabled={busy} onClick={()=>setConfig(false)}><X size={20}/></button></div>
      <div className="publishing-channel-body">
      {error&&<div role="alert" className="publishing-error">{error}</div>}
      {busy&&<p role="status">Đang xử lý kết nối…</p>}
      <fieldset disabled={busy} className="publishing-config">
        {(["youtube","tiktok"] as const).map(platform=>{
          const youtube=platform==="youtube",name=youtube?"YouTube":"TikTok";
          const connected=state?.accounts.filter(a=>a.platform===platform)||[];
          const configured=!!state?.configured[platform];
          return <section className={"platform-card platform-"+platform} key={platform} aria-label={"Kết nối "+name}>
            <div className="platform-header">
              <span className="platform-icon" aria-hidden="true">{youtube?<Youtube size={26}/>:<Music2 size={26}/>}</span>
              <div><h3>{name}</h3><p>{youtube?"Video, tiêu đề và thumbnail":"Video, caption và ảnh bìa trong video"}</p></div>
              <span className={"platform-status"+(connected.length?" connected":"")}>{connected.length?`${connected.length} kênh đã kết nối`:"Chưa kết nối"}</span>
            </div>
            <div className="platform-body">
              <div className="platform-step"><span>1</span><h4>Cấu hình ứng dụng</h4><small>{configured?"Đã lưu cấu hình":"Chưa cấu hình"}</small></div>
              {youtube?<div className="publishing-actions">
                <button className="secondary" onClick={()=>run(()=>api.configure("youtube"))}>{configured?"Đổi OAuth JSON":"Chọn OAuth JSON"}</button>
                <button className="secondary" onClick={()=>open("https://console.cloud.google.com/apis/credentials")}>Mở Google Cloud</button>
              </div>:<details className="platform-credentials" open={configured?undefined:true}>
                <summary>{configured?"Thay đổi Client key / Client secret":"Nhập thông tin ứng dụng TikTok"}</summary>
                <label>Client key<input value={key} autoComplete="off" onChange={e=>setKey(e.target.value)}/></label>
                <label>Client secret<input type="password" value={secret} autoComplete="new-password" onChange={e=>setSecret(e.target.value)}/></label>
                <button className="secondary" disabled={!key.trim()||!secret.trim()} onClick={()=>run(async()=>{await api.configure("tiktok",{clientKey:key,clientSecret:secret});setSecret("");})}>Lưu cấu hình TikTok</button>
              </details>}
              <details className="platform-help"><summary>Hướng dẫn thiết lập {name}</summary>
                {youtube?<p>Bật YouTube Data API v3, cấu hình OAuth consent và tạo OAuth Client loại Desktop app. Khi còn Testing, thêm email của bạn vào Test users. Phân phối rộng cần hoàn tất yêu cầu xác minh Google.</p>:<>
                  <p>Đăng ký ứng dụng Desktop, Login Kit và Content Posting API; xin quyền user.info.basic và video.publish. Đăng ký Redirect URI:</p>
                  <code>http://127.0.0.1:43827/callback/</code>
                  <p>TikTok không chấp nhận xét duyệt công cụ chỉ đăng vào tài khoản nội bộ của bạn/đội ngũ. Cần ứng dụng có đối tượng người dùng phù hợp và đáp ứng xét duyệt.</p>
                  <button className="secondary" onClick={()=>open("https://developers.tiktok.com/docs/en/content-sharing-guidelines")}>Xem yêu cầu xét duyệt</button>
                </>}
              </details>
              {!youtube&&<p className="platform-notice">Direct Post chưa qua xét duyệt chỉ được đăng riêng tư.</p>}
              <div className="platform-step"><span>2</span><h4>Kết nối kênh</h4></div>
              <p className="platform-hint">Đăng nhập {name} trong trình duyệt và chọn kênh muốn sử dụng.</p>
              <button className="primary platform-connect" disabled={!configured} onClick={()=>run(()=>api.connect(platform))}><Link size={16}/>{connected.length?"Thêm kênh "+name:"Kết nối "+name}</button>
            </div>
            <div className="platform-accounts"><h4>Kênh {name} đã kết nối <span>{connected.length}</span></h4>
              {!connected.length?<p className="muted">Chưa có kênh. Hoàn tất kết nối để chọn kênh khi đăng.</p>:connected.map(a=><div className="publishing-account" key={a.id}><strong>{a.name}</strong><button className="secondary" onClick={()=>{if(confirm("Thu hồi quyền và ngắt kết nối "+a.name+"?"))run(()=>api.disconnect(a.id));}}>Ngắt kết nối</button></div>)}
            </div>
          </section>;
        })}
      </fieldset>
      <p className="muted platform-security">Thông tin kết nối được mã hóa bằng Windows và chỉ dùng trên máy này. App mở trình duyệt để bạn đăng nhập; không yêu cầu mật khẩu tài khoản.</p>
    </div></dialog>
    {state&&!state.accounts.length&&!config&&<div className="info-note">Chưa có kênh kết nối. Mở “Quản lý kênh” để thêm tài khoản.</div>}
    {post?<PostEditor key={post.id} post={post} accounts={state!.accounts} api={api} reload={reload} parentBusy={busy} onBack={()=>setSelected("")}/>:<section className="publishing-library" aria-label="Thư viện video">
      <div className="publishing-list-heading"><h2>Thư viện video</h2><div className="publishing-actions"><button className="primary" disabled={busy} onClick={()=>run(async()=>{await api.scanFolder(true);setBrowse(true);})}><FolderOpen size={16}/>Chọn thư mục</button>{state?.library&&<button className="secondary" disabled={busy} onClick={()=>setBrowse(!browse)}>{browse?"Dự án":"Thư mục"}</button>}<button className="secondary" title="Quét lại thư mục và làm mới" aria-label="Làm mới danh sách" disabled={busy} onClick={()=>run(()=>state?.library?api.scanFolder(false):reload())}><RefreshCw size={16}/></button></div></div>
      {busy&&<p role="status">Đang xử lý… Quét thư mục và kiểm tra video lớn có thể mất vài phút.</p>}
      {state?.library&&browse?<FolderLibrary key={state.library.root} state={state} busy={busy} open={setSelected} openFile={file=>run(async()=>{const id=await api.openVideo(file);setSelected(id);})} match={(file,id)=>run(()=>api.matchVideo(file,id))}/>:!state?<p role="status">Đang tải thư viện…</p>:!state.posts.length?<div className="publishing-card publishing-empty"><Film size={32}/><h2>Chưa có video</h2><p>Chọn thư mục video hoặc xuất draft CapCut để lưu thông tin dự án.</p></div>:<div className="publishing-video-grid">
        {state.posts.map(p=><button className="publishing-post publishing-video-card" key={p.id} disabled={busy} onClick={()=>{setSelected(p.id);setConfig(false);}}>
          <span className="publishing-card-cover">{p.thumbnail?<img src={media(p.thumbnail)} alt="" loading="lazy"/>:<Film size={40}/>}<span className="publishing-card-state">{p.attempts.length?states[p.attempts[p.attempts.length-1].state]:p.video?"Sẵn sàng chuẩn bị":"Chờ video"}</span>{p.video&&<span className="publishing-card-duration">{Math.floor(p.video.duration/60)}:{String(Math.floor(p.video.duration%60)).padStart(2,"0")}</span>}</span>
          <span className="publishing-card-info"><strong>{p.title}</strong><small>{new Date(p.createdAt).toLocaleDateString("vi-VN")} · {p.id.slice(0,8)}</small></span>
        </button>)}
      </div>}
    </section>}

  </div>;
}

function FolderLibrary({state,busy,open,openFile,match}:{state:PublishingState;busy:boolean;open:(id:string)=>void;openFile:(file:string)=>void;match:(file:string,id:string)=>void}){
  const [folder,setFolder]=useState("");const library=state.library!;
  const [matching,setMatching]=useState("");
  const entries=library.videos.map(v=>({...v,relative:v.relativePath.replace(/\\/g,"/")}));
  const prefix=folder?folder+"/":"",inside=entries.filter(v=>v.relative.startsWith(prefix));
  const directories=[...new Set(inside.map(v=>v.relative.slice(prefix.length)).filter(v=>v.includes("/")).map(v=>v.split("/")[0]))];
  const files=inside.filter(v=>!v.relative.slice(prefix.length).includes("/"));
  return <div className="export-folder-library">
    {folder&&<div className="publishing-actions"><button className="secondary" onClick={()=>setFolder(folder.split("/").slice(0,-1).join("/"))}><ArrowLeft size={16}/>Quay lại</button></div>}
    {library.errors.map(e=><p className="publishing-error" key={e}>{e}</p>)}
    <div className="publishing-video-grid">
      {directories.map(name=><button className="publishing-post publishing-video-card publishing-directory-card" key={name} onClick={()=>setFolder(prefix+name)}><span className="publishing-card-cover"><FolderOpen size={48}/></span><span className="publishing-card-info"><strong>{name}</strong><small>Thư mục</small></span></button>)}
      {files.map(v=>{const p=state.posts.find(p=>p.id===v.postId);return <article className="publishing-video-card" key={v.path}>
        <button className="folder-video-open" disabled={busy} onClick={()=>p?open(p.id):openFile(v.path)}><span className="publishing-card-cover">{p?.thumbnail?<img src={media(p.thumbnail)} alt="" loading="lazy"/>:<Film size={40}/>}</span><span className="publishing-card-info"><strong title={v.relative.slice(prefix.length)}>{v.relative.slice(prefix.length)}</strong>{p&&<small>{p.title}</small>}</span></button>
        {!p&&<button className="secondary" disabled={busy} onClick={()=>setMatching(matching===v.path?"":v.path)}>Ghép dự án đã export</button>}{!p&&matching===v.path&&<div className="publishing-card-info folder-video-match">{v.error&&<p role="status">{v.error}</p>}<label>Ghép với lần export<select autoFocus disabled={busy} value="" onChange={e=>e.target.value&&match(v.path,e.target.value)}><option value="">Chọn dự án</option>{state.posts.filter(p=>!p.video&&!p.attempts.some(a=>a.state!=="failed")).map(p=><option key={p.id} value={p.id}>{p.projectName} · {p.id.slice(0,8)} · {new Date(p.createdAt).toLocaleDateString("vi-VN")}</option>)}</select></label>{!state.posts.length&&<p>Xuất draft từ HBG Studio trước để lưu thông tin dự án.</p>}</div>}
      </article>;})}
    </div>{!inside.length&&<p>Không tìm thấy video MP4, MOV, WEBM hoặc M4V trong thư mục này.</p>}
  </div>;
}

function PostEditor({post,accounts,api,reload,parentBusy,onBack}:{post:PublishPost;accounts:PublishAccount[];api:PublishingApi;reload:()=>Promise<void>;parentBusy:boolean;onBack:()=>void}){
  const [title,setTitle]=useState(post.title),[description,setDescription]=useState(post.description),[caption,setCaption]=useState(post.caption);
  const [platform,setPlatform]=useState<Platform>("youtube"),[accountId,setAccount]=useState(""),[creator,setCreator]=useState<CreatorInfo>(),[privacy,setPrivacy]=useState("");
  const [kids,setKids]=useState(""),[synthetic,setSynthetic]=useState(false),[comment,setComment]=useState(false),[duet,setDuet]=useState(false),[stitch,setStitch]=useState(false),[ownBrand,setOwnBrand]=useState(false),[paidBrand,setPaidBrand]=useState(false),[coverMs,setCoverMs]=useState(0);
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[preview,setPreview]=useState(false),[consent,setConsent]=useState(false),[another,setAnother]=useState(false);
  const video=useRef<HTMLVideoElement>(null);
  const [prependThumbnail,setPrependThumbnail]=useState(true);
  const useThumbnail=prependThumbnail&&!!post.thumbnail;
  const locked=post.attempts.some(a=>a.state!=="failed");const disabled=busy||parentBusy;
  const available=accounts.filter(channel=>!post.attempts.some(a=>a.accountId===channel.id&&a.state!=="failed"));
  const account=accounts.find(a=>a.id===accountId);
  useEffect(()=>{
    let cancelled=false;setCreator(undefined);setPrivacy("");setComment(false);setDuet(false);setStitch(false);setPreview(false);setConsent(false);
    if(account?.platform==="tiktok")api.creator(account.id).then(data=>{if(!cancelled)setCreator(data);}).catch(e=>{if(!cancelled)setError(e.message);});
    return ()=>{cancelled=true;};
  },[accountId]);
  async function run(work:()=>Promise<unknown>){setBusy(true);setError("");try{await work();}catch(e){setError((e as Error).message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/,""));setPreview(false);}finally{await reload().catch(e=>setError(e.message));setBusy(false);}}
  const save=()=>api.edit(post.id,{title,description,caption});
  async function prepare(){
    if(!post.video)throw new Error("Chưa chọn video để đăng.");
    if(!account)throw new Error("Chưa chọn kênh đăng.");
    if(!privacy)throw new Error("Chưa chọn Quyền riêng tư ở bên dưới biểu mẫu.");
    if(platform==="youtube"&&!kids)throw new Error("Chọn nội dung có dành cho trẻ em hay không.");
    if(platform==="tiktok"&&(!creator||post.video.duration+(useThumbnail?TIKTOK_COVER_SECONDS:0)>creator.max_video_post_duration_sec))throw new Error("Chưa tải được thông tin TikTok hoặc video dài hơn giới hạn kênh (tính cả ảnh bìa đầu video).");
    if(!locked)await save();setConsent(false);setPreview(true);
  }
  async function send(){
    const input:SendPost={postId:post.id,accountId,privacy,consent:true,madeForKids:kids==="yes",synthetic,comment,duet,stitch,ownBrand,paidBrand,coverMs,prependThumbnail:platform==="tiktok"&&useThumbnail};
    if(!consent)throw new Error("Xác nhận nội dung trước khi đăng.");
    setPreview(false);await api.send(input);
  }
  useEffect(()=>{if(!busy)return;const timer=setInterval(()=>{reload().catch(()=>{});},3000);return ()=>clearInterval(timer);},[busy]);
  return <section className="publishing-card publishing-editor">
    <button className="secondary publishing-back" disabled={disabled} onClick={()=>run(async()=>{if(!locked)await save();onBack();})}><ArrowLeft size={16}/>Thư viện video</button>
    
    {error&&<p className="publishing-error" role="alert">{error}</p>}
    <div className="publishing-compose"><aside className="publishing-media">{post.video&&<><video ref={video} controls preload="none" poster={post.thumbnail?media(post.thumbnail):undefined} src={media(post.video.path)} onError={e=>{const error=e.currentTarget.error;setError(error?.code===2?"Không đọc được video để xem trước. Kiểm tra kết nối ổ đĩa và mở lại bài đăng.":"Không xem trước được video này. Hãy kiểm tra file MP4 H.264/AAC.");}}/><p className="publishing-path">{post.video.path.split(/[\\/]/).pop()} · {post.video.duration.toFixed(1)}s</p></>}{!post.video&&<div className="publishing-video-empty"><Film size={32}/><p>Thêm video đã xuất từ CapCut</p></div>}{!locked&&<button className="secondary" disabled={disabled} onClick={()=>run(()=>api.choose(post.id,"video"))}><Film size={16}/>{post.video?"Đổi video":"Chọn video"}</button>}{!locked&&<section className="publishing-options"><h3>Thumbnail</h3>{post.thumbnail?<img style={{width:"100%",maxHeight:220,objectFit:"contain"}} src={media(post.thumbnail)} alt="Ảnh bìa"/>:<p>Chưa có thumbnail. Tải ảnh lên hoặc dừng video ở khung hình muốn dùng.</p>}<div className="publishing-actions"><button className="secondary" disabled={disabled} onClick={()=>run(()=>api.choose(post.id,"thumbnail"))}>Tải ảnh lên</button><button className="secondary" disabled={disabled||!post.video} onClick={()=>run(()=>api.createThumbnail(post.id,video.current?.currentTime||0))}>Lấy khung hình hiện tại</button></div></section>}</aside><div className="publishing-form">
    <section className="publishing-summary" aria-label="Thông tin xuất bản">
      <div className="publishing-summary-title"><p>Thông tin xuất bản</p><h2>{post.projectName}</h2></div>
      <dl className="publishing-summary-meta"><div><dt>Ngày xuất</dt><dd>{new Date(post.createdAt).toLocaleDateString("vi-VN")}</dd></div><div><dt>Mã bản xuất</dt><dd>{post.id.slice(0,8)}</dd></div><div><dt>Thời lượng</dt><dd>{post.video?`${post.video.duration.toFixed(1)} giây`:"Chưa chọn"}</dd></div></dl>
      <details className="publishing-meta"><summary>Vị trí draft CapCut</summary><p className="publishing-path">{post.draftPath}</p></details>
    {!!post.attempts.length&&<section className="publishing-results" aria-label="Trạng thái đăng" aria-live="polite">
      <h3>Kênh đã đăng</h3>
      {post.attempts.map(a=><div className={"publishing-result result-"+a.state} key={a.id}>
        <div className="publishing-result-heading"><strong>{a.platform==="youtube"?"YouTube":"TikTok"} · {a.accountName}</strong><span>{states[a.state]}</span></div>
        {a.state==="uploading"&&<progress max={100} value={a.progress}/>}
        <p>{a.message||(a.state==="published"?"Video đã đăng thành công.":(a.progress+"% đã tải"))}</p>
        {a.platform==="youtube"&&a.state==="unknown"&&<button className="secondary" disabled={disabled} onClick={()=>run(()=>api.openLink("https://studio.youtube.com/channel/"+encodeURIComponent(a.accountId.slice(8))+"/videos"))}>Mở YouTube Studio</button>}
        <div className="publishing-actions">{a.state!=="published"&&a.state!=="failed"&&<button className="secondary" disabled={disabled} onClick={()=>run(()=>api.refresh(post.id,a.id))}>{a.state==="processing"?"Cập nhật trạng thái":"Kiểm tra lượt tải"}</button>}{a.url&&<button className="secondary" onClick={()=>run(()=>api.openLink(a.url!))}>Mở bài đăng</button>}</div>
      </div>)}
      {locked&&!another&&available.length>0&&<div className="publishing-summary-action"><button className="primary" disabled={disabled} onClick={()=>{setAccount("");setPlatform(available[0].platform);setAnother(true);}}><Upload size={16}/>Đăng lên kênh khác</button></div>}
    </section>}
    </section>

    {(!locked||another)&& (preview?<div className="publishing-confirm"><h3>Xác nhận đăng lên {platform==="youtube"?"YouTube":"TikTok"}</h3><p>Kênh: <strong>{creator?.creator_nickname||account?.name}</strong> · {privacyNames[privacy]||privacy}</p>
      {platform==="youtube"?<><h4>{title}</h4><p className="publishing-copy">{description}</p>{post.thumbnail&&<img src={media(post.thumbnail)} alt="Thumbnail YouTube"/>}<p>Dành cho trẻ em: {kids==="yes"?"Có":"Không"}</p></>:<><p className="publishing-copy">{caption}</p><p>Ảnh bìa: {useThumbnail?"thumbnail chèn vào 0,5 giây đầu video":"khung hình tại "+(coverMs/1000).toFixed(1)+"s"} · Bình luận {comment?"bật":"tắt"} · Duet {duet?"bật":"tắt"} · Stitch {stitch?"bật":"tắt"}</p><p>Quảng bá thương hiệu của bạn: {ownBrand?"Có":"Không"} · Hợp tác trả phí: {paidBrand?"Có":"Không"}</p></>}
      <>{platform==="tiktok"&&useThumbnail&&<div className="publishing-thumbnail"><img src={media(post.thumbnail!)} alt="Ảnh bìa sẽ xuất hiện trong 0,5 giây đầu"/><p>Video đăng dài thêm 0,5 giây. Khung xem bên trái là video gốc.</p></div>}</><p>Nội dung tổng hợp/AI cần khai báo: {synthetic?"Có":"Không"}</p>
      <label className="publishing-check"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/>Tôi xác nhận đúng video, đúng kênh, nội dung và quyền sử dụng âm nhạc. {platform==="tiktok"&&"Tôi đồng ý Music Usage Confirmation và Branded Content Policy của TikTok."}</label>
      {platform==="tiktok"&&<div className="publishing-actions"><button className="secondary" onClick={()=>api.openLink("https://www.tiktok.com/legal/page/global/music-usage-confirmation/en")}>Music Usage Confirmation</button><button className="secondary" onClick={()=>api.openLink("https://www.tiktok.com/legal/page/global/bc-policy/en")}>Branded Content Policy</button></div>}
      <div className="publishing-actions"><button className="secondary" disabled={disabled} onClick={()=>setPreview(false)}>Quay lại chỉnh sửa</button><button className="primary" disabled={disabled||!consent} onClick={()=>run(send)}><Upload size={16}/>Đăng ngay</button></div>
    </div>:<>
      <fieldset disabled={disabled}>
        <div className="publishing-fields-row">
        <label>Nền tảng<select value={platform} onChange={e=>{setPlatform(e.target.value as Platform);setAccount("");setPreview(false);}}><option value="youtube">YouTube</option><option value="tiktok">TikTok</option></select></label>
        <label>Kênh<select value={accountId} onChange={e=>setAccount(e.target.value)}><option value="">Chọn kênh đã kết nối</option>{available.filter(a=>a.platform===platform).map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label></div>
        {platform==="youtube"?<>
          <label>Tiêu đề ({title.length}/100)<input disabled={locked} maxLength={100} value={title} onChange={e=>setTitle(e.target.value)}/></label>
          <label>Mô tả<textarea disabled={locked} rows={4} maxLength={5000} value={description} onChange={e=>setDescription(e.target.value)}/></label>
          <details className="publishing-options"><summary>Ảnh bìa YouTube</summary><div className="publishing-thumbnail">{post.thumbnail?<img src={media(post.thumbnail)} alt="Thumbnail đã lưu khi export"/>:<p>Chưa có ảnh bìa từ footage; chọn ảnh nếu cần.</p>}<button className="secondary" disabled={locked} onClick={()=>run(()=>api.choose(post.id,"thumbnail"))}>Đổi ảnh bìa</button></div></details>
          <label>Video dành cho trẻ em?<select value={kids} onChange={e=>setKids(e.target.value)}><option value="">Chọn</option><option value="yes">Có, dành cho trẻ em</option><option value="no">Không dành cho trẻ em</option></select></label>
        </>:<>
          {creator&&<p>Đăng lên <strong>{creator.creator_nickname} (@{creator.creator_username})</strong> · Tối đa {creator.max_video_post_duration_sec}s</p>}
          <label>Caption TikTok ({caption.length}/2200)<textarea disabled={locked} rows={4} maxLength={2200} value={caption} onChange={e=>setCaption(e.target.value)}/></label>
          <section className="publishing-options"><h3>Ảnh bìa TikTok</h3><label className="publishing-check"><input type="checkbox" checked={prependThumbnail} onChange={e=>setPrependThumbnail(e.target.checked)}/>Chèn thumbnail vào đầu video TikTok (0,5 giây)</label>
          {prependThumbnail&&<div className="publishing-thumbnail">{post.thumbnail?<img src={media(post.thumbnail)} alt="Ảnh sẽ chèn vào đầu video TikTok"/>:<p>Chưa có thumbnail. Chọn ảnh để chèn; nếu không chọn, dùng khung hình trong video.</p>}<button className="secondary" disabled={locked} onClick={()=>run(()=>api.choose(post.id,"thumbnail"))}>{post.thumbnail?"Đổi ảnh bìa":"Chọn ảnh bìa"}</button></div>}
          <p>{useThumbnail?"Tạo bản MP4 riêng: ảnh bìa xuất hiện 0,5 giây, sau đó phát video và âm thanh gốc. File CapCut không bị sửa; YouTube vẫn dùng video gốc.":"Dùng một khung hình có sẵn trong video làm bìa."}</p></section>
          <details className="publishing-options"><summary>Ảnh bìa và tương tác</summary>{!useThumbnail&&<label>Mốc ảnh bìa trong video (giây)<input type="number" min={0} max={post.video?.duration||0} step={0.1} value={coverMs/1000} onChange={e=>{const ms=Math.max(0,Math.round(Number(e.target.value)*1000));setCoverMs(ms);if(video.current)video.current.currentTime=ms/1000;}}/></label>}
          <div className="publishing-checks">{([["Bình luận",comment,setComment,creator?.comment_disabled],["Duet",duet,setDuet,creator?.duet_disabled],["Stitch",stitch,setStitch,creator?.stitch_disabled]] as const).map(([label,value,set,restricted])=><label className="publishing-check" key={label}><input type="checkbox" checked={value} disabled={!creator||restricted} onChange={e=>set(e.target.checked)}/>{label}{restricted?" (tài khoản đã tắt)":""}</label>)}</div>
          </details><label className="publishing-check"><input type="checkbox" checked={ownBrand} onChange={e=>setOwnBrand(e.target.checked)}/>Quảng bá thương hiệu của bạn</label><label className="publishing-check"><input type="checkbox" checked={paidBrand} onChange={e=>setPaidBrand(e.target.checked)}/>Hợp tác trả phí với thương hiệu khác</label>
        </>}
        <label>Quyền riêng tư<select value={privacy} onChange={e=>setPrivacy(e.target.value)}><option value="">Chọn quyền riêng tư</option>{(platform==="youtube"?["private","unlisted","public"]:creator?.privacy_level_options||[]).map(p=><option key={p} value={p}>{privacyNames[p]||p}</option>)}</select></label>
        <label className="publishing-check"><input type="checkbox" checked={synthetic} onChange={e=>setSynthetic(e.target.checked)}/>Nội dung tổng hợp hoặc chỉnh sửa bằng AI cần khai báo trên nền tảng</label>
        <div className="publishing-actions"><button className="primary" disabled={!post.video||!accountId} onClick={()=>run(prepare)}>Tiếp tục</button></div>
      </fieldset>
    </>)}
    {busy&&<p role="status">Đang xử lý… Giữ ứng dụng mở đến khi hoàn tất.</p>}

    </div></div>
  </section>;
}
