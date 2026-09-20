import { rankCitiesByCost } from '../lib/calc/cities'
const { ranked } = await rankCitiesByCost()
console.log('cities ranked:', ranked.length)
for (const c of ranked) console.log(' ', c.name.padEnd(16), Math.round(c.range.low), '-', Math.round(c.range.typical), '-', Math.round(c.range.high))
