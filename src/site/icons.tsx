import elevenlabs from '@lobehub/icons-static-svg/icons/elevenlabs.svg?inline'
import assemblyai from '@lobehub/icons-static-svg/icons/assemblyai-color.svg?inline'
import microsoft from '@lobehub/icons-static-svg/icons/microsoft-color.svg?inline'
import openai from '@lobehub/icons-static-svg/icons/openai.svg?inline'
import grok from '@lobehub/icons-static-svg/icons/grok.svg?inline'
import qwen from '@lobehub/icons-static-svg/icons/qwen-color.svg?inline'
import google from '@lobehub/icons-static-svg/icons/google-color.svg?inline'
import cohere from '@lobehub/icons-static-svg/icons/cohere-color.svg?inline'
import meta from '@lobehub/icons-static-svg/icons/meta-color.svg?inline'
import nvidia from '@lobehub/icons-static-svg/icons/nvidia-color.svg?inline'
import mistralai from '@lobehub/icons-static-svg/icons/mistral-color.svg?inline'
import fishaudio from '@lobehub/icons-static-svg/icons/fishaudio.svg?inline'
import github from '@lobehub/icons-static-svg/icons/github.svg?inline'
import type { Model } from '../core/types.ts'

const marks: Record<string, string> = {
  elevenlabs,
  assemblyai,
  microsoft,
  openai,
  'x-ai': grok,
  qwen,
  google,
  cohere,
  meta,
  nvidia,
  mistralai,
  'fish-audio': fishaudio,
}

export function Wordmark() {
  return (
    <a className="wordmark" href="#/" aria-label="xQc Bench home">
      <img alt="" width={32} height={32} src="./mark.svg" />
      <span>xQc Bench</span>
    </a>
  )
}

export function GithubMark() {
  return <img width={18} height={18} src={github} alt="" />
}
export const modelIconSrc = (model: Model) => marks[model.id.split('/')[0]]

export function ModelIcon({ model, size = 22 }: { model: Model; size?: number }) {
  const slug = model.id.split('/')[0]
  const src = modelIconSrc(model)
  return src ? (
    <img
      className={'model-icon ' + slug}
      width={size}
      height={size}
      src={src}
      alt=""
      draggable={false}
    />
  ) : (
    <span aria-hidden className="model-icon letter" style={{ width: size, height: size }}>
      {model.author[0]?.toUpperCase()}
    </span>
  )
}
