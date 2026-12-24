// Node is already required by the CLI. Use it for JSON and atomic rename across BSD and GNU systems.
export function installScript(origin: string) {
  return `#!/bin/sh
set -eu
umask 077
case "$(uname -s)" in Darwin|Linux) ;; *) echo '需要 macOS 或 Linux' >&2; exit 1 ;; esac
case "$(uname -m)" in arm64|aarch64|x86_64|amd64) ;; *) echo '需要 arm64 或 x64' >&2; exit 1 ;; esac
if ! command -v node >/dev/null || ! node -e 'process.exit(Number(process.versions.node.split(".")[0])>=24?0:1)'; then
  echo '请从 https://nodejs.org/ 安装 Node.js 24 或更高版本，再重新运行安装命令。' >&2
  exit 1
fi
node --input-type=module - '${origin}' "$@" <<'FASRUN_INSTALL'
import { execFileSync as run, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { homedir } from 'node:os'
const [origin,...args] = process.argv.slice(2)
let prefix=join(homedir(),'.fasrun'), dry=false, upgrade=false
while(args.length){
 const flag=args.shift()
 if(flag==='--prefix' && args[0] && !args[0].startsWith('-')) prefix=resolve(args.shift())
 else if(flag==='--dry-run')dry=true
 else if(flag==='--upgrade')upgrade=true
 else throw Error('用法  sh install.sh [--prefix DIR] [--dry-run] [--upgrade]')
}
function secure(value){
 const url=new URL(value)
 if(url.username||url.password||!(url.protocol==='https:' || (url.protocol==='http:' && ['localhost','127.0.0.1','[::1]'].includes(url.hostname))))throw Error('请使用 HTTPS 控制平面或本机回环地址')
 return url
}
async function get(url){
 const res=await fetch(secure(url),{redirect:'error',signal:AbortSignal.timeout(120000)})
 if(!res.ok)throw Error('下载失败 HTTP '+res.status)
 return res
}
const {channels}=await (await get(origin+'/api/environment/v1/cli/manifest')).json()
const {tarball,npm}=channels
console.log(upgrade?'升级':'安装',prefix,tarball?tarball.filename+' SHA-256 '+tarball.sha256:npm.package)
if(dry)process.exit(0)
const bin=join(prefix,'bin'),cli=join(prefix,'cli')
const config=join(homedir(),'.fasrun/node/node-config.json')
const current=join(cli,'bin/run.js')
if(upgrade && tarball && existsSync(config) && existsSync(current) &&
   spawnSync(process.execPath,[current,'node','upgrade','--help'],{stdio:'ignore'}).status===0){
 run(process.execPath,[join(cli,'bin/run.js'),'node','upgrade','--control-plane',origin,'--prefix',prefix,'--confirm'],{stdio:'inherit'})
 process.exit(0)
}
mkdirSync(bin,{recursive:true})
const stage=mkdtempSync(join(prefix,'.release-'))
let committed=false
try{
 let dest
 if(tarball){
  const file=join(stage,'cli.tgz')
  if(new URL(tarball.url).origin!==origin)throw Error('安装包地址与控制平面不一致')
  writeFileSync(file,new Uint8Array(await (await get(tarball.url)).arrayBuffer()))
  let digest
  try{digest=run('shasum',['-a','256',file],{encoding:'utf8'})}
  catch(e){if(e.code!=='ENOENT')throw e; digest=run('sha256sum',[file],{encoding:'utf8'})}
  if(digest.slice(0,64)!==tarball.sha256 || tarball.sha256.length!==64)throw Error('SHA-256 校验失败')
  run('tar',['-xzf',file,'-C',stage])
  rmSync(file)
  dest=join(stage,'package')
  if(JSON.parse(readFileSync(join(dest,'package.json'),'utf8')).version!==tarball.version)throw Error('安装包版本不匹配')
 }else{
  secure(npm.registry)
  if(!/^(?:@[a-z0-9._-]+[/])?[a-z0-9][a-z0-9._-]*$/i.test(npm.package))throw Error('npm package invalid')
  run('npm',['install','--ignore-scripts','--no-fund','--no-audit','--prefix',stage,'--registry',npm.registry,npm.package],{stdio:'inherit'})
  dest=join(stage,'node_modules',npm.package)
 }
 run(process.execPath,[join(dest,'bin/run.js'),'node','join','--help'])
 function link(name,target){
  const tmp=join(stage,'link')
  symlinkSync(target,tmp)
  renameSync(tmp,name)
 }
 link(cli,dest)
 committed=true
 for(const name of ['fasrun','fas'])link(join(bin,name),join(cli,'bin/run.js'))
 console.log('安装完成。请将以下目录加入 PATH',bin)
 console.log('export PATH="'+bin.replace(/["$\\\\\x60]/g,c=>'\\\\'+c)+':$PATH"')
 if(upgrade&&existsSync(config))console.log('请运行 fasrun node service restart')
}finally{if(!committed)rmSync(stage,{recursive:true,force:true})}
FASRUN_INSTALL
`;
}
