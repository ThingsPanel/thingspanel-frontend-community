import assert from 'node:assert/strict'
import test from 'node:test'
import { consumeReturnQuery, consumeServiceReturn, parseStatus, parseDiscovery, parseImport, postNetatmo, rememberServiceReturn, returnPath, safeServiceReturn, validateAuthorizeURL } from '../src/components/netatmo/connection'
const origin = 'https://panel.example.test'
const state = 'a'.repeat(64)
function providerURL() {
  return 'https://api.netatmo.com/oauth2/authorize?' + new URLSearchParams({ client_id: 'fixture-app', redirect_uri: origin + returnPath, scope: 'read_station', response_type: 'code', state })
}
test('only fixed weather-only provider authorization URL, no secret/open redirect', () => {
  const good = providerURL()
  assert.equal(validateAuthorizeURL(good, origin), good)
  for (const bad of [good.replace('api.netatmo.com', 'evil.test'), good.replace('https%3A%2F%2Fpanel.example.test','https%3A%2F%2Fevil.test'), good + '&client_secret=bad', good + '&state=duplicate', good.replace('read_station','read_camera'), good.replace('/authorize','/token')]) assert.throws(() => validateAuthorizeURL(bad, origin))
})
test('callback is scrubbed before processing, exact fields only, no durable query', () => {
  for (const q of ['code=fixture-code&state='+state, 'code=fixture-code&state='+state+'&code=duplicate', 'error=denied&state='+state, 'code=fixture-code&state='+state+'#x']) {
    const scrubbed: string[] = []
    const result = consumeReturnQuery(origin+returnPath+'?'+q,p=>scrubbed.push(p))
    assert.deepEqual(scrubbed,[returnPath])
    if (q==='code=fixture-code&state='+state) assert.deepEqual(result,{code:'fixture-code',state})
    else assert.equal(result,null)
  }
})
test('return route only existing integrations view; code/state never saved', () => {
  const storage = new Map<string,string>()
  const s = { getItem:(k:string)=>storage.get(k)||null, setItem:(k:string,v:string)=>void storage.set(k,v), removeItem:(k:string)=>void storage.delete(k) }
  rememberServiceReturn('/device/service-details?id=fixture&service_identifier=netatmo-weather&code=secret&state=private',origin,s)
  assert.equal(consumeServiceReturn(origin,s),'/device/service-details?id=fixture&service_identifier=netatmo-weather')
  assert.equal(consumeServiceReturn(origin,s),'/device/integration')
  for (const bad of ['https://evil.test','//evil.test','/login','/service-access/netatmo-return?code=x','/\\evil','/device/service-details/../login']) assert.equal(safeServiceReturn(bad,origin),'/device/integration')
})
test('native current token only, no ambient cookies, no redirect or response retry',async()=>{
  let calls=0
  const f: typeof fetch = async (url,init) => { calls++;assert.equal(url,'/api/v1/service/access/netatmo/finish');assert.equal(init?.credentials,'omit');assert.equal(init?.redirect,'error');assert.equal(init?.referrerPolicy,'no-referrer');assert.deepEqual(init?.headers,{'Content-Type':'application/json','x-token':'native-token'});assert.deepEqual(JSON.parse(String(init?.body)),{state,code:'fixture-code'});return new Response(JSON.stringify({status:'authorized'}),{status:200}) }
  assert.deepEqual(await postNetatmo('finish',{state,code:'fixture-code'},'native-token',f),{status:'authorized'})
  await assert.rejects(postNetatmo('finish',{state,code:'fixture-code'},'',f));assert.equal(calls,1)
  let failures=0
  await assert.rejects(postNetatmo('finish',{state,code:'fixture-code'},'native-token',async()=>{failures++;return new Response('{}',{status:409})}));assert.equal(failures,1)
})
test('credential status is not device online state and stale needs explicit action',()=>{
  assert.deepEqual(parseStatus({status:'reauthorization_required',action:'reconnect',telemetry_may_be_stale:true}),{status:'reauthorization_required',action:'reconnect',telemetry_may_be_stale:true})
  assert.equal(parseStatus({status:'authorized',telemetry_may_be_stale:false}).action,undefined)
  assert.throws(()=>parseStatus({status:'online',telemetry_may_be_stale:false}))
  assert.throws(()=>parseStatus({status:'reauthorization_required',telemetry_may_be_stale:false}))
})

test('authorized station discovery and native import use only exact opaque identifier, no manual voucher', async () => {
  const external='netatmo-'+'a'.repeat(32)
  const station={device_name:'Netatmo Weather Station',device_number:external,is_bind:false,protocol_config:JSON.stringify({device_number:external})}
  assert.deepEqual(parseDiscovery({total:1,list:[station]}),{device_name:station.device_name,device_number:external,is_bind:false})
  for(const bad of [{total:0,list:[]},{total:2,list:[station,station]},{total:1,list:[{...station,device_number:'forged'}]},{total:1,list:[{...station,protocol_config:'{"token":"secret"}'}]}]) assert.throws(()=>parseDiscovery(bad))
  assert.throws(()=>parseImport({device_id:'bad',created:true}))
  const nativeID='cbaa8a85-3a45-4363-8a0c-8ad3202cf63e'
  const f:typeof fetch=async(url,init)=>{assert.equal(url,'/api/v1/service/access/netatmo/import');assert.deepEqual(JSON.parse(String(init?.body)),{access_id:'access-a',device_number:external});return new Response(JSON.stringify({device_id:nativeID,created:true}),{status:200})}
  assert.deepEqual(parseImport(await postNetatmo('import',{access_id:'access-a',device_number:external},'native-token',f)),{device_id:nativeID,created:true})
})

test('disconnect only submits access and accepts local reauthorization status, not a token or hardware claim', async () => {
  const f:typeof fetch = async (url,init) => {assert.equal(url,'/api/v1/service/access/netatmo/disconnect');assert.deepEqual(JSON.parse(String(init?.body)),{access_id:'access-a'});assert.equal(init?.credentials,'omit');return new Response(JSON.stringify({status:'reauthorization_required',action:'reconnect',telemetry_may_be_stale:true}),{status:200})}
  assert.equal(parseStatus(await postNetatmo('disconnect',{access_id:'access-a'},'native-token',f)).action,'reconnect')
})
