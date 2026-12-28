import {createServer} from 'node:http'
import {networkInterfaces} from 'node:os'
import {readFileSync} from 'node:fs'
import {dirname,join} from 'node:path'
import {createRooms,duelMeta} from './duel-rooms.mjs'

const port=Number(process.env.PORT||5180),host=process.env.HOST||'0.0.0.0'
const page=Buffer.from(readFileSync(join(dirname(process.argv[1]),'Контроль карты.html'),'utf8').replace('<head>','<head>'+duelMeta))
const rooms=createRooms()
const server=createServer((req,res)=>rooms.middleware(req,res,()=>{
  if(req.method!=='GET'||!['/','/index.html'].includes(req.url.split('?')[0])){
    res.writeHead(404);res.end();return
  }
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Content-Length':page.length})
  res.end(page)
}))
server.on('close',rooms.close)
// A desktop host is owned by its game window. Close it even if the parent
// exits unexpectedly. The standalone command-line server keeps its console.
const desktop=process.env.VENETS_DESKTOP==='1'
if(desktop){
  process.stdin.on('end',()=>process.exit(0))
  process.stdin.resume()
}
server.listen(port,host,()=>{
  const ips=Object.values(networkInterfaces()).flat().filter(n=>n.family==='IPv4'&&!n.internal)
  if(desktop){
    const ip=ips.find(n=>/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(n.address))
    console.log('http://'+(host==='0.0.0.0'&&ip?ip.address:'127.0.0.1')+':'+port)
    return
  }
  console.log('На этом компьютере откройте http://127.0.0.1:'+port)
  if(host==='0.0.0.0')for(const ip of ips)console.log('Адрес для второго игрока http://'+ip.address+':'+port)
  console.log('Выберите «Контроль карты» → «Создать сетевой бой». Передайте код сопернику. Для остановки нажмите Ctrl+C.')
})
