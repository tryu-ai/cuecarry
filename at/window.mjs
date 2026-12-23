// Apps that have only a decoded piece of the recording can look nearby.
// offset is the presentation time of sample zero, not the seek request.
import {prepare,inspect} from './mark.mjs'

export function findInWindow(samples,offset,token) {
  if(!Number.isSafeInteger(offset)||offset<0||offset>86400000)
    throw new RangeError('Use the start of the decoded window in milliseconds')
  inspect(token)
  const part=prepare(samples)
  const hit=part.find(token)
  const positions=hit.positions.map(t=>t+offset)
  return {
    start:offset, end:offset+part.duration, from:hit.from,
    repeated:hit.repeated, status:positions.length===0?'not-in-window':
      (positions.length>1?'multiple':'listen'),
    positions, more:hit.more
  }
}
