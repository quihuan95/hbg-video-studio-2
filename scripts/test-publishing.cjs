const {spawn}=require('node:child_process');
const path=require('node:path');
const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;
const child=spawn(require('electron'),[path.resolve(__dirname,'../tests/publishing-smoke.cjs')],{env,stdio:'inherit',windowsHide:true});
child.on('exit',code=>{process.exitCode=code||0;});child.on('error',()=>{process.exitCode=1;});
