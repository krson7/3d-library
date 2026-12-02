import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { FONT } from './constants'
import './styles.css'

// 책등과 표지의 글자는 캔버스에 직접 그리므로, 글꼴이 준비된 뒤에 화면을 띄운다.
// 너무 오래 걸리면 시스템 글꼴로 먼저 시작한다.
const fontsReady = Promise.all(FONT.preload.map((font) => document.fonts.load(font)))
const timeout = new Promise((resolve) => setTimeout(resolve, FONT.timeoutMs))

Promise.race([fontsReady, timeout])
  .catch(() => undefined)
  .then(() => {
    createRoot(document.getElementById('root')!).render(
      <StrictMode>
        <App />
      </StrictMode>,
    )
  })
