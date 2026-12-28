import {defineConfig} from 'vite'
import {createRooms,duelMeta} from './tools/duel-rooms.mjs'
const duels={
  name:'venets-duel',apply:'serve',
  transformIndexHtml(html){return html.replace('<head>','<head>'+duelMeta)},
  configureServer(server){
    const rooms=createRooms()
    server.middlewares.use(rooms.middleware)
    server.httpServer?.on('close',rooms.close)
  }
}
export default defineConfig({plugins:[duels],optimizeDeps:{entries:['index.html']},base:'./',resolve:{alias:[{find:/^three$/,replacement:'three/webgpu'}]},server:{port:5178,strictPort:true},build:{target:'es2022',assetsInlineLimit:100000000,chunkSizeWarningLimit:50000}})
