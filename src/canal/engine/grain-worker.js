import { grain } from './grain.js'

self.onmessage = ({ data }) => { for (const name of data) { const made = grain(name); self.postMessage([name, made], [made.buffer]) } }
