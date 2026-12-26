<script setup lang="ts">
import {computed,defineAsyncComponent} from 'vue'
import {NButton} from 'naive-ui'
import {useRoute,useRouter} from 'vue-router'
import {useAuthStore} from '@/store/modules/auth'
const Packages=defineAsyncComponent(()=>import('./Packages.vue'))
const route=useRoute(),router=useRouter(),auth=useAuthStore()
const enabled=import.meta.env.VITE_RESOURCE_PACKAGES_ENABLED==='Y'&&Boolean(import.meta.env.VITE_RESOURCE_GATEWAY_ID?.trim())
const visible=computed(()=>enabled&&auth.userInfo.authority==='TENANT_ADMIN'&&Boolean(auth.userInfo.tenant_id||auth.userInfo.tenantId))
const active=computed(()=>visible.value&&route.query.access==='packages')
function toggle(){
 const query={...route.query}
 if(active.value)delete query.access
 else query.access='packages'
 void router.push({path:route.path,query})
}
function open(id:string){void router.push({path:'/visualization/thingsvis',query:{id}})}
</script>
<template>
<div v-if="visible" class="hub-actions">
<NButton :type="active?'default':'primary'" @click="toggle">{{active?'返回设备模板':'下载配套资源'}}</NButton>
</div>
<div v-if="active" class="collection">
<Packages @open="open"/>
</div>
<slot v-else/>
</template>
<style scoped>.hub-actions{margin:10px 14px;display:flex}.collection{padding:16px 20px;overflow:auto;max-height:calc(100vh - 200px)}</style>
