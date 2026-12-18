import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const layouts = {
  '3380x1267': [132,449.5,132,634,144,0,1.25],
  '1920x720': [75,255.5,75,360,82,0,.32],
  '5336x2400': [826.5,862.5,826.5,1109,193,0,1.65],
  '2600x1300': [1092,867,1090.5,928.5,48,.9,.65],
  '4212x2106': [1769,1404.5,1767,1504,78,.9,.7],
  '3840x1920': [374.5,1112.5,376.5,1164,41.5,-2.5,.6],
  '2400x1200': [234,695,235.5,727.5,26,-2.5,.55],
}

const iconDir = '/Users/avery/Code/bridge-up-app/design/app-icon-2026-12/exports/'
const bridgeUp = {light:'icon-1024.png', dark:'icon-dark-1024.png'}

function appIcon(app) {
  const file = readFileSync('/System/Applications/'+app+'.app/Contents/Resources/AppIcon.icns')
  for (let i=8; i<file.length; i+=file.readUInt32BE(i+4)) {
    if (file.toString('ascii',i,i+4)==='ic13') return file.subarray(i+8,i+file.readUInt32BE(i+4))
  }
  throw Error('Missing 256 px icon for '+app)
}

const bridgeUpIcon = (look) => sharp(iconDir+bridgeUp[look]).resize(206)
  .extend({top:25,bottom:25,left:25,right:25,background:'#00000000'}).png().toBuffer()

export async function replaceSidebar({data,info},[mx,my,sx,sy,size,angle,blur],apps) {
  const stride = info.channels
  const width = Math.round(size*256/206)
  for (const [source,cx,cy] of apps) {
    const left = Math.round(cx-width/2), top = Math.round(cy-width/2)
    const rotated = await sharp(source).rotate(angle,{background:'#00000000'})
      .extend({top:20,bottom:20,left:20,right:20,background:'#00000000'}).png().toBuffer({resolveWithObject:true})
    const origin = (center,start) => Math.round((rotated.info.width-256)/2+(start+width/2-center)*256/width)
    const image = sharp(rotated.data).extract({left:origin(cx,left),top:origin(cy,top),width:256,height:256}).resize(width)
    if (info.width===3380) image.withIccProfile('p3')
    const icon = await image.blur(blur).raw().toBuffer()
    const margin = Math.min(4,Math.ceil(size*.06))
    const edge = size/4+margin
    for (let y=0;y<width;y++) {
      const row = ((top+y)*info.width+left)*stride
      for (let x=0;x<width;x++) {
        const dx = Math.abs(x+.5-width/2), dy = Math.abs(y+.5-width/2)
        if (Math.hypot(Math.max(0,dx-size/4),Math.max(0,dy-size/4))>edge) continue
        const i = 4*(y*width+x)
        for (let c=0;c<3;c++) {
          const bg = data[row+c]+(data[row+(width-1)*stride+c]-data[row+c])*x/(width-1)
          const ink = size>80 ? icon[i+c] : 15+.94*icon[i+c]
          data[row+x*stride+c] = Math.round(bg+(ink-bg)*icon[i+3]/255)
        }
      }
    }
  }
}

async function prepare(file, renderWidth, look) {
  const pixels = await sharp(file,{ignoreIcc:true}).raw().toBuffer({resolveWithObject:true})
  const {width,height,channels} = pixels.info
  const layout = layouts[width+'x'+height]
  if (!layout || (renderWidth && width!==renderWidth)) throw Error('Unexpected CarPlay dimensions in '+file)
  const [mx,my,cx,cy,size] = layout
  let green=0, white=0
  const radius=Math.floor(size*.4)
  for(let y=-radius;y<radius;y++) for(let x=-radius;x<radius;x++) {
    const i=((Math.floor(cy)+y)*width+Math.floor(cx)+x)*channels
    if(pixels.data[i+1]-pixels.data[i]>80) green++
    if(pixels.data[i]>180 && pixels.data[i+1]>180 && pixels.data[i+2]>180) white++
  }
  const apps = []
  if (green>radius*radius) apps.push([appIcon('Maps'),mx,my],[appIcon('Music'),cx,cy])
  else if (white<=radius*radius) throw Error('Check CarPlay sidebar in '+file)
  apps.push([await bridgeUpIcon(look),2*cx-mx,2*cy-my])
  await replaceSidebar(pixels,layout,apps)
  return sharp(pixels.data,{raw:pixels.info})
}

async function shots() {
  const out = 'design/mockups/2026-12-15_lineup/out/'
  for (const locale of ['en','fr','es']) for (const light of ['day','night']) {
    const tag = locale==='en' ? '' : '-'+locale
    const sources = [
      ['car2',out+'car-'+light+tag+'.png',4212,2600,70,76],
      ['family3',out+'v2-family-'+light+'-'+locale+'-car.png',3840,2400,63,70],
    ]
    for (const [name,file,renderWidth,width,small,large] of sources) {
      const render = await prepare(file,renderWidth,light==='night' ? 'dark' : 'light')
      for (const [suffix,quality] of [['',small],['-large',large]]) {
        const output = 'public/shots/'+name+tag+'-'+light+suffix+'.avif'
        const image = render.clone()
        if (!suffix) image.resize(width)
        await image.sharpen({sigma:.65,m1:.35,m2:.65}).withIccProfile('srgb')
          .avif({quality,effort:4,chromaSubsampling:'4:4:4'}).toFile(output)
        console.log(output)
      }
    }
  }
}

if (resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const dark = process.argv[2]==='--dark'
  if (process.argv[2]==='--shots') await shots()
  else for (const file of process.argv.slice(dark ? 3 : 2)) {
    const image = await prepare(file,0,dark ? 'dark' : 'light')
    const input = readFileSync(file)
    const output = await image.png({adaptiveFiltering:true,compressionLevel:9}).toBuffer()
    if (!input.subarray(0,33).equals(output.subarray(0,33))) throw Error('Unexpected PNG layout in '+file)
    writeFileSync(file, Buffer.concat([input.subarray(0,input.indexOf('IDAT')-4),output.subarray(output.indexOf('IDAT')-4)]))
  }
}
