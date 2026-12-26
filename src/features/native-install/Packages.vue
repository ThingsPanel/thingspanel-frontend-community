<script setup lang="ts">
import {ref,onMounted,computed} from 'vue'
import {NButton,NTag,NAlert,NModal,NSpin} from 'naive-ui'
import { resolvedPart } from './verify-market.mjs'
import {localStg} from '@/utils/storage'
type Part={kind:'protocol'|'device'|'dashboard';name:string;version:string;sha256:string;filename:string;size:number;downloaded:boolean;installed:boolean}
type Bundle={id:string;name:string;model:string;resources:Part[];status:string;dashboard_id?:string}
const items=ref<Bundle[]>([]),busy=ref(false),error=ref(''),confirm=ref<Bundle>(),notice=ref('')
const labels={protocol:'协议',device:'设备模板',dashboard:'看板模板'}
const emit=defineEmits<{open:[string]}>()
function args(id:string){
 const gatewayId=import.meta.env.VITE_RESOURCE_GATEWAY_ID?.trim()
 if(!gatewayId)throw Error('请先配置资源服务网关。')
 return {gateway_id:gatewayId,template_id:id}
}
async function request(path:string,body?:object){
 const token=String(localStg.get('token')||'')
 if(!token)throw Error('请先登录。')
 const r=await fetch('/api/edge/v1/'+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json','x-token':token,Authorization:'Bearer '+token},body:body?JSON.stringify(body):undefined,cache:'no-store'})
 if(!r.ok)throw Error((await r.json().catch(()=>null))?.message||'读取资源失败，请检查账号权限及服务状态。')
 return r
}
async function load(){
 const catalog=await (await request('catalog')).json()
 items.value=await Promise.all(catalog.items.map(async (m:Bundle)=>{
  const s=await(await request('status?'+new URLSearchParams(args(m.id)))).json()
  const resources=s.resources??m.resources
  if(!Array.isArray(resources)||resources.length!==3||!Object.keys(labels).every(k=>resources.some(p=>p.kind===k)))throw Error('资源包不完整，暂时无法安装。')
  return {...m,status:s.status,resources,dashboard_id:s.dashboard_id}
 }))
}
async function run(fn:()=>Promise<void>){
 if(busy.value)return
 busy.value=true;notice.value=error.value=''
 try{await fn()}catch(e){error.value=(e as Error).message}finally{busy.value=false}
}
function installed(m:Bundle){return m.status==='ready'||m.status==='installed'}
async function download(m:Bundle,p:Part){
 p=await resolvedPart(request,args,m,p)
 const r=await request('file?'+new URLSearchParams({...args(m.id),kind:p.kind}))
 const bytes=await r.arrayBuffer()
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('')
 if(digest!==p.sha256||bytes.byteLength!==p.size)throw Error('文件大小或校验值与清单不符，已停止保存。')
 const link=document.createElement('a')
 link.href=URL.createObjectURL(new Blob([bytes],{type:'application/json'}))
 link.download=p.filename||[m.id,p.kind,p.version].join('-')+'.json'
 link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000)
 notice.value='已校验 '+labels[p.kind]+'，请在浏览器下载记录中查看。'
 await load()
}
async function install(){
 const m=confirm.value
 if(!m)return
 confirm.value=undefined
 await request('install',args(m.id));await load()
 notice.value='已提交安装，请核对配套资源状态。'
}
onMounted(()=>run(load))
</script>
<template>
<div class="summary"><div><h2>配套资源</h2><p>按仪表型号下载协议、设备模板和看板模板。首次下载会把三份文件备齐到本机服务，点击对应行可单独保存。安装前需要确认。</p></div><NButton :loading="busy" @click="run(load)">刷新</NButton></div>
<NAlert v-if="error" type="warning">{{error}}</NAlert>
<NAlert v-if="notice" type="success">{{notice}}</NAlert>
<NSpin v-if="busy&&!items.length"/>
<div class="packages">
<article v-for="m in items" :key="m.id">
<div class="header"><h3>{{m.name||m.model}}</h3><NTag :type="installed(m)?'success':'default'">{{installed(m)?'已安装':m.status==='downloaded'?'已备齐':'未下载'}}</NTag></div>
<small>{{m.model}}</small>
<div v-for="p in m.resources" :key="p.kind" class="part">
 <div><b>{{labels[p.kind]}}</b> {{p.name}}<br><small>v{{p.version}} · {{p.size>0?p.size+' 字节':'下载后显示大小'}}</small></div>
 <NButton :disabled="busy" size="small" :aria-label="'下载'+labels[p.kind]" @click="run(()=>download(m,p))">下载</NButton>
</div>
<div class="actions">
<NButton v-if="!installed(m)" type="primary" :disabled="busy||m.status!=='downloaded'" @click="confirm=m">安装三项资源</NButton>
<NButton v-if="installed(m)&&m.dashboard_id" type="primary" @click="emit('open',m.dashboard_id)">前往可视化</NButton>
<span v-else-if="installed(m)">已安装，等待看板绑定</span>
</div>
</article>
</div>
<NModal :show="!!confirm" preset="dialog" title="确认安装三项资源" positive-text="确认安装" negative-text="取消" @positive-click="run(install)" @negative-click="confirm=undefined" @close="confirm=undefined" :mask-closable="false">
<p>将为 {{confirm?.model}} 安装以下配套资源，并创建本租户的物模型、设备模板、设备和可视化看板。</p>
<ul><li v-for="p in confirm?.resources" :key="p.kind">{{labels[p.kind]}} · {{p.name}} v{{p.version}}</li></ul>
</NModal>
</template>
<style scoped>
.summary,.header,.part,.actions{display:flex;align-items:center;justify-content:space-between;gap:12px}
.summary{margin:10px 0 18px}
.packages{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr));gap:18px;margin-top:16px}
article{border:1px solid #93a3b94f;border-radius:12px;padding:22px;background:linear-gradient(170deg,#2080f00a,transparent 35%)}
h2,h3{font-size:18px;font-weight:600;margin-bottom:6px}
.part{padding:15px 0;border-bottom:1px solid #93a3b937;overflow-wrap:anywhere}
small{opacity:.72;font-size:13px}
.actions{margin-top:18px;justify-content:flex-end}p{line-height:1.7}li{margin:8px 0}
</style>
