import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { mkdirSync, writeFileSync } from 'node:fs'

const exe = fileURLToPath(new URL('./bin/portable/SAN.iCUE.exe', import.meta.url))
const folder = fileURLToPath(new URL('./bin/test/profiles', import.meta.url))
mkdirSync(folder, {recursive:true})
writeFileSync(folder + '/priorities.cfg', 'SAN_Normal=1\nSAN_Rare=2\nSAN_100=3\nWhite = 4\n')
function start(...args) {
    const p = spawn(exe, [...args, '--profiles', folder], {timeout:12000})
    const exit = once(p,'exit')
    let trace = ''
    p.stderr.on('data', data => trace += data)
    const lines = createInterface({input:p.stdout})[Symbol.asyncIterator]()
    async function expect(status, fields={}) {
        const result = JSON.parse((await lines.next()).value)
        assert.equal(result.status, status, JSON.stringify(result))
        for (const [key,value] of Object.entries(fields)) assert.deepEqual(result[key],value)
    }
    const send = obj => p.stdin.write(JSON.stringify(obj)+'\n')
    const play = (id,type,duration=5000) => send({action:'play',id,type,duration})
    async function close() {
        p.stdin.end()
        assert.equal((await exit)[0],0)
        return trace.trim().split(/\r?\n/)
    }
    return {p,expect,send,play,close}
}
const {p,expect,send,play,close} = start('--simulate')
await expect('ready',{simulate:true})
send({action:'list'})
await expect('profiles',{available:['SAN_Normal','SAN_Rare','SAN_100','White']})
const expectedTrace = []
for (const [id,type,profile] of [[1,'main','SAN_Normal'],[2,'semi','SAN_Normal'],[3,'rare','SAN_Rare'],[4,'set','SAN_100'],[5,'plat','SAN_100']]) {
    play(id,type)
    if (id>1) await expect('stopped',{id:id-1,reason:'replaced'})
    await expect('playing',{id,profile})
    expectedTrace.push('ACQUIRE','ON '+profile,'OFF '+profile,'RELEASE')
    send({action:'stop',id:id-1})
    await expect('ignored',{id:id-1})
}
send({action:'stop',id:5})
await expect('stopped',{reason:'requested'})
p.stdin.write('bad json\n')
await expect('error')
play(6,'rare',-1)
await expect('error')
send({action:'configure',profiles:{main:'White',rare:null,plat:'Absent'}})
await expect('configured')
send({action:'configure',profiles:{main:'Other',semi:'NotATier'}})
await expect('error')
play(7,'rare')
await expect('skipped',{reason:'disabled'})
play(8,'plat')
await expect('skipped',{reason:'missing'})
const started = Date.now()
play(9,'semi',150)
await expect('playing',{profile:'White'})
await expect('stopped',{id:9,reason:'timeout'})
assert(Date.now()-started>=125)
play(10,'main')
await expect('playing',{profile:'White'})
p.stdin.end()
await expect('stopped',{id:10,reason:'exit'})
assert.deepEqual(await close(),[...expectedTrace,
    'ACQUIRE','ON White','OFF White','RELEASE',
    'ACQUIRE','ON White','OFF White','RELEASE'])

const missing = start('--dll',folder+'/missing/CgSDK.x64_2015.dll')
await missing.expect('ready',{simulate:false})
missing.play(11,'main')
await missing.expect('error',{id:11})
missing.send({action:'list'})
await missing.expect('profiles')
missing.send({action:'quit'})
await missing.close()
console.log('PASS: 3 tiers, 5 types, stale stop, overrides, bad input, timeout, EOF, missing DLL')
