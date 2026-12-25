// 主線過場的播放器：在獨立的 Three.Scene 裡畫 Codex 的分鏡，沿用主畫面的 renderer。
// 只管畫面、字幕與配樂；什麼時候播、播到哪、能不能略過都由呼叫端（play.js，依模擬快照）決定。
import * as T from 'three'
import { scenes } from './script.js'
import { stage } from './stage.js'
import { score } from './sound.js'

const byId = new Map(scenes.map((s) => [s.id, s]))
export const shotOf = (id) => byId.get(id)
export function theater(box) {
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(34, 1, 0.1, 100)
  scene.add(new T.HemisphereLight(0xffefda, 0x917cb4, 1.67))
  for (const [color, x, y, z, power] of [[0xffdda1, 3, 6, 4, 2.1], [0xb6cfff, -1, 3, -4, 3.2]]) { const l = new T.DirectionalLight(color, power); l.position.set(x, y, z); scene.add(l) }
  const who = box.querySelector('.who'), line = box.querySelector('.line'), title = box.querySelector('.title'), bar = box.querySelector('.bar i'), note = box.querySelector('.note')
  let view = null, shot = null, music = null, track = null
  function stop() { view?.dispose(); view = null; shot = null }
  return {
    get id() { return shot?.id ?? null },
    // 換到這一段。已經在播同一段就不重來
    open(id) {
      if (shot?.id === id) return true
      const next = byId.get(id)
      if (!next) return false
      stop()
      shot = next; view = stage(scene, shot)
      if (track !== shot.track) { music?.close(); track = shot.track; music = score(track) }
      music.cue(shot.cue)
      who.textContent = shot.who; line.textContent = shot.line; title.textContent = shot.title
      box.hidden = false; document.body.classList.add('cut')
      return true
    },
    // 每幀：age 是這一段已經過的秒數，total 是整段長度
    frame(renderer, age, dt, total, hint = '') {
      if (!view) return
      const size = renderer.getSize(new T.Vector2())
      camera.aspect = size.x / size.y; camera.updateProjectionMatrix()
      view.frame(age, dt)
      const distance = Math.max(shot.boss ? 7.52 : 6.15, 6.62 / camera.aspect)
      camera.position.set(0.29 * Math.sin(age * 0.36), 2.36, distance + 0.34 * Math.exp(-age * 0.57))
      camera.lookAt(0, 1.19, 0)
      renderer.render(scene, camera)
      bar.style.width = Math.min(100, (100 * age) / total) + '%'
      if (note.textContent !== hint) note.textContent = hint
    },
    // 自然結束、略過、離房、回主選單都要呼叫
    close() {
      if (!shot && !music) return
      stop(); music?.close(); music = null; track = null
      box.hidden = true; document.body.classList.remove('cut')
    },
  }
}
