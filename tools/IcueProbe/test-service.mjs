// Stand-in for Open CUE Service. Refuse to run if the real port is occupied.
import {createServer} from 'node:http'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
const exe = fileURLToPath(new URL('./bin/portable/IcueProbe.exe', import.meta.url))
let active = true, fail = false
const writes = []
const endpoint = '/api/profiles/SAN_Rare/state'
const server = createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json')
    if (req.method === 'GET' && req.url === '/api/sdk/control') return res.end('true')
    if (req.method === 'GET' && req.url === endpoint) return res.end(JSON.stringify(active))
    if (req.method === 'PUT' && [endpoint+'/true',endpoint+'/false'].includes(req.url)) {
        active = req.url.endsWith('/true')
        writes.push(active)
        if (fail && active) res.statusCode = 500
        return res.end('{}')
    }
    res.writeHead(404).end()
})
async function run(code) {
    const child = spawn(exe,['service'],{stdio:'inherit',timeout:35000})
    assert.equal((await once(child,'exit'))[0],code)
}
server.listen(25555,'127.0.0.1')
await once(server,'listening')
try {
    await run(1)
    assert.deepEqual(writes,[])
    active = false
    fail = true
    await run(1)
    assert.deepEqual(writes,[true,false])
    fail = false
    writes.length = 0
    await run(0)
    assert.deepEqual(writes,Array(5).fill([true,false]).flat())
    console.log('PASS mock service: busy, failure cleanup, five start/stop pairs')
} finally {
    server.close()
}
