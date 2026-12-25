// Each family is a lossless audio file with guards around every take. Vite
// embeds all seven in the portable HTML. Only the range decodes them.
import index from '../art/battle-sfx/index.json' with {type:'json'}

export const fieldCues=Object.values(index.banks).flatMap(bank=>Object.keys(bank))

export function splitBank(ctx,decoded,entries){
  // decodeAudioData resamples to the device rate. Round absolute positions,
  // otherwise the timing error accumulates across all the preceding sounds.
  const ratio=decoded.sampleRate/index.rate
  const takes=new Map()
  let cursor=0
  for(const [id,lengths] of Object.entries(entries)){
    const samples=[]
    for(const length of lengths){
      cursor+=index.guard
      const begin=Math.round(cursor*ratio),end=Math.round((cursor+length)*ratio)
      if(end>decoded.length)throw Error('Incomplete sound: '+id)
      const sample=ctx.createBuffer(decoded.numberOfChannels,end-begin,decoded.sampleRate)
      for(let ch=0;ch<decoded.numberOfChannels;ch++)
        sample.copyToChannel(decoded.getChannelData(ch).subarray(begin,end),ch)
      samples.push(sample)
      cursor+=length+index.guard
    }
    takes.set(id,samples)
  }
  return takes
}

export class FieldBank {
  constructor(){
    this.takes=new Map()
    this.previous=new Map()
  }
  load(ctx){
    if(!ctx)return
    return this.loading??=Promise.all(Object.entries(index.banks).map(async ([name,entries])=>{
      try{
        const response=await fetch(new URL(`../art/battle-sfx/${name}.flac`,import.meta.url))
        if(!response.ok)throw Error('HTTP '+response.status)
        const audio=await ctx.decodeAudioData(await response.arrayBuffer())
        for(const [key,takes] of splitBank(ctx,audio,entries))this.takes.set(key,takes)
      }catch(err){console.warn('Не удалось загрузить звуки',name,err)}
    }))
  }
  pick(key,random){
    const takes=this.takes.get(key)
    if(!takes||takes.length===1)return takes?.[0]
    const last=this.previous.get(key)
    let i=Math.floor(random()*(takes.length-(last==null?0:1)))
    if(last!=null&&i>=last)i++
    this.previous.set(key,i)
    return takes[i]
  }
}
