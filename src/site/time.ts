export const two = (n: number) => n.toString().padStart(2, '0')
export const timing = (time: number) => Math.floor(time / 60) + ':' + two(Math.floor(time % 60))
